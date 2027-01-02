import './visualRecetteGuard.js';
import 'express-async-errors';
import express from 'express';
import helmet from 'helmet';
import { createVisualRouter } from './routes/visualGuide.js';
import { pool } from './db/pool.js';
const mock=process.env.VISUAL_RECETTE_MOCK==='1';
const fakeFetch:typeof fetch=async(url)=>{
 const reply=JSON.stringify({observations:['SIMULATION CI : rouge'],steps:[],confidence:'medium'});
 return Response.json(String(url).includes('googleapis.com')?{candidates:[{content:{parts:[{text:reply}]}}]}:{choices:[{message:{content:reply}}]});
};
const app=express();
app.disable('x-powered-by');app.use(helmet());
app.use((_req,res,next)=>{res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow');next();});
app.get('/health',async(_req,res)=>{try{await pool.query('SELECT 1');res.json({ready:true,recette:true,mock});}catch{res.status(503).json({ready:false});}});
app.use('/api/app/visual/analyze',express.json({limit:'430kb'}));
app.use('/api',createVisualRouter(mock?fakeFetch:fetch));
app.use((_req,res)=>res.status(404).json({error:'Fonction non montée en recette.'}));
// No app/register, payment, email, remote control, owner account startup or background job.
app.use((err:Error&{type?:string},_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
 res.status(err.type==='entity.too.large'?413:err.type==='entity.parse.failed'?400:503).json({error:'Requête recette refusée.'});
});
const server=app.listen(4000,'0.0.0.0');
process.on('SIGTERM',()=>{server.close(()=>void pool.end());});
