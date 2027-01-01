import { useEffect,useRef,useState } from 'react';
const API=import.meta.env.VITE_API_BASE_URL??'http://localhost:4000';
type OwnerSession={platform:'windows'|'android';status:'waiting'|'accepted'|'revoked'|'ended'|'expired';expiresAt:number;scope?:'view'|'manual-control';qwenConsent:boolean};
export function RemoteConsentPage(){
  const [credentials]=useState(()=>{const h=new URLSearchParams(window.location.hash.slice(1));return {id:h.get('id')||'',invite:h.get('invite')||''};});
  const [session,setSession]=useState<OwnerSession|null>(null);const [peer,setPeer]=useState('');
  const [scope,setScope]=useState<'view'|'manual-control'>('view');const [ownerConsent,setOwnerConsent]=useState(false);const [qwenConsent,setQwenConsent]=useState(false);
  const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  const [clock,setClock]=useState(Date.now());const epoch=useRef(0);
  async function call(action:string,extra:object={}){
    const r=await fetch(API+'/api/admin/tablet-guide/owner/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...credentials,...extra}),cache:'no-store'});
    const json=await r.json();if(!r.ok)throw Error(json.error||'Invitation non valide.');return json.session as OwnerSession;
  }
  useEffect(()=>{let alive=true;const update=async()=>{const run=epoch.current;try{const s=await call('status');if(alive&&run===epoch.current)setSession(s);}catch(e){if(alive&&run===epoch.current){setSession(null);setError(e instanceof Error?e.message:'Invitation indisponible.');}}};void update();const poll=window.setInterval(()=>void update(),5000),ticker=window.setInterval(()=>setClock(Date.now()),1000);return()=>{alive=false;window.clearInterval(poll);window.clearInterval(ticker);};},[]);
  async function action(next:'accept'|'revoke'){
    if(busy)return;epoch.current++;setBusy(true);setError('');
    try{setSession(await call(next,next==='accept'?{peer:peer.trim(),scope,ownerConsent,qwenConsent}:{}));}
    catch(e){setError(e instanceof Error?e.message:'Action indisponible.');}
    finally{setBusy(false);}
  }
  const valid=!!session&&clock<session.expiresAt;
  return <main className="mx-auto max-w-xl space-y-4 px-4 py-8">
    <p className="text-xs font-bold uppercase tracking-widest text-red-700">TechAssist · autorisation privée</p><h1 className="text-3xl font-black text-slate-900">Votre accord est nécessaire</h1>
    <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">Assistance ponctuelle uniquement. N’acceptez que si vous connaissez le technicien et avez demandé son aide. Vous gardez toujours le contrôle de votre appareil.</p>
    {valid&&session?.status==='waiting'&&<div className="space-y-4 rounded-xl border bg-white p-4">
      <p className="font-semibold">Appareil prévu : {session.platform==='windows'?'PC Windows':'Android'}</p><p className="text-sm">Ouvrez le client RustDesk officiel sur cet appareil. Ne partagez aucun mot de passe avec ce site. Lorsque RustDesk demande d’accepter la connexion et ses permissions, vérifiez l’identité du technicien.</p>
      <label className="block text-sm font-bold">Votre identifiant RustDesk<input className="mt-1 w-full rounded-lg border p-2" value={peer} maxLength={32} onChange={e=>setPeer(e.target.value)} placeholder="Identifiant affiché dans RustDesk"/></label>
      <label className="block text-sm">Permission de session<select className="mt-1 w-full rounded-lg border p-2" value={scope} onChange={e=>setScope(e.target.value as typeof scope)}><option value="view">Écran uniquement (lecture)</option><option value="manual-control">Écran et contrôle manuel du technicien</option></select></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={ownerConsent} onChange={e=>setOwnerConsent(e.target.checked)}/>J'autorise cette session ponctuelle et je déciderai moi-même d'accepter dans RustDesk.</label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={qwenConsent} onChange={e=>setQwenConsent(e.target.checked)}/>Facultatif : j'autorise des captures ponctuelles vérifiées, sans donnée privée, à être analysées par Qwen (Alibaba Cloud). Aucune capture automatique.</label>
      <div className="flex flex-wrap gap-3"><button className="rounded-xl bg-red-700 px-4 py-3 font-bold text-white disabled:opacity-40" disabled={busy||!ownerConsent||!/^[A-Za-z0-9_-]{3,32}$/.test(peer.trim())} onClick={()=>void action('accept')}>Autoriser cette session</button><button className="rounded-xl border px-4 py-3 font-semibold" disabled={busy} onClick={()=>void action('revoke')}>Refuser</button></div>
    </div>}
    {valid&&session?.status==='accepted'&&<div className="space-y-3 rounded-xl border border-emerald-400 bg-emerald-50 p-4"><p role="status" className="font-bold text-emerald-900">Consentement reçu · {session.scope==='view'?'lecture seule':'contrôle manuel'}</p><p>Acceptez aussi la connexion dans RustDesk. Pour arrêter : retirez cette autorisation et fermez la connexion RustDesk sur votre appareil. Le retrait TechAssist ne peut pas fermer le client natif à votre place.</p><p>Captures Qwen : {session.qwenConsent?'autorisées ponctuellement':'non autorisées'}.</p><button className="rounded-xl bg-red-700 px-4 py-3 font-bold text-white" disabled={busy} onClick={()=>void action('revoke')}>Retirer mon autorisation</button></div>}
    {session&&(!valid||['ended','revoked','expired'].includes(session.status))&&<p role="status" className="rounded-xl border bg-slate-100 p-4">Session fermée ou expirée. Fermez RustDesk et arrêtez son partage d’écran. Aucun nouvel envoi IA n’est autorisé.</p>}
    {!session&&!error&&<p>Vérification de l’invitation…</p>}
    {error&&<p role="alert" className="rounded-xl bg-red-100 p-3 text-red-900">{error} Fermez RustDesk si une connexion était ouverte.</p>}
  </main>;
}
