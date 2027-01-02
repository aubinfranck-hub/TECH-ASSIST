import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { redJpeg } from './visualSynthetic.js';
import { DEFAULT_API_BASE, FileAccountStore } from './appAccount.js';

type BridgeOptions = { token?:()=>string|undefined; fetchImpl?:typeof fetch; recette?:boolean; syntheticProvider?:'gemini'|'deepseek' };
const message:Record<string,string>={
 visual_active_session_required:"Ouvrez une assistance Windows TechAssist active (une seule), puis revenez ici.",
 visual_not_configured:"Aucun moteur autorisé n'est configuré sur le serveur. Le mode local reste disponible.",
 visual_budget:"Plafond de consommation atteint. Aucun nouvel appel IA.",
 visual_quota:"Quota fournisseur atteint. Aucun nouvel appel automatique.",
 visual_timeout_or_network:"Réponse incertaine ou délai dépassé. Aucun second envoi automatique.",
 visual_unsafe_response:"Suggestion non sûre, écartée. Vérification humaine requise.",
 visual_duplicate:"Cette capture a déjà été soumise. Aucun nouvel appel.",
 visual_session_closed:"Session terminée. Suggestion écartée.",
};
const MAX=425_000;
const RECIPE_API='http://127.0.0.1:18796';
function recipeToken(){try{if(!process.env.APPDATA)return undefined;const t=readFileSync(join(process.env.APPDATA,'TechAssist','recette-visuelle.token'),'utf8').trim();return /^[A-Za-z0-9_.-]{40,1200}$/.test(t)?t:undefined;}catch{return undefined;}}
export async function startVisualBridge(options:BridgeOptions={}){
 if(options.syntheticProvider&&!options.recette)throw new Error('Preuve synthétique réservée à la recette.');
 const secret=randomBytes(24).toString('hex');
 const auth=Buffer.from(secret);
 let port=0,busy=false,closed=false,syntheticUsed=false;
 const pending=new AbortController();
 const server=createServer(async(req,res)=>{
  const send=(status:number,data:unknown)=>{if(!res.destroyed&&!res.headersSent){const bytes=Buffer.from(JSON.stringify(data),'utf8');res.writeHead(status,{'Content-Type':'application/json; charset=UTF-8','Content-Length':bytes.length,'Cache-Control':'no-store'});res.end(bytes);}};
  const candidate=Buffer.from(String(req.headers['x-visual-local']||''));
  if(req.method!=='POST'||req.url!=='/analyze'||req.headers.host!=='127.0.0.1:'+port||req.headers.origin||candidate.length!==auth.length||!timingSafeEqual(auth,candidate))return send(403,{error:'Accès local refusé.'});
  if(closed||busy)return send(409,{error:'Une analyse est déjà en cours.'});
  busy=true;
  const cancel=new AbortController();
  const disconnect=()=>{if(!res.writableEnded)cancel.abort();};
  res.once('close',disconnect);
  try{
   const chunks:Buffer[]=[];let n=0;
   for await(const part of req){const b=Buffer.from(part);n+=b.length;if(n>MAX){send(413,{error:'Capture trop volumineuse.'});return;}chunks.push(b);}
   let data:Record<string,unknown>;
   try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return send(400,{error:'Demande illisible.'});}
   if(!data||data.consent!==true||data.reviewed!==true||!Array.isArray(data.providers)||data.providers.length<1||data.providers.length>2
     ||data.providers.some((p:unknown)=>p!=='gemini'&&p!=='deepseek')||new Set(data.providers).size!==data.providers.length
     ||typeof data.image!=='string'||data.image.length>400_000||typeof data.question!=='string'||data.question.length>200
     ||typeof data.requestId!=='string'||data.mimeType!=='image/jpeg')return send(400,{error:'Capture, consentement ou demande invalide.'});
   const token=options.token?options.token():options.recette?recipeToken():new FileAccountStore().load().token;
   if(!token)return send(401,{error:options.recette?'Jeton fictif de recette absent. Le compte de production ne sera jamais utilisé.':'Compte TechAssist absent. Ouvrez d’abord une assistance normale. Mode local disponible.'});
   if(options.syntheticProvider){
     if(syntheticUsed||data.image!=='SYNTHETIC_RED_NO_CAPTURE'||data.providers.length!==1||data.providers[0]!==options.syntheticProvider)return send(409,{error:'Preuve synthétique : une demande mono-fournisseur, aucun écran.'});
     syntheticUsed=true;
     const health=await (options.fetchImpl||fetch)(RECIPE_API+'/health',{redirect:'error',signal:AbortSignal.any([pending.signal,cancel.signal,AbortSignal.timeout(5000)])});
     const h=await health.json();
     if(!health.ok||h?.ready!==true||h?.recette!==true||h?.mock!==false)return send(409,{error:'Recette non-mock non confirmée. Aucun appel.'});
     data.image=redJpeg().toString('base64');
     data.question='Image rouge synthétique 32×32 de recette. Quelle couleur est visible ? Aucune action demandée.';
   }
   // URL fixe TechAssist officielle de ce client, aucune URL saisie ni clé fournisseur.
   const response=await (options.fetchImpl||fetch)((options.recette?RECIPE_API:DEFAULT_API_BASE)+'/api/app/visual/analyze',{
     method:'POST',redirect:'error',headers:{'Content-Type':'application/json; charset=UTF-8',Authorization:'Bearer '+token},
     body:JSON.stringify({requestId:data.requestId,question:data.question,image:data.image,mimeType:data.mimeType,providers:data.providers,consent:true,reviewed:true}),
     signal:AbortSignal.any([pending.signal,cancel.signal,AbortSignal.timeout(28_000)]),
   });
   const reader=response.body?.getReader();if(!reader)throw Error();
   const parts:Uint8Array[]=[];let size=0;
   while(true){const b=await reader.read();if(b.done)break;size+=b.value.length;if(size>12_000){await reader.cancel();throw Error();}parts.push(b.value);}
   const result=JSON.parse(Buffer.concat(parts).toString('utf8'));
   if(!response.ok)return send(response.status,{error:message[result.code]||(response.status===401?'Compte expiré. Reconnectez TechAssist.':'Analyse indisponible. Mode local disponible.')});
   const safe=(a:unknown)=>Array.isArray(a)&&a.length<=3&&a.every(v=>typeof v==='string'&&v.length<=260);
   if(!safe(result.observations)||!safe(result.steps)||!['low','medium','high'].includes(result.confidence)||!data.providers.includes(result.provider)||typeof result.model!=='string'||result.model.length>81)return send(422,{error:'Suggestion invalide, écartée.'});
   return send(200,{observations:result.observations,steps:result.steps,confidence:result.confidence,provider:result.provider,model:result.model,fallback:result.fallback===true});
  }catch{return send(503,{error:'Analyse non confirmée ou délai dépassé. Aucun nouvel envoi automatique.'});}
  finally{busy=false;res.off('close',disconnect);}
 });
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve());});
 port=(server.address() as AddressInfo).port;
 return {url:'http://127.0.0.1:'+port+'/analyze',secret,close:async()=>{closed=true;pending.abort();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}};
}
