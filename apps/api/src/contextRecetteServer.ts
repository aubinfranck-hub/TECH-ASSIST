import {assertContextRecette} from './contextRecetteGuard.js';
import 'express-async-errors';
import express from 'express';
import helmet from 'helmet';
import {createVisualRouter} from './routes/visualGuide.js';
import {pool} from './db/pool.js';
const mode=assertContextRecette();
const fakeFetch:typeof fetch=async(url,init)=>{
 if(String(url)!=='https://api.deepseek.com/chat/completions')throw new Error('Mock destination refused.');
 const body=JSON.parse(String(init?.body));
 const context=JSON.parse(body.messages[1].content);
 const target=context.controls.find((c:{label:string})=>c.label==='Étape 2 : Examiner le document fictif'||c.label==='Examiner le document fictif')
  ||context.controls.find((c:{label:string})=>c.label==='Étape 1 : Vérifier les commandes'||c.label==='Vérifier les commandes');
 const reply=target?{kind:'target',targetId:target.id,text:'Commande fictive visible.',confidence:'high'}:{kind:'clarify',targetId:null,text:'Quel contrôle fictif souhaitez-vous examiner ?',confidence:'low'};
 return Response.json({choices:[{message:{content:JSON.stringify(reply)}}]});
};
const deniedFetch:typeof fetch=async()=>{throw new Error('Provider off.')};
const app=express();app.disable('x-powered-by');app.use(helmet());
app.use((_req,res,next)=>{res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow');next();});
app.get('/health',async(_req,res)=>{try{
 const r=await pool.query("SELECT coalesce(sum((details->>'attempts')::int),0)::int AS attempts FROM audit_logs WHERE action='agent.visual.reserved'");
 res.json({ready:true,recette:true,context:true,mode,mock:mode==='mock',remaining:Math.max(0,2-r.rows[0].attempts)});
 }catch{res.status(503).json({ready:false});}});
app.use((req,res,next)=>{if(req.method==='POST'&&req.path==='/api/app/visual/context')return next();return res.status(404).json({error:'Fonction non montée en recette.'});});
app.use(express.json({limit:'16kb'}));
app.use('/api',createVisualRouter(mode==='mock'?fakeFetch:mode==='deepseek'?fetch:deniedFetch));
app.use((_req,res)=>res.status(404).json({error:'Fonction non montée en recette.'}));
app.use((err:Error&{type?:string},_req:express.Request,res:express.Response,_next:express.NextFunction)=>{res.status(err.type==='entity.too.large'?413:err.type==='entity.parse.failed'?400:503).json({error:'Requête recette refusée.'});});
const server=app.listen(4000,'0.0.0.0');
process.on('SIGTERM',()=>{server.close(()=>void pool.end());});
