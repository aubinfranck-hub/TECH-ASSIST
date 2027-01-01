// Standalone, attended-support preproduction. Does not import the production
// app, database, remote credentials, agent dispatch, payments or customer routes.
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import path from 'node:path';
import {signAuthToken} from './middleware/auth.js';
import {createTabletGuideRouter} from './routes/tabletGuide.js';
import {askQwenTabletGuide,qwenGuideConfig} from './services/tabletQwen.js';

const env=process.env;
function guard(){
  if(env.TECHASSIST_PILOT_ONLY!=='1'||env.NODE_ENV!=='production')throw Error('Mode recette isolé obligatoire.');
  let url:URL;try{url=new URL(env.APP_URL||'');}catch{throw Error('URL recette HTTPS obligatoire.');}
  if(url.protocol!=='https:'||!/(?:^|[.-])(recette|pilot|staging)(?:[.-]|$)/i.test(url.hostname)||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('URL recette HTTPS obligatoire.');
  if(Object.entries(env).some(([key,value])=>/^(?:DATABASE_URL|JEKO_.*|RUSTDESK_.*|GEMINI_API_KEY.*|DEEPSEEK_API_KEY|OPENAI_API_KEY|SMTP_.*|TWILIO_.*|ELEVENLABS_.*|SESSION_SECRETS_KEY)$/i.test(key)&&value?.trim()))throw Error('Secrets production, base ou contrôle distant interdits dans ce pilote.');
  const secrets=[env.PILOT_ACCESS_PASSWORD,env.PILOT_ADMIN_PASSWORD,env.JWT_SECRET];
  if(secrets.some(s=>!s||s.length<24)||new Set(secrets).size!==3)throw Error('Trois secrets indépendants générés sont requis.');
  if(!['mock','disabled','real'].includes(env.PILOT_QWEN_MODE||''))throw Error('Mode Qwen recette invalide.');
  if(env.PILOT_QWEN_MODE==='real'){
    if(env.PILOT_QWEN_REAL_APPROVED!=='1'||!qwenGuideConfig())throw Error('Qwen réel exige autorisation et configuration explicites.');
  }else if(env.TABLET_QWEN_API_KEY?.trim())throw Error('Clé réelle interdite hors mode réel autorisé.');
}
guard();
const mode=env.PILOT_QWEN_MODE!;
if(mode==='mock')env.TABLET_QWEN_API_KEY='synthetic-only-never-sent';
const reply='Simulation : le menu visible doit être vérifié. Proposez de consulter la rubrique Affichage uniquement si elle est présente.';
const fake:typeof fetch=async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:reply}}]}),{status:200});
const ask:typeof askQwenTabletGuide=mode==='mock'?(input,prompt,config,_send,signal)=>askQwenTabletGuide(input,prompt,config,fake,signal):askQwenTabletGuide;
const app=express();app.disable('x-powered-by');app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{directives:{'default-src':["'self'"],'img-src':["'self'",'data:','blob:'],'style-src':["'self'","'unsafe-inline'"],'font-src':["'self'",'data:'],'connect-src':["'self'"],'script-src':["'self'","'unsafe-inline'"],'form-action':["'self'"]}}}));
app.use((_req,res,next)=>{res.set('X-Robots-Tag','noindex, nofollow, noarchive');res.set('Cache-Control','no-store');res.set('Referrer-Policy','no-referrer');next();});
const equal=(a:string,b:string)=>timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());
const cookie='__Host-techassist-pilot';
const sig=(expiry:number)=>expiry+'.'+createHmac('sha256',env.PILOT_ACCESS_PASSWORD!).update(String(expiry)).digest('hex');
const permit=(raw:string)=>{const token=raw.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||'';const exp=Number(token.split('.')[0]);return Number.isSafeInteger(exp)&&exp>Date.now()&&exp<=Date.now()+4*3600_000&&equal(token,sig(exp));};
const html='<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex,nofollow"><title>TechAssist — recette privée</title><main style="font:18px system-ui;max-width:540px;margin:3em auto;padding:1em"><h1>TechAssist · recette privée</h1><p>Appareils de test uniquement. Aucune connexion distante automatique, aucun paiement, aucune donnée client.</p><form method="post" action="/pilot-access"><label>Mot de passe de recette <input type="password" name="password" required></label><button>Entrer</button></form></main></html>';
app.get('/api/health',(_req,res)=>res.json({status:'ok',mode:'pilot-only'}));
app.get('/robots.txt',(_req,res)=>res.type('text/plain').send('User-agent: *\nDisallow: /\n'));
app.post('/pilot-access',rateLimit({windowMs:15*60_000,limit:10}),express.urlencoded({extended:false,limit:'2kb'}),(req,res)=>{
 if(typeof req.body?.password!=='string'||!equal(req.body.password,env.PILOT_ACCESS_PASSWORD!))return res.status(401).type('html').send(html);
 const exp=Date.now()+4*3600_000;res.cookie(cookie,sig(exp),{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:4*3600_000});
 // The owner invitation fragment is preserved client-side by the login page's
 // browser navigation only if the owner reopens the original link after unlock.
 return res.redirect(303,'/pilote-remote');
});
app.use((req,res,next)=>{if(permit(req.headers.cookie||''))return next();if(req.path.startsWith('/api/'))return res.status(401).json({error:'Accès recette requis.'});return res.status(401).type('html').send(html);});
app.use('/api/admin/tablet-guide',express.json({limit:'500kb'}));
app.use(express.json({limit:'10kb'}));
app.get('/api/pilot-mode',(_req,res)=>res.json({mode,simulation:mode==='mock'}));
app.post('/api/auth/technician/login',rateLimit({windowMs:15*60_000,limit:10}),(req,res)=>{
 if(req.body?.username!=='pilot-admin'||typeof req.body?.password!=='string'||!equal(req.body.password,env.PILOT_ADMIN_PASSWORD!))return res.status(401).json({error:'Identifiant ou mot de passe de recette invalide.'});
 return res.json({token:signAuthToken({sub:'pilot-admin',role:'admin',username:'pilot-admin'})});
});
app.use('/api/admin/tablet-guide',createTabletGuideRouter(ask));
app.use('/api',(_req,res)=>res.status(404).json({error:'Route hors périmètre du pilote.'}));
const dist=path.resolve('apps/web/dist');
app.use('/assets',express.static(path.join(dist,'assets')));
app.get('/',(_req,res)=>res.redirect('/pilote-remote'));
app.get(['/pilote-remote','/remote-consent'],(_req,res)=>res.sendFile(path.join(dist,'index.html')));
app.use((_req,res)=>res.status(404).send('Hors périmètre recette.'));
app.use((_err:Error,_req:express.Request,res:express.Response,_next:express.NextFunction)=>res.status(400).json({error:'Requête de recette invalide.'}));
app.listen(Number(env.PORT)||4000,'0.0.0.0',()=>console.log('TechAssist pilote isolé prêt ; mode Qwen : '+mode));
