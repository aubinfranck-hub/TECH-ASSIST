import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { DEFAULT_API_BASE, FileAccountStore } from './appAccount.js';

type BridgeOptions = { token?:()=>string|undefined; fetchImpl?:typeof fetch };
const message:Record<string,string>={
 visual_active_session_required:"Ouvrez une assistance Windows TechAssist active (une seule), puis revenez ici.",
 visual_not_configured:"Aucun moteur autorisé n'est configuré sur le serveur. Le mode local reste disponible.",
 visual_context_pilot_unavailable:'Guidage connecté non ouvert pour cette installation. Mode local disponible.',
 visual_context_pilot_budget:'Plafond pilote atteint. Aucun nouvel appel IA.',
 visual_budget:"Plafond de consommation atteint. Aucun nouvel appel IA.",
 visual_quota:"Quota fournisseur atteint. Aucun nouvel appel automatique.",
 visual_timeout_or_network:"Réponse incertaine ou délai dépassé. Aucun second envoi automatique.",
 visual_unsafe_response:"Suggestion non sûre, écartée. Vérification humaine requise.",
 visual_duplicate:"Cette capture a déjà été soumise. Aucun nouvel appel.",
 visual_session_closed:"Session terminée. Suggestion écartée.",
};
const MAX=425_000;
export async function startVisualBridge(options:BridgeOptions={}){
 const secret=randomBytes(24).toString('hex');
 const auth=Buffer.from(secret);
 let port=0,busy=false,closed=false;
 const pending=new AbortController();
 const server=createServer(async(req,res)=>{
  const send=(status:number,data:unknown)=>{if(!res.destroyed&&!res.headersSent){const bytes=Buffer.from(JSON.stringify(data),'utf8');res.writeHead(status,{'Content-Type':'application/json; charset=UTF-8','Content-Length':bytes.length,'Cache-Control':'no-store'});res.end(bytes);}};
  const candidate=Buffer.from(String(req.headers['x-visual-local']||''));
  if(req.method!=='POST'||!['/analyze','/context','/context-status','/excel-filter'].includes(req.url||'')||req.headers.host!=='127.0.0.1:'+port||req.headers.origin||candidate.length!==auth.length||!timingSafeEqual(auth,candidate))return send(403,{error:'Accès local refusé.'});
  if(closed||busy)return send(409,{error:'Une analyse est déjà en cours.'});
  const isContext=req.url==='/context',isStatus=req.url==='/context-status',isExcel=req.url==='/excel-filter';
  busy=true;
  const cancel=new AbortController();
  const disconnect=()=>{if(!res.writableEnded)cancel.abort();};
  res.once('close',disconnect);
  try{
   const chunks:Buffer[]=[];let n=0;
   for await(const part of req){const b=Buffer.from(part);n+=b.length;if(n>(isContext||isStatus||isExcel?16_000:MAX)){send(413,{error:'Capture trop volumineuse.'});return;}chunks.push(b);}
   let data:Record<string,unknown>;
   try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return send(400,{error:'Demande illisible.'});}
   if(isStatus){if(!data||Object.keys(data).length!==0)return send(400,{error:'Aucune donnée de contexte attendue.'});}
   else if(isExcel){
    if(!data||Object.keys(data).sort().join(',')!=='application,columns,consent,provider,question,rangeKind,requestId,reviewed'||data.application!=='excel'||data.provider!=='deepseek'||data.consent!==true||data.reviewed!==true
    ||typeof data.question!=='string'||data.question.length>200||typeof data.requestId!=='string'||!['table','selection','existing'].includes(String(data.rangeKind))||!Array.isArray(data.columns)||data.columns.length<1||data.columns.length>30
    ||data.columns.some(c=>!c||Object.keys(c).sort().join(',')!=='id,letter,selected'||typeof c.id!=='string'||!/^[0-9a-f]{32}$/.test(c.id)||typeof c.letter!=='string'||!/^[A-Z]{1,3}$/.test(c.letter)||typeof c.selected!=='boolean'))return send(400,{error:'Plan Excel ou consentement invalide.'});
   }
   else if(isContext){
    const allowed=['requestId','question','application','controls','previous','consent','reviewed','provider'];
    if(!data||Object.keys(data).some(k=>!allowed.includes(k))||data.consent!==true||data.reviewed!==true||data.provider!=='deepseek'
      ||typeof data.requestId!=='string'||typeof data.question!=='string'||data.question.length>200||typeof data.application!=='string'||data.application.length>48
      ||!Array.isArray(data.controls)||data.controls.length<1||data.controls.length>36
      ||data.controls.some(c=>!c||Object.keys(c).sort().join(',')!=='id,label,role'||typeof c.id!=='string'||!/^[0-9a-f]{32}$/.test(c.id)||typeof c.label!=='string'||c.label.length>64||!['button','menu','tab','checkbox','radio','link'].includes(c.role)))return send(400,{error:'Contexte ou consentement invalide.'});
   }else if(!data||data.consent!==true||data.reviewed!==true||!Array.isArray(data.providers)||data.providers.length<1||data.providers.length>2
     ||data.providers.some((p:unknown)=>p!=='gemini'&&p!=='deepseek')||new Set(data.providers).size!==data.providers.length
     ||typeof data.image!=='string'||data.image.length>400_000||typeof data.question!=='string'||data.question.length>200
     ||typeof data.requestId!=='string'||data.mimeType!=='image/jpeg')return send(400,{error:'Capture, consentement ou demande invalide.'});
   const token=options.token?options.token():new FileAccountStore().load().token;
   if(!token)return send(401,{error:'Compte TechAssist absent. Dans le chat, choisissez Assistance informatique • se connecter pour activer le mode connecté. Le mode local ne nécessite aucun compte.'});
   // URL fixe TechAssist officielle de ce client, aucune URL saisie ni clé fournisseur.
   const response=await (options.fetchImpl||fetch)(DEFAULT_API_BASE+(isStatus?'/api/app/visual/context/status':isContext?'/api/app/visual/context':isExcel?'/api/app/visual/excel-filter':'/api/app/visual/analyze'),{
     method:isStatus?'GET':'POST',redirect:'error',headers:{'Content-Type':'application/json; charset=UTF-8',Authorization:'Bearer '+token},
     body:isStatus?undefined:JSON.stringify(isExcel?{requestId:data.requestId,question:data.question,application:'excel',rangeKind:data.rangeKind,columns:data.columns,reviewed:true,consent:true,provider:'deepseek'}:isContext?{requestId:data.requestId,question:data.question,application:data.application,controls:data.controls,previous:data.previous,consent:true,reviewed:true,provider:'deepseek'}:{requestId:data.requestId,question:data.question,image:data.image,mimeType:data.mimeType,providers:data.providers,consent:true,reviewed:true}),
     signal:AbortSignal.any([pending.signal,cancel.signal,AbortSignal.timeout(28_000)]),
   });
   const reader=response.body?.getReader();if(!reader)throw Error();
   const parts:Uint8Array[]=[];let size=0;
   while(true){const b=await reader.read();if(b.done)break;size+=b.value.length;if(size>12_000){await reader.cancel();throw Error();}parts.push(b.value);}
   const result=JSON.parse(Buffer.concat(parts).toString('utf8'));
   if(!response.ok)return send(response.status,{error:message[result.code]||(response.status===401?'Compte expiré. Dans le chat, choisissez Assistance informatique • se connecter. L'assistant local reste disponible.':'Analyse indisponible. Mode local disponible.')});
   if(isStatus){
    if(!result||typeof result.available!=='boolean')return send(422,{error:'Disponibilité non confirmée.'});
    return send(200,result.available?{available:true,excelFilterAvailable:result.excelFilterAvailable===true}:{available:false,error:message[result.code]||'Guidage connecté indisponible. Mode local disponible.'});
   }
   if(isExcel){
    if(!result||Object.keys(result).sort().join(',')!=='columnId,confidence,criterion,kind,text'||!['filter','clarify','stop'].includes(result.kind)||!['low','medium','high'].includes(result.confidence)||typeof result.text!=='string'||result.text.length>180)return send(422,{error:'Plan Excel invalide.'});
    if(result.kind==='filter'&&(result.confidence==='low'||!(data.columns as Array<{id:string}>).some(c=>c.id===result.columnId)||typeof result.criterion!=='string'||result.criterion.length>40||!(data.question as string).includes(result.criterion))||result.kind!=='filter'&&(result.columnId!==null||result.criterion!==null))return send(422,{error:'Cible ou critère non proposé.'});
    return send(200,result);
   }
   if(isContext){
    if(!result||Object.keys(result).sort().join(',')!=='confidence,kind,targetId,text'||!['target','clarify','stop'].includes(result.kind)||!['low','medium','high'].includes(result.confidence)||typeof result.text!=='string'||result.text.length>180)return send(422,{error:'Suggestion invalide, écartée.'});
    if(result.kind==='target'&&(result.confidence==='low'||!(data.controls as Array<{id:string}>).some(c=>c.id===result.targetId))||result.kind!=='target'&&result.targetId!==null)return send(422,{error:'Cible non proposée, écartée.'});
    return send(200,result);
   }
   const safe=(a:unknown)=>Array.isArray(a)&&a.length<=3&&a.every(v=>typeof v==='string'&&v.length<=260);
   if(!safe(result.observations)||!safe(result.steps)||!['low','medium','high'].includes(result.confidence)||!(data.providers as unknown[]).includes(result.provider)||typeof result.model!=='string'||result.model.length>81)return send(422,{error:'Suggestion invalide, écartée.'});
   return send(200,{observations:result.observations,steps:result.steps,confidence:result.confidence,provider:result.provider,model:result.model,fallback:result.fallback===true});
  }catch{return send(503,{error:'Analyse non confirmée ou délai dépassé. Aucun nouvel envoi automatique.'});}
  finally{busy=false;res.off('close',disconnect);}
 });
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve());});
 port=(server.address() as AddressInfo).port;
 return {url:'http://127.0.0.1:'+port+'/analyze',contextUrl:'http://127.0.0.1:'+port+'/context',contextStatusUrl:'http://127.0.0.1:'+port+'/context-status',excelFilterUrl:'http://127.0.0.1:'+port+'/excel-filter',secret,close:async()=>{closed=true;pending.abort();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}};
}
