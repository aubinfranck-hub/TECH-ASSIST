import { useEffect, useRef, useState } from 'react';

/** No network API, no paid voice, and no fallback to a remote speech synthesizer. */
export function pickLocalFrenchVoice<T extends Pick<SpeechSynthesisVoice,'lang'|'localService'|'default'>>(voices: readonly T[]): T | undefined {
  return voices.filter(v => v.localService === true && /^fr(?:[-_]|$)/i.test(v.lang))
    .sort((a,b) => Number(b.default)-Number(a.default) || Number(/^fr[-_]fr$/i.test(b.lang))-Number(/^fr[-_]fr$/i.test(a.lang)))[0];
}

let activeSpeech: { owner: symbol; stop: () => void } | null = null;
export function stopLocalSpeech() { activeSpeech?.stop(); }

export function LocalReadButton({ text }: { text: string }) {
  const [speaking,setSpeaking]=useState(false);
  const [notice,setNotice]=useState('');
  const owner=useRef(Symbol('local-speech'));
  useEffect(()=>()=>{if(activeSpeech?.owner===owner.current) stopLocalSpeech();},[]);
  function read() {
    if(speaking){stopLocalSpeech();return;}
    const synth=window.speechSynthesis;
    if(!synth||typeof SpeechSynthesisUtterance==='undefined'){setNotice('Lecture indisponible sur ce navigateur. Le texte reste lisible.');return;}
    const voice=pickLocalFrenchVoice(synth.getVoices());
    if(!voice){setNotice('Aucune voix française locale disponible. Le texte reste lisible ; installez une voix française dans les réglages de votre appareil puis réessayez.');return;}
    stopLocalSpeech();
    const u=new SpeechSynthesisUtterance(text.replace(/[*_#\x60]/g,'').slice(0,4000));
    u.voice=voice;u.lang=voice.lang;u.rate=0.98;
    let done=false;
    const finish=(error?: string)=>{
      if(done)return;done=true;
      if(activeSpeech?.owner===owner.current)activeSpeech=null;
      setSpeaking(false);if(error)setNotice(error);
    };
    activeSpeech={owner:owner.current,stop:()=>{finish();synth.cancel();}};
    u.onend=()=>finish();
    u.onerror=()=>finish('Lecture interrompue ou indisponible. Vous pouvez lire le texte.');
    setNotice('Lecture locale sur votre appareil, sans appel vocal TechAssist.');
    setSpeaking(true);
    try{synth.speak(u);}catch{finish('Lecture impossible. Vous pouvez lire le texte.');}
  }
  return <span className="mt-2 flex flex-wrap items-center gap-2">
    <button type="button" onClick={read} className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-[#a31c21]" aria-label={speaking?'Arrêter la lecture':'Écouter cette réponse'}>{speaking?'■ Arrêter':'▶ Écouter'}</button>
    {notice&&<span role="status" className="text-xs leading-5 text-slate-600">{notice}</span>}
  </span>;
}

interface ResultLike { isFinal?: boolean; [i:number]: { transcript?: string } }
interface RecognitionLike {
  lang:string; interimResults:boolean; continuous:boolean;
  onresult:((e:{results:ArrayLike<ResultLike>})=>void)|null;
  onend:(()=>void)|null; onerror:((e:{error?:string})=>void)|null;
  start():void; stop():void; abort?():void;
}
function recognitionCtor(): (new()=>RecognitionLike)|null {
  const w=window as unknown as {SpeechRecognition?:new()=>RecognitionLike;webkitSpeechRecognition?:new()=>RecognitionLike};
  return w.SpeechRecognition??w.webkitSpeechRecognition??null;
}
export function appendDictation(existing:string, transcript:string):string {
  return [existing.trim(),transcript.trim()].filter(Boolean).join(' ').slice(0,2000);
}

export function LocalDictation({onDraft,onListening,disabled=false}:{onDraft:(text:string)=>void;onListening:(value:boolean)=>void;disabled?:boolean}){
  const [confirm,setConfirm]=useState(false);
  const [state,setState]=useState<'idle'|'listening'|'stopping'>('idle');
  const [notice,setNotice]=useState('');
  const ref=useRef<RecognitionLike|null>(null);
  const mounted=useRef(true);
  const seen=useRef(false);
  const timeout=useRef<ReturnType<typeof setTimeout>|null>(null);
  const callback=useRef({onDraft,onListening});callback.current={onDraft,onListening};
  const Ctor=typeof window==='undefined'?null:recognitionCtor();
  function dispose(){
    if(timeout.current!==null){clearTimeout(timeout.current);timeout.current=null;}
    const rec=ref.current;ref.current=null;
    if(rec){rec.onresult=null;rec.onend=null;rec.onerror=null;try{if(rec.abort)rec.abort();else rec.stop();}catch{}}
    callback.current.onListening(false);
  }
  useEffect(()=>{
    mounted.current=true;
    const pause=()=>{
      if(ref.current){dispose();setState('idle');setNotice('Dictée interrompue : page masquée. Votre brouillon reste disponible.');}
      setConfirm(false);
    };
    const visibility=()=>{if(document.hidden)pause();};
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',pause);
    return()=>{mounted.current=false;document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',pause);dispose();};
  },[]);
  useEffect(()=>{if(disabled&&ref.current){dispose();setState('idle');setNotice('Dictée arrêtée.');}},[disabled]);
  function finish(rec:RecognitionLike, message?:string){
    if(ref.current!==rec)return;
    dispose();
    if(mounted.current){setState('idle');if(message)setNotice(message);}
  }
  function start(){
    if(!Ctor||disabled||ref.current)return;
    // Deliberate second click, after disclosure of possible browser remote recognition.
    setConfirm(false);setNotice('Le navigateur peut demander l’autorisation d’utiliser votre microphone.');
    const rec=new Ctor();rec.lang='fr-FR';rec.interimResults=false;rec.continuous=false;
    ref.current=rec;seen.current=false;setState('listening');callback.current.onListening(true);
    rec.onresult=e=>{
      if(ref.current!==rec||seen.current)return;
      const text=Array.from(e.results).filter(r=>r.isFinal!==false).map(r=>r[0]?.transcript??'').join(' ').trim();
      if(text){seen.current=true;callback.current.onDraft(text.slice(0,2000));setNotice('Brouillon transcrit. Relisez et modifiez votre texte, puis cliquez sur Envoyer si vous le souhaitez.');}
    };
    rec.onerror=e=>{const message=e.error==='not-allowed'||e.error==='service-not-allowed'?'Microphone refusé. Utilisez le clavier ou vérifiez les permissions du navigateur.':e.error==='no-speech'?'Aucune parole reconnue. Réessayez ou utilisez le clavier.':'Dictée indisponible. Utilisez le clavier.';finish(rec,message);};
    rec.onend=()=>finish(rec,seen.current?undefined:'Dictée terminée sans texte. Vous pouvez écrire votre question.');
    timeout.current=setTimeout(()=>finish(rec,'Dictée arrêtée après 30 secondes. Relisez le brouillon ou utilisez le clavier.'),30000);
    try{rec.start();}catch{finish(rec,'Impossible de démarrer le microphone. Utilisez le clavier.');}
  }
  function stop(){
    const rec=ref.current;if(!rec)return;
    setState('stopping');if(timeout.current!==null)clearTimeout(timeout.current);
    timeout.current=setTimeout(()=>finish(rec,'Dictée arrêtée. Relisez le brouillon.'),1500);
    try{rec.stop();}catch{finish(rec,'Dictée arrêtée.');}
  }
  if(!Ctor)return <p className="text-xs text-slate-500">Dictée non disponible sur ce navigateur. Utilisez le clavier.</p>;
  return <div className="min-w-0 w-full space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
    <p className="text-xs font-semibold text-slate-700">Dictée facultative • aucun envoi automatique</p>
    {confirm&&state==='idle'? <div className="space-y-2"><p className="text-xs leading-5 text-slate-600">Le navigateur peut transmettre votre voix à son service distant pour la reconnaissance. La transcription sera placée dans votre brouillon. Ne dictez aucune donnée sensible.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={disabled} className="rounded-lg bg-[#cb2027] px-3 py-2 text-sm font-bold text-white" onClick={start}>Autoriser et dicter</button><button type="button" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold" onClick={()=>setConfirm(false)}>Annuler</button></div></div>:
      <button type="button" disabled={disabled||state==='stopping'} onClick={state==='listening'?stop:()=>setConfirm(true)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800 disabled:opacity-50">{state==='listening'?'■ Arrêter la dictée':state==='stopping'?'Arrêt en cours…':'Microphone • dicter'}</button>}
    {notice&&<p role="status" className="text-xs leading-5 text-slate-600">{notice}</p>}
  </div>;
}
