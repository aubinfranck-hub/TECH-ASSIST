import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

type Platform = 'windows'|'android';
type Status = 'waiting'|'accepted'|'revoked'|'ended'|'expired';
type Pilot = {id:string; platform:Platform; status:Status; expiresAt:number; peer?:string; scope?:'view'|'manual-control'; qwenConsent:boolean; busy:boolean; proposal?:{id:string;state:'review'|'approved'|'rejected'}};
type Reply = {reply:string; proposalId:string; session:Pilot};
const ROOT='/api/admin/tablet-guide';
const button='rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40 hover:bg-slate-700';
const primary='rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40 hover:bg-red-700';
const field='w-full rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-white';
const statusLabel:Record<Status,string>={waiting:'En attente du propriétaire',accepted:'Autorisation côté appareil reçue',revoked:'Autorisation retirée',ended:'Session terminée',expired:'Session expirée'};

export function TabletAssistPanel({domain}:{domain:'auto'|'it'}) {
  const [platform,setPlatform]=useState<Platform>('windows');
  const [session,setSession]=useState<Pilot|null>(null); const sessionRef=useRef<Pilot|null>(null);
  const [invite,setInvite]=useState(''); const [nativeConfirmed,setNativeConfirmed]=useState(false);
  const [statusOk,setStatusOk]=useState(true); const statusRef=useRef(true);
  const [mode,setMode]=useState<'manual'|'guide'>('manual');
  const stream=useRef<MediaStream|null>(null); const video=useRef<HTMLVideoElement>(null);
  const generation=useRef(0); const mounted=useRef(false);
  const [sharing,setSharing]=useState(false); const [starting,setStarting]=useState(false);
  const [frame,setFrame]=useState(''); const [captureId,setCaptureId]=useState('');
  const [consent,setConsent]=useState(false); const [question,setQuestion]=useState('');
  const [reply,setReply]=useState(''); const [decisionId,setDecisionId]=useState('');
  const [working,setWorking]=useState(false); const busyRef=useRef(false);
  const [error,setError]=useState(''); const [notice,setNotice]=useState('');
  const [clock,setClock]=useState(Date.now());
  const active=session?.status==='accepted'&&session.expiresAt>clock&&statusOk;
  const pending=session?.status==='waiting'&&session.expiresAt>clock&&statusOk;
  const review=session?.proposal?.state==='review';
  function localStop(){
    generation.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;
    if(video.current)video.current.srcObject=null;
    setSharing(false);setStarting(false);setFrame('');setConsent(false);setReply('');setCaptureId('');setDecisionId('');busyRef.current=false;setWorking(false);
  }
  function publish(next:Pilot){
    sessionRef.current=next;setSession(next);statusRef.current=true;setStatusOk(true);
    if(next.status!=='accepted'){localStop();setNativeConfirmed(false);if(next.status!=='waiting')setInvite('');}
    else setInvite(''); // invitation ne reste pas visible une fois utilisée
  }
  useEffect(()=>{
    mounted.current=true;
    let alive=true;
    void api.get<{session:Pilot|null}>(ROOT+'/sessions/current').then(result=>{if(alive&&mounted.current&&!sessionRef.current&&result.session){publish(result.session);setPlatform(result.session.platform);setNotice('Session existante retrouvée. Confirmez de nouveau RustDesk ; si le lien initial est perdu, terminez et recréez une invitation.');}}).catch(()=>undefined);
    const ticker=window.setInterval(()=>setClock(Date.now()),1000);
    return ()=>{alive=false;mounted.current=false;window.clearInterval(ticker);generation.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;
      const s=sessionRef.current;if(s&&(s.status==='waiting'||s.status==='accepted'))void api.post(ROOT+'/sessions/'+s.id+'/end',{}).catch(()=>undefined);
    };
  },[]);
  useEffect(()=>{
    if(!session?.id||!['waiting','accepted'].includes(session.status))return;
    const id=session.id;let stopped=false;
    const poll=async()=>{try{const result=await api.get<{session:Pilot}>(ROOT+'/sessions/'+id);if(!stopped&&mounted.current&&sessionRef.current?.id===id)publish(result.session);}
      catch{if(!stopped&&mounted.current&&sessionRef.current?.id===id){statusRef.current=false;setStatusOk(false);localStop();setNativeConfirmed(false);setError('Statut de session indisponible. Aperçu et envois suspendus ; fermez RustDesk si nécessaire.');}}};
    const timer=window.setInterval(()=>void poll(),4000);
    return()=>{stopped=true;window.clearInterval(timer);};
  },[session?.id,session?.status]);
  useEffect(()=>{
    if(session&&clock>=session.expiresAt&&(session.status==='accepted'||session.status==='waiting')){
      statusRef.current=false;setStatusOk(false);setNativeConfirmed(false);localStop();
    }
  },[clock,session?.id,session?.expiresAt]);
  async function startSession(){
    if(busyRef.current)return;busyRef.current=true;setWorking(true);setError('');setNotice('');
    try{const result=await api.post<{session:Pilot;invite:string}>(ROOT+'/sessions',{platform});
      if(!mounted.current){void api.post(ROOT+'/sessions/'+result.session.id+'/end',{}).catch(()=>undefined);return;}
      localStop();publish(result.session);setNativeConfirmed(false);
      const link=new URL('/remote-consent',window.location.origin);link.hash=new URLSearchParams({id:result.session.id,invite:result.invite}).toString();setInvite(link.toString());
    }catch(e){setError(e instanceof Error?e.message:'Impossible de créer la session.');}
    finally{busyRef.current=false;setWorking(false);}
  }
  async function endSession(){
    const s=sessionRef.current;if(!s)return;localStop();setNativeConfirmed(false);setInvite('');setNotice('Aperçu arrêté. Fermez également la connexion dans RustDesk sur les deux appareils.');
    statusRef.current=false;setStatusOk(false);try{const r=await api.post<{session:Pilot}>(ROOT+'/sessions/'+s.id+'/end',{});if(mounted.current&&sessionRef.current?.id===s.id)publish(r.session);}
    catch{setError('Fin serveur non confirmée. Fermez RustDesk et réessayez de terminer ; la session expire automatiquement.');}
  }
  async function startPreview(){
    if(!active||!nativeConfirmed||stream.current||starting)return;
    if(!navigator.mediaDevices?.getDisplayMedia){setError('Aperçu de fenêtre non disponible ici. Sur PC Chrome/Edge, partagez uniquement RustDesk ; sur mobile importez une capture autorisée.');return;}
    setError('');setStarting(true);const run=++generation.current;
    try{const s=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
      if(!mounted.current||run!==generation.current||!statusRef.current){s.getTracks().forEach(t=>t.stop());return;}
      const track=s.getVideoTracks()[0];if(!track||track.getSettings().displaySurface!=='window'){s.getTracks().forEach(t=>t.stop());setError('Choisissez uniquement la fenêtre RustDesk, jamais le bureau entier ou un onglet.');return;}
      stream.current=s;track.addEventListener('ended',()=>{if(stream.current===s)localStop();},{once:true});
      if(video.current){video.current.srcObject=s;await video.current.play().catch(()=>undefined);}
      if(run===generation.current&&stream.current===s)setSharing(true);
    }catch{if(run===generation.current)setError('Partage annulé ou refusé.');}
    finally{if(run===generation.current)setStarting(false);}
  }
  function encode(image:CanvasImageSource,width:number,height:number) {
    if(!active||!nativeConfirmed||review||busyRef.current)return;
    generation.current++;setConsent(false);setReply('');setDecisionId('');setError('');
    const ratio=Math.min(1,1000/Math.max(width,height));const c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(width*ratio));c.height=Math.max(1,Math.round(height*ratio));
    const ctx=c.getContext('2d');if(!ctx){setError('Conversion impossible.');return;}
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);
    for(const quality of [0.72,0.52,0.32]){const data=c.toDataURL('image/jpeg',quality);if(data.length<=400_000){setFrame(data);setCaptureId(crypto.randomUUID());return;}}
    setError('Capture trop volumineuse. Réduisez la fenêtre.');
  }
  async function importCapture(file:File|undefined){
    if(!file||!active||!nativeConfirmed||review||busyRef.current)return;
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>8*1024*1024){setError('Choisissez une capture JPEG, PNG ou WebP de moins de 8 Mo.');return;}
    const run=generation.current;const id=sessionRef.current?.id;
    try{const bmp=await createImageBitmap(file);try{if(mounted.current&&run===generation.current&&sessionRef.current?.id===id&&statusRef.current)encode(bmp,bmp.width,bmp.height);}finally{bmp.close();}}
    catch{setError('Cette image ne peut pas être lue.');}
  }
  async function analyze(){
    const s=sessionRef.current;
    if(!active||!s||!s.qwenConsent||!nativeConfirmed||!frame||!captureId||!consent||busyRef.current||review)return;
    const run=++generation.current;const id=captureId;busyRef.current=true;setWorking(true);setError('');setConsent(false);setCaptureId('');
    try{const result=await api.post<Reply>(ROOT+'/sessions/'+s.id+'/analyze',{requestId:id,image:frame.split(',')[1],mimeType:'image/jpeg',question:question.trim(),consent:true});
      if(mounted.current&&run===generation.current&&sessionRef.current?.id===s.id&&statusRef.current){publish(result.session);setReply(result.reply);setDecisionId(result.proposalId);}}
    catch(e){if(mounted.current&&run===generation.current)setError(e instanceof Error?e.message:'Analyse indisponible. Capture non rejouée.');}
    finally{if(mounted.current&&run===generation.current){busyRef.current=false;setWorking(false);setFrame('');}}
  }
  async function decide(decision:'approved'|'rejected'){
    const s=sessionRef.current;const proposalId=s?.proposal?.id;
    if(!active||!s||!proposalId||s.proposal?.state!=='review'||busyRef.current||(!reply&&decision==='approved'))return;
    busyRef.current=true;setWorking(true);
    try{const r=await api.post<{session:Pilot}>(ROOT+'/sessions/'+s.id+'/decision',{proposalId,decision});if(mounted.current&&sessionRef.current?.id===s.id){publish(r.session);setNotice(decision==='approved'?'Validée pour lecture : vous seul décidez et agissez dans RustDesk, si autorisé.':'Suggestion rejetée. Aucune action exécutée.');}}
    catch(e){setError(e instanceof Error?e.message:'Décision non confirmée.');}
    finally{busyRef.current=false;setWorking(false);}
  }
  return <section className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-white sm:p-6">
    <header><p className="text-xs font-bold uppercase tracking-widest text-red-300">TechAssist · pilote administrateur</p><h2 className="mt-2 text-2xl font-black">Assistance PC & tablette</h2><p className="mt-2 text-sm text-slate-300">Appairez l’appareil avec son propriétaire, puis ouvrez RustDesk pour le contrôle manuel. Qwen propose une étape; il ne clique jamais.</p></header>
    <p className="rounded-xl border border-amber-500/40 bg-amber-950 p-3 text-sm text-amber-100">{domain==='auto'?'Véhicule déconnecté. ':''}Réservé aux appareils autorisés, assistance en présence du propriétaire. Aucun accès permanent; aucun mot de passe RustDesk dans TechAssist.</p>
    <div className="grid gap-3 rounded-xl border border-slate-700 p-3 sm:grid-cols-2">
      <div><label htmlFor="platform" className="block text-sm font-bold">Appareil à assister</label><select id="platform" className={field} value={platform} disabled={!!session&&['waiting','accepted'].includes(session.status)} onChange={e=>setPlatform(e.target.value as Platform)}><option value="windows">PC Windows</option><option value="android">Tablette / téléphone Android</option></select></div>
      <div className="flex flex-wrap items-end gap-2">{!session||!['waiting','accepted'].includes(session.status)?<button className={primary} disabled={working} onClick={()=>void startSession()}>Créer une invitation</button>:<button className={button} onClick={()=>void endSession()}>Terminer la session</button>}</div>
    </div>
    {session&&<div role="status" className="rounded-xl bg-slate-800 p-3 text-sm"><p className="font-bold">{statusOk?statusLabel[session.status]:'Connexion de statut suspendue / expirée'}</p><p>Temps restant : {Math.max(0,Math.ceil((session.expiresAt-clock)/1000))} s · {session.platform==='windows'?'Windows':'Android'}</p></div>}
    {pending&&invite&&<div className="space-y-2 rounded-xl border border-slate-600 p-3"><p className="text-sm">Ouvrez ce lien privé sur votre propre appareil de test, ou transmettez-le seulement au propriétaire autorisé (5 minutes, usage unique).</p><input aria-label="Lien privé d’autorisation" className={field} value={invite} readOnly onFocus={e=>e.currentTarget.select()}/><button className={button} onClick={()=>void navigator.clipboard?.writeText(invite).then(()=>setNotice('Lien copié.')).catch(()=>setNotice('Copiez le lien dans le champ.'))}>Copier le lien</button></div>}
    {active&&session&&<div className="space-y-3 rounded-xl border border-emerald-500/40 p-3">
      <p className="font-bold text-emerald-300">Appareil autorisé · {session.scope==='view'?'lecture seule':'contrôle manuel autorisé dans RustDesk'}</p>
      <div className="flex flex-wrap items-center gap-2"><span className="rounded-lg bg-slate-800 px-3 py-2 font-mono">{session.peer}</span><a className={primary} href={'rustdesk://connection/new/'+encodeURIComponent(session.peer||'')}>Ouvrir RustDesk</a><button className={button} onClick={()=>void navigator.clipboard?.writeText(session.peer||'').then(()=>setNotice('Identifiant copié.'))}>Copier l’identifiant</button></div>
      <p className="text-xs text-slate-300">Si le lien ne lance pas l’application, ouvrez RustDesk manuellement et entrez cet identifiant. Le consentement TechAssist ne prouve pas que la connexion native est établie.</p>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={nativeConfirmed} onChange={e=>{setNativeConfirmed(e.target.checked);if(!e.target.checked)localStop();}}/>Le propriétaire a aussi accepté la connexion dans RustDesk et je respecte les permissions natives.</label>
      <div className="flex flex-wrap gap-2"><button className={mode==='manual'?primary:button} onClick={()=>setMode('manual')}>Mode manuel</button><button className={mode==='guide'?primary:button} disabled={!session.qwenConsent} onClick={()=>setMode('guide')}>Mode IA guidée</button><button className={button} disabled={!nativeConfirmed||starting||sharing} onClick={()=>void startPreview()}>Afficher la fenêtre RustDesk</button>{(sharing||starting)&&<button className={button} onClick={localStop}>Arrêter l’aperçu</button>}</div>
      <video ref={video} muted autoPlay playsInline className={sharing?'w-full max-h-[480px] rounded-xl bg-black object-contain':'hidden'}/>
      {!sharing&&<p className="rounded-xl border border-dashed border-slate-600 p-4 text-center text-sm text-slate-400">Aucun flux d’écran partagé dans TechAssist.</p>}
      {!session.qwenConsent&&<p className="text-sm text-amber-200">Le propriétaire a choisi le mode manuel sans transfert Qwen.</p>}
      {mode==='guide'&&session.qwenConsent&&<div className="space-y-3 rounded-xl bg-slate-800 p-3">
        <h3 className="font-bold">Qwen · assistance textuelle</h3>
        <button className={button} disabled={!sharing||!nativeConfirmed||review||working} onClick={()=>{const v=video.current;if(v&&v.videoWidth)encode(v,v.videoWidth,v.videoHeight);}}>Capturer cet écran</button>
        <label className="block text-sm font-semibold">Ou importer une capture de l’appareil autorisé<input type="file" accept="image/jpeg,image/png,image/webp" disabled={!nativeConfirmed||review||working} className="mt-1 block w-full text-sm" onChange={e=>{void importCapture(e.target.files?.[0]);e.target.value='';}}/></label>
        {frame&&<><img src={frame} alt="Capture à vérifier avant transfert" className="max-h-80 rounded-lg object-contain"/><label className="block text-sm">Question facultative<input className={field} value={question} maxLength={300} onChange={e=>setQuestion(e.target.value)}/></label><label className="flex gap-2 text-sm"><input type="checkbox" checked={consent} disabled={working} onChange={e=>setConsent(e.target.checked)}/>Je confirme cette capture sans donnée privée, secret ni paiement, et autorise son envoi ponctuel à Alibaba Cloud (Qwen).</label><button className={primary} disabled={!consent||working||!captureId} onClick={()=>void analyze()}>Analyser cette capture (1 appel Qwen)</button></>}
        {working&&<p role="status" className="text-sm">Traitement en cours, aucun clic automatique…</p>}
        {(reply||review)&&<div className="rounded-xl border border-slate-600 p-3"><p className="text-xs font-bold text-red-300">Suggestion, pas une commande</p><p className="whitespace-pre-wrap text-sm">{reply||'Suggestion reçue, texte indisponible. Rejetez-la avant une autre capture.'}</p>{review&&<div className="mt-2 flex flex-wrap gap-2"><button className={button} disabled={!reply||working||decisionId!==session.proposal?.id} onClick={()=>void decide('approved')}>Valider pour exécution manuelle</button><button className={button} disabled={working} onClick={()=>void decide('rejected')}>Rejeter</button></div>}</div>}
      </div>}
    </div>}
    {notice&&<p role="status" className="text-sm text-emerald-200">{notice}</p>}
    {error&&<p role="alert" className="rounded-lg bg-red-950 p-3 text-sm text-red-100">{error}</p>}
  </section>;
}
