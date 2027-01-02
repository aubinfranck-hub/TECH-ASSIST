import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { pool } from '../db/pool.js';
import { requireAppInstall } from '../middleware/appAuth.js';
import { logAudit } from '../utils/audit.js';
import { askContext,contextInput,contextConfig,contextPilotLimits,type ContextPilotLimits } from '../assistant/visualContext.js';
import {excelFilterInput,askExcelFilter} from '../assistant/excelFilterGuide.js';
import { askVisual,visualInput,visualConfigs,VisualError } from '../assistant/visualGuide.js';

const limiter=rateLimit({windowMs:60_000,limit:10,standardHeaders:true,legacyHeaders:false,skip:()=>process.env.NODE_ENV==='test'});
/** Reserve worst-case attempts atomically across service replicas. No question, screenshot, reply or token stored. */
async function reserve(installId:string,requestId:string,attempts:number,pilot?:ContextPilotLimits,kind:'context'|'excel_filter'='context'){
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
    if(n.session+attempts>10||n.recent+attempts>5||n.daily+attempts>100)throw new VisualError(429,'visual_budget');
    if(pilot){
      const p=await db.query("SELECT coalesce(sum((details->>'attempts')::int) FILTER (WHERE session_id=$1),0)::int AS session, coalesce(sum((details->>'attempts')::int) FILTER (WHERE created_at>now()-interval '1 day'),0)::int AS daily FROM audit_logs WHERE action='agent.visual.reserved' AND details->>'kind' IN ('context','excel_filter')",[session.id]);
      if(p.rows[0].session+attempts>pilot.sessionMax||p.rows[0].daily+attempts>pilot.dailyMax)throw new VisualError(429,'visual_context_pilot_budget');
    }
    await logAudit(db,{actorType:'client',actorId:installId,sessionId:session.id,orderId:session.order_id,action:'agent.visual.reserved',details:{requestId,attempts,...(pilot?{kind}:{})}});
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
  // Read-only capability check: no context, provider transport, reservation or account identifier is returned.
  router.get('/app/visual/context/status',limiter,requireAppInstall,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const limits=contextPilotLimits(req.appInstall!.id);
    if(req.appInstall!.platform!=='windows'||!contextConfig()||!limits)return res.json({available:false,code:'visual_context_pilot_unavailable'});
    try{
      const owned=await pool.query("SELECT s.id FROM sessions s JOIN orders o ON o.id=s.order_id WHERE o.app_install_id=$1 AND s.kind='assistance' AND s.platform='windows' AND s.status IN ('created','waiting_technician','active') AND (s.ends_at IS NULL OR s.ends_at>now()) LIMIT 2",[req.appInstall!.id]);
      if(owned.rows.length!==1)return res.json({available:false,code:'visual_active_session_required'});
      const counts=await pool.query("SELECT coalesce(sum((details->>'attempts')::int) FILTER (WHERE session_id=$1 AND details->>'kind' IN ('context','excel_filter')),0)::int AS pilot_session, coalesce(sum((details->>'attempts')::int) FILTER (WHERE created_at>now()-interval '1 day' AND details->>'kind' IN ('context','excel_filter')),0)::int AS pilot_daily, coalesce(sum((details->>'attempts')::int) FILTER (WHERE session_id=$1),0)::int AS session, coalesce(sum((details->>'attempts')::int) FILTER (WHERE actor_id=$2 AND created_at>now()-interval '15 minutes'),0)::int AS recent, coalesce(sum((details->>'attempts')::int) FILTER (WHERE created_at>now()-interval '1 day'),0)::int AS daily FROM audit_logs WHERE action='agent.visual.reserved'",[owned.rows[0].id,req.appInstall!.id]);
      const n=counts.rows[0];
      if(n.pilot_session>=limits.sessionMax||n.pilot_daily>=limits.dailyMax)return res.json({available:false,code:'visual_context_pilot_budget'});
      if(n.session>=10||n.recent>=5||n.daily>=100)return res.json({available:false,code:'visual_budget'});
      return res.json({available:true,excelFilterAvailable:process.env.VISUAL_EXCEL_FILTER_PILOT_ENABLED==='true'});
    }catch{return res.status(503).json({available:false,code:'visual_unavailable'});}
  });
  router.post('/app/visual/context',limiter,requireAppInstall,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const input=contextInput(req.body);
    if(!input)return res.status(400).json({code:'visual_context_or_consent_invalid'});
    if(req.appInstall!.platform!=='windows')return res.status(403).json({code:'visual_windows_only'});
    const config=contextConfig();
    if(!config)return res.status(503).json({code:'visual_not_configured'});
    const pilot=contextPilotLimits(req.appInstall!.id);
    if(!pilot)return res.status(403).json({code:'visual_context_pilot_unavailable'});
    const controller=new AbortController();
    const closed=()=>{if(!res.writableEnded)controller.abort();};
    res.once('close',closed);
    try{
      const sessionId=await reserve(req.appInstall!.id,input.requestId,1,pilot);
      const result=await askContext(input,config,fetchImpl,controller.signal);
      const still=await pool.query("SELECT 1 FROM sessions s JOIN orders o ON o.id=s.order_id WHERE s.id=$1 AND o.app_install_id=$2 AND s.status IN ('created','waiting_technician','active') AND (s.ends_at IS NULL OR s.ends_at>now())",[sessionId,req.appInstall!.id]);
      if(!still.rowCount||controller.signal.aborted)return res.status(410).json({code:'visual_session_closed'});
      return res.json(result);
    }catch(e){
      const err=e instanceof VisualError?e:new VisualError(503,'visual_unavailable');
      if(!res.headersSent&&!res.destroyed)return res.status(err.status).json({code:err.code});
    }finally{res.off('close',closed);}
  });
  router.post('/app/visual/excel-filter',limiter,requireAppInstall,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const input=excelFilterInput(req.body);
    if(!input)return res.status(400).json({code:'visual_context_or_consent_invalid'});
    if(req.appInstall!.platform!=='windows')return res.status(403).json({code:'visual_windows_only'});
    const config=contextConfig();
    if(!config||process.env.VISUAL_EXCEL_FILTER_PILOT_ENABLED!=='true')return res.status(503).json({code:'visual_not_configured'});
    const pilot=contextPilotLimits(req.appInstall!.id);
    if(!pilot)return res.status(403).json({code:'visual_context_pilot_unavailable'});
    const controller=new AbortController();const closed=()=>{if(!res.writableEnded)controller.abort();};res.once('close',closed);
    try{
      const sessionId=await reserve(req.appInstall!.id,input.requestId,1,pilot,'excel_filter');
      const result=await askExcelFilter(input,config,fetchImpl,controller.signal);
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
