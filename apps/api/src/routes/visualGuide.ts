import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { pool } from '../db/pool.js';
import { requireAppInstall } from '../middleware/appAuth.js';
import { logAudit } from '../utils/audit.js';
import { askContext,contextInput,contextConfig } from '../assistant/visualContext.js';
import { askVisual,visualInput,visualConfigs,VisualError } from '../assistant/visualGuide.js';

const limiter=rateLimit({windowMs:60_000,limit:10,standardHeaders:true,legacyHeaders:false,skip:()=>process.env.NODE_ENV==='test'});
/** Reserve worst-case attempts atomically across service replicas. No question, screenshot, reply or token stored. */
async function reserve(installId:string,requestId:string,attempts:number){
  const db=await pool.connect();
  try{
    await db.query('BEGIN');
    await db.query("SELECT pg_advisory_xact_lock(hashtext('techassist-visual-budget'))");
    const owned=await db.query(
      "SELECT s.id,s.order_id FROM sessions s JOIN orders o ON o.id=s.order_id WHERE o.app_install_id=$1 AND s.kind='assistance' AND s.platform='windows' AND s.status IN ('created','waiting_technician','active') AND (s.ends_at IS NULL OR s.ends_at>now()) ORDER BY s.created_at DESC LIMIT 2 FOR UPDATE OF s",
      [installId]);
    if(owned.rows.length!==1)throw new VisualError(409,'visual_active_session_required');
    const session=owned.rows[0];
    const dupe=await db.query("SELECT 1 FROM audit_logs WHERE action='agent.visual.reserved' AND actor_id=$1 AND details->>'requestId'=$2 LIMIT 1",[installId,requestId]);
    if(dupe.rowCount)throw new VisualError(409,'visual_duplicate');
    const limits=await db.query(
      "SELECT coalesce(sum((details->>'attempts')::int) FILTER (WHERE session_id=$1),0)::int AS session, coalesce(sum((details->>'attempts')::int) FILTER (WHERE actor_id=$2 AND created_at>now()-interval '15 minutes'),0)::int AS recent, coalesce(sum((details->>'attempts')::int) FILTER (WHERE created_at>now()-interval '1 day'),0)::int AS daily FROM audit_logs WHERE action='agent.visual.reserved'",
      [session.id,installId]);
    const n=limits.rows[0];
    if(process.env.CONTEXT_RECETTE_MODE==='1'){
      if(installId!=='00000000-0000-4000-8000-000000018797')throw new VisualError(403,'visual_recette_install_only');
      const all=await db.query("SELECT coalesce(sum((details->>'attempts')::int),0)::int AS attempts FROM audit_logs WHERE action='agent.visual.reserved'");
      if(attempts!==1||all.rows[0].attempts+attempts>2)throw new VisualError(429,'visual_budget');
    }
    if(n.session+attempts>10||n.recent+attempts>5||n.daily+attempts>100)throw new VisualError(429,'visual_budget');
    await logAudit(db,{actorType:'client',actorId:installId,sessionId:session.id,orderId:session.order_id,action:'agent.visual.reserved',details:{requestId,attempts}});
    await db.query('COMMIT');
    return session.id as string;
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
export function createVisualRouter(fetchImpl:typeof fetch=fetch){
  const router=Router();
  router.post('/app/visual/analyze',limiter,requireAppInstall,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const input=visualInput(req.body);
    if(!input)return res.status(400).json({code:'visual_consent_or_image_invalid'});
    if(req.appInstall!.platform!=='windows')return res.status(403).json({code:'visual_windows_only'});
    const configs=visualConfigs(input.providers);
    if(!configs.length)return res.status(503).json({code:'visual_not_configured'});
    const controller=new AbortController();
    const closed=()=>{if(!res.writableEnded)controller.abort();};
    res.once('close',closed);
    try{
      const sessionId=await reserve(req.appInstall!.id,input.requestId,configs.length);
      const result=await askVisual(input,configs,fetchImpl,controller.signal);
      // If the session was closed during the request, discard the result.
      const still=await pool.query("SELECT 1 FROM sessions s JOIN orders o ON o.id=s.order_id WHERE s.id=$1 AND o.app_install_id=$2 AND s.status IN ('created','waiting_technician','active') AND (s.ends_at IS NULL OR s.ends_at>now())",[sessionId,req.appInstall!.id]);
      if(!still.rowCount||controller.signal.aborted)return res.status(410).json({code:'visual_session_closed'});
      return res.json(result);
    }catch(e){
      // Never log the input, provider response, raw exception or auth tokens.
      const err=e instanceof VisualError?e:new VisualError(503,'visual_unavailable');
      if(!res.headersSent&&!res.destroyed) return res.status(err.status).json({code:err.code});
    }finally{res.off('close',closed);}
  });
  router.post('/app/visual/context',limiter,requireAppInstall,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const input=contextInput(req.body);
    if(!input)return res.status(400).json({code:'visual_context_or_consent_invalid'});
    if(req.appInstall!.platform!=='windows')return res.status(403).json({code:'visual_windows_only'});
    if(process.env.CONTEXT_RECETTE_MODE==='1'){
      const labels=['Étape 1 : Vérifier les commandes','Étape 1 : Vérifiée','Étape 2 : Examiner le document fictif'];
      const first=input.question==='Comment vérifier les commandes de cette formation fictive ?'&&!input.previous&&input.controls.length===1&&input.controls[0]?.label===labels[0];
      const second=input.question==='Comment examiner le document fictif après vérification ?'&&input.previous?.label===labels[0]&&input.previous.state==='not_visible'&&input.controls.length===2&&input.controls.some(c=>c.label===labels[1])&&input.controls.some(c=>c.label===labels[2]);
      if(input.application!=='techassist-fixture'||input.controls.some(c=>c.role!=='button')||!(first||second))return res.status(400).json({code:'visual_recette_fixture_only'});
    }
    const config=contextConfig();
    if(!config)return res.status(503).json({code:'visual_not_configured'});
    const controller=new AbortController();
    const closed=()=>{if(!res.writableEnded)controller.abort();};
    res.once('close',closed);
    try{
      const sessionId=await reserve(req.appInstall!.id,input.requestId,1);
      const result=await askContext(input,config,fetchImpl,controller.signal);
      const still=await pool.query("SELECT 1 FROM sessions s JOIN orders o ON o.id=s.order_id WHERE s.id=$1 AND o.app_install_id=$2 AND s.status IN ('created','waiting_technician','active') AND (s.ends_at IS NULL OR s.ends_at>now())",[sessionId,req.appInstall!.id]);
      if(!still.rowCount||controller.signal.aborted)return res.status(410).json({code:'visual_session_closed'});
      return res.json(result);
    }catch(e){
      const err=e instanceof VisualError?e:new VisualError(503,'visual_unavailable');
      if(!res.headersSent&&!res.destroyed)return res.status(err.status).json({code:err.code});
    }finally{res.off('close',closed);}
  });
  return router;
}
