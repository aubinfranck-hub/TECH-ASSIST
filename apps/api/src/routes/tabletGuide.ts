import { Router, type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { askQwenTabletGuide, qwenGuideConfig } from '../services/tabletQwen.js';
import { validateTabletGuide, TABLET_GUIDE_PROMPT, safePilotReply } from '../services/tabletGuide.js';
import { RemotePilotStore, PilotError } from '../services/remotePilot.js';

export function createTabletGuideRouter(ask = askQwenTabletGuide, store = new RemotePilotStore()) {
  const router = Router();
  router.use((_req,res,next)=>{res.set('Cache-Control','no-store');res.set('Referrer-Policy','no-referrer');next();});
  const limit=rateLimit({windowMs:60_000,limit:40,standardHeaders:true,legacyHeaders:false,skip:()=>process.env.NODE_ENV==='test'});
  const admin = requireAuth('admin');
  const body=(req:Request):Record<string,unknown>=>req.body && typeof req.body==='object'?req.body:{};
  function handle(fn:(req:Request,res:Response)=>unknown|Promise<unknown>) {
    return async(req:Request,res:Response,_next:NextFunction)=>{
      try {await fn(req,res);}
      catch(e){if(e instanceof PilotError)return res.status(e.status).json({error:e.message});return res.status(503).json({error:'Pilote indisponible. Aucun contrôle effectué.'});}
    };
  }
  // Direct paid analysis from the old pilot is intentionally disabled.
  router.post('/',admin,(_req,res)=>res.status(409).json({error:'Une session appairée et autorisée est requise.'}));
  router.post('/sessions',admin,limit,handle((req,res)=>res.status(201).json(store.start(req.auth!.sub,body(req).platform))));
  router.get('/sessions/current',admin,limit,handle((req,res)=>res.json({session:store.current(req.auth!.sub)})));
  router.get('/sessions/:id',admin,limit,handle((req,res)=>res.json({session:store.view(store.admin(req.params.id,req.auth!.sub))})));
  router.post('/sessions/:id/end',admin,limit,handle((req,res)=>res.json({session:store.end(store.admin(req.params.id,req.auth!.sub),'admin')})));
  // Invitation secret is passed in the JSON body, never in path, query or logs.
  router.post('/owner/status',limit,handle((req,res)=>res.json({session:store.ownerView(store.owner(body(req).id,body(req).invite))})));
  router.post('/owner/accept',limit,handle((req,res)=>res.json({session:store.accept(store.owner(body(req).id,body(req).invite),body(req))})));
  router.post('/owner/revoke',limit,handle((req,res)=>{const s=store.owner(body(req).id,body(req).invite);store.end(s,'owner');return res.json({session:store.ownerView(s)});}));
  router.post('/sessions/:id/analyze',admin,limit,handle(async(req,res)=>{
    const session=store.admin(req.params.id,req.auth!.sub);
    const input=validateTabletGuide(req.body);
    if(!input) throw new PilotError(400,'Capture JPEG et consentement explicite requis.');
    if(!qwenGuideConfig()) throw new PilotError(503,'Qwen non configuré.');
    const requestId=body(req).requestId;
    const signal=store.begin(session,requestId);
    try {
      const reply=safePilotReply(await ask(input,TABLET_GUIDE_PROMPT,process.env,fetch,signal));
      if(!reply) throw new PilotError(422,"Suggestion non sûre ou ambiguë : vérification humaine requise.");
      store.finish(session,requestId as string);
      return res.json({reply,proposalId:requestId,session:store.view(session)});
    } catch(e) {
      store.failed(session);
      if(e instanceof PilotError) throw e;
      if(signal.aborted) throw new PilotError(410,'Session terminée : suggestion écartée.');
      if((e as {status?:number})?.status===429) throw new PilotError(429,'Quota Qwen atteint. Aucun nouvel appel automatique.');
      throw new PilotError(503,'Analyse IA indisponible. Aucun contrôle effectué.');
    }
  }));
  router.post('/sessions/:id/decision',admin,limit,handle((req,res)=>res.json({session:store.decide(store.admin(req.params.id,req.auth!.sub),body(req).proposalId,body(req).decision)})));
  return router;
}
