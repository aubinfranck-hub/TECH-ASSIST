import {assertExcelRecette} from './excelRecetteGuard.js';
import 'express-async-errors';
import express from 'express';
import helmet from 'helmet';
import {createVisualRouter} from './routes/visualGuide.js';
import {excelFilterInput} from './assistant/excelFilterGuide.js';
import {pool} from './db/pool.js';
const mode=assertExcelRecette();
const question='Filtrer la colonne A sur « Sérum »';
const mockFetch:typeof fetch=async(url,init)=>{
 if(String(url)!=='https://api.deepseek.com/chat/completions')throw new Error('Destination interdite.');
 const body=JSON.parse(String(init?.body)), context=JSON.parse(body.messages[1].content);
 const target=context.columns.find((c:{letter:string})=>c.letter==='A');
 if(body.max_tokens!==220||context.question!==question||!target)throw new Error('Mock refused.');
 return Response.json({choices:[{message:{content:JSON.stringify({kind:'filter',columnId:target.id,criterion:'Sérum',text:'Filtrer la colonne A.',confidence:'high'})}}]});
};
const app=express();app.disable('x-powered-by');app.use(helmet());
app.use((_req,res,next)=>{res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow');next();});
app.get('/health',async(_req,res)=>{try{
 const r=await pool.query("SELECT coalesce(sum((details->>'attempts')::int),0)::int AS attempts FROM audit_logs WHERE action='agent.visual.reserved'");
 res.json({ready:true,recette:true,excel:true,mode,mock:mode==='mock',remaining:Math.max(0,2-r.rows[0].attempts)});
 }catch{res.status(503).json({ready:false});}});
app.use((req,res,next)=>{if(req.method==='GET'&&req.path==='/api/app/visual/context/status'||req.method==='POST'&&req.path==='/api/app/visual/excel-filter')return next();return res.status(404).json({error:'Fonction non montée en recette.'});});
app.use(express.json({limit:'16kb'}));
app.use((req,res,next)=>{
 if(req.method==='POST'){
  const v=excelFilterInput(req.body);
  if(!v||v.question!==question||v.rangeKind!=='selection'||v.columns.length!==2||v.columns[0]?.letter!=='A'||v.columns[1]?.letter!=='B')return res.status(400).json({code:'visual_context_or_consent_invalid'});
 }
 return next();
});
app.use('/api',createVisualRouter(mode==='mock'?mockFetch:mode==='deepseek'?fetch:async()=>{throw new Error('Provider off.')}));
app.use((_req,res)=>res.status(404).json({error:'Fonction non montée en recette.'}));
app.use((err:Error&{type?:string},_req:express.Request,res:express.Response,_next:express.NextFunction)=>{res.status(err.type==='entity.too.large'?413:err.type==='entity.parse.failed'?400:503).json({error:'Requête recette refusée.'});});
const server=app.listen(4000,'0.0.0.0');
process.on('SIGTERM',()=>{server.close(()=>void pool.end());});
