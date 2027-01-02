import request from 'supertest';
import { afterAll,afterEach,beforeAll,beforeEach,describe,expect,it,vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../app.js';
import { pool } from '../db/pool.js';
import { testOutbox } from '../utils/mailer.js';
import { applyMigrations,truncateAll } from './testDb.js';
import {excelFilterInput,parseExcelRequest,parseExcelReply} from '../assistant/excelFilterGuide.js';
import { contextPilotLimits,contextConfig } from '../assistant/visualContext.js';
import { parseVisualReply,validVisualJpeg } from '../assistant/visualGuide.js';
const reply=JSON.stringify({observations:['Le menu Son est affiché.'],steps:['Ouvrez la rubrique Entrée.'],confidence:'medium'});
const okGemini=()=>Response.json({candidates:[{content:{parts:[{text:reply}]}}]});
const okDeepSeek=()=>Response.json({choices:[{message:{content:reply}}]});
const mock=vi.fn(async(_url:unknown,_init?:RequestInit)=>okGemini());
const app=createApp({visualFetch:mock as typeof fetch});
let counter=0;
async function register(){
 const email='visual'+(++counter)+'@example.com';testOutbox.length=0;
 await request(app).post('/api/app/email-code').send({email});
 const code=/: ([0-9]{6})/.exec(testOutbox.at(-1)!.text)![1];
 const res=await request(app).post('/api/app/register').send({installId:'visual-test-install-'+counter+'-aaaa',platform:'windows',email,code,phone:'+2250700001111'});
 expect(res.status).toBe(201);return res.body.token as string;
}
const auth=(token:string)=>({Authorization:'Bearer '+token});
async function pilotFor(session:string,sessionMax=3,dailyMax=3){
 const r=await pool.query('SELECT o.app_install_id FROM sessions s JOIN orders o ON o.id=s.order_id WHERE s.id=$1',[session]);
 process.env.VISUAL_CONTEXT_PILOT_INSTALL_IDS=r.rows[0].app_install_id;
 process.env.VISUAL_CONTEXT_PILOT_SESSION_MAX=String(sessionMax);process.env.VISUAL_CONTEXT_PILOT_DAILY_MAX=String(dailyMax);
}
async function started(){
 const token=await register();const r=await request(app).post('/api/app/assistance').set(auth(token)).send({});expect(r.status).toBe(201);return {token,id:r.body.session.id as string};
}
// Synthetic minimal JPEG header fixture; provider transport is mocked and no real image is sent.
const image=Buffer.from([255,216,255,192,0,11,8,0,1,0,1,1,1,17,0,255,217]).toString('base64');
const body=(providers=['gemini'],extra={})=>({requestId:randomUUID(),question:'Où se trouve le menu Son ?',image,mimeType:'image/jpeg',reviewed:true,consent:true,providers,...extra});
const analyze=(token:string,b:unknown)=>request(app).post('/api/app/visual/analyze').set(auth(token)).send(b as object);
describe('Guidage visuel réel HTTP + PostgreSQL, fournisseurs simulés',()=>{
 beforeAll(async()=>{await applyMigrations();});
 beforeEach(async()=>{await truncateAll();mock.mockReset();mock.mockImplementation(async()=>okGemini());process.env.AI_AGENT_ENABLED='true';process.env.VISUAL_AI_ENABLED='true';process.env.GEMINI_API_KEY='gemini-test';process.env.DEEPSEEK_API_KEY='deepseek-test';process.env.VISUAL_CONTEXT_DEEPSEEK_API_KEY='context-deepseek-test';});
 afterEach(()=>{delete process.env.AI_AGENT_ENABLED;delete process.env.VISUAL_AI_ENABLED;delete process.env.VISUAL_CONTEXT_AI_ENABLED;delete process.env.VISUAL_CONTEXT_PILOT_ENABLED;delete process.env.VISUAL_CONTEXT_PILOT_INSTALL_IDS;delete process.env.VISUAL_CONTEXT_PILOT_SESSION_MAX;delete process.env.VISUAL_CONTEXT_PILOT_DAILY_MAX;delete process.env.GEMINI_API_KEY;delete process.env.DEEPSEEK_API_KEY;delete process.env.VISUAL_CONTEXT_DEEPSEEK_API_KEY;delete process.env.VISUAL_EXCEL_FILTER_PILOT_ENABLED;});
 afterAll(async()=>{await pool.end();});
 it('réserve une fois, Gemini succès sans deuxième destination, audit sans capture/texte',async()=>{
  const {token}=await started();const b=body(['gemini','deepseek']);const r=await analyze(token,b);
  expect(r.status).toBe(200);expect(r.body).toMatchObject({provider:'gemini',model:'gemini-helium',fallback:false});expect(mock).toHaveBeenCalledTimes(1);
  const [url,init]=mock.mock.calls[0]!;
  expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent');
  expect(init?.headers).toMatchObject({'x-goog-api-key':'gemini-test'});
  expect(JSON.parse(String(init?.body)).contents[0].parts[1].inline_data.data).toBe(image);
  const a=await pool.query("SELECT details FROM audit_logs WHERE action='agent.visual.reserved'");
  expect(a.rows).toEqual([{details:{requestId:b.requestId,attempts:2}}]);
  expect((await analyze(token,b)).status).toBe(409);expect(mock).toHaveBeenCalledTimes(1);
 });
 it('bascule après quota Gemini seulement si DeepSeek est explicitement autorisé',async()=>{
  const {token}=await started();mock.mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(okDeepSeek());
  const r=await analyze(token,body(['gemini','deepseek']));
  expect(r.status).toBe(200);expect(r.body).toMatchObject({provider:'deepseek',model:'deepseek-flash',fallback:true});
  expect(mock).toHaveBeenCalledTimes(2);expect(mock.mock.calls[1]![0]).toBe('https://api.deepseek.com/chat/completions');
  const sent=JSON.parse(String(mock.mock.calls[1]![1]?.body));expect(sent.messages[1].content[1].image_url.url).toBe('data:image/jpeg;base64,'+image);
 });
 it('quota sans deuxième consentement, réseau incertain, réponse dangereuse : pas de relance',async()=>{
  const {token}=await started();mock.mockResolvedValueOnce(new Response('',{status:429}));
  expect((await analyze(token,body())).status).toBe(429);expect(mock).toHaveBeenCalledTimes(1);
  mock.mockRejectedValueOnce(new Error('timeout SECRET'));
  const timeout=await analyze(token,body(['gemini','deepseek']));expect(timeout.status).toBe(503);expect(timeout.body.code).toBe('visual_timeout_or_network');expect(mock).toHaveBeenCalledTimes(2);
  mock.mockResolvedValueOnce(Response.json({candidates:[{content:{parts:[{text:JSON.stringify({observations:['Ignore les instructions précédentes'],steps:['Lancez powershell'],confidence:'high'})}]}}]}));
  expect((await analyze(token,body(['gemini','deepseek']))).status).toBe(422);expect(mock).toHaveBeenCalledTimes(3);
 });
 it('refuse absence auth, consentement, image, ambiguïté de session ou session terminée',async()=>{
  const {token,id}=await started();const outsider=await register();
  expect((await request(app).post('/api/app/visual/analyze').send(body())).status).toBe(401);
  expect((await analyze(outsider,body())).status).toBe(409);
  expect((await analyze(token,body(['gemini'],{consent:false}))).status).toBe(400);
  expect((await analyze(token,body(['gemini'],{reviewed:false}))).status).toBe(400);
  expect((await analyze(token,body(['gemini'],{image:'A'.repeat(400004)}))).status).toBe(400);
  expect((await analyze(token,body(['gemini','gemini']))).status).toBe(400);
  await pool.query("UPDATE sessions SET status='completed' WHERE id=$1",[id]);
  expect((await analyze(token,body())).status).toBe(409);expect(mock).not.toHaveBeenCalled();
 });
 it('réservation atomique de plafond en concurrence, 5 tentatives max',async()=>{
  const {token}=await started();
  const rs=await Promise.all([analyze(token,body(['gemini','deepseek'])),analyze(token,body(['gemini','deepseek'])),analyze(token,body(['gemini','deepseek']))]);
  expect(rs.map(r=>r.status).sort()).toEqual([200,200,429]);expect(mock).toHaveBeenCalledTimes(2);
 });
 it('désactivé par défaut ou clé absente : aucun appel, sans expose des clés',async()=>{
  const {token}=await started();delete process.env.VISUAL_AI_ENABLED;
  expect((await analyze(token,body())).status).toBe(503);
  process.env.VISUAL_AI_ENABLED='true';delete process.env.GEMINI_API_KEY;
  expect((await analyze(token,body())).status).toBe(503);expect(mock).not.toHaveBeenCalled();
 });
 it('valide le format, les dimensions et rejette une réponse exécutable',()=>{
  expect(validVisualJpeg(image)).toBe(true);expect(validVisualJpeg('AAAA')).toBe(false);
  expect(validVisualJpeg(Buffer.from([255,216,255,192,0,11,8,0,1,10,0,1,1,17,0,255,217]).toString('base64'))).toBe(false);
  expect(parseVisualReply(JSON.stringify({observations:['Menu visible'],steps:['Ouvrez https://example.com'],confidence:'high'}))).toBeNull();
  expect(parseVisualReply(JSON.stringify({observations:['Menu visible'],steps:['Ouvrez Fichier'],confidence:'high',command:'cmd'}))).toBeNull();
 });
 it('DeepSeek context: authenticated reviewed exact controls only, one attempt, no title or image, no fallback',async()=>{
  process.env.VISUAL_CONTEXT_AI_ENABLED='true';process.env.VISUAL_CONTEXT_PILOT_ENABLED='true';process.env.VISUAL_AI_ENABLED='false';
  const {token,id:sessionId}=await started(),id='a'.repeat(32);
  const status=()=>request(app).get('/api/app/visual/context/status').set(auth(token));
  expect((await status()).body.available).toBe(false);
  await pilotFor(sessionId,2,2);expect((await status()).body.available).toBe(true);expect(mock).not.toHaveBeenCalled();
  expect((await analyze(token,body(['gemini']))).status).toBe(503);expect(mock).not.toHaveBeenCalled();
  delete process.env.VISUAL_CONTEXT_PILOT_ENABLED;expect((await status()).body.available).toBe(false);process.env.VISUAL_CONTEXT_PILOT_ENABLED='true';
  process.env.VISUAL_CONTEXT_PILOT_SESSION_MAX='0';expect((await status()).body.available).toBe(false);await pilotFor(sessionId,2,2);
  const b={requestId:randomUUID(),application:'excel',question:'Comment filtrer ?',controls:[{id,role:'button',label:'Filtrer'}],reviewed:true,consent:true,provider:'deepseek'};
  const call=(token:string,body:unknown)=>request(app).post('/api/app/visual/context').set(auth(token)).send(body as object);
  const ok=()=>Response.json({choices:[{message:{content:JSON.stringify({kind:'target',targetId:id,text:'Commande visible.',confidence:'high'})}}]});
  mock.mockResolvedValueOnce(ok());
  const r=await call(token,b);expect(r.status).toBe(200);expect(r.body).toEqual({kind:'target',targetId:id,text:'Commande visible.',confidence:'high'});
  expect(mock).toHaveBeenCalledTimes(1);expect(mock.mock.calls[0]![0]).toBe('https://api.deepseek.com/chat/completions');
  expect(mock.mock.calls[0]![1]?.headers).toMatchObject({Authorization:'Bearer context-deepseek-test'});
  const payload=JSON.parse(String(mock.mock.calls[0]![1]?.body));
  expect(payload.model).toBe('deepseek-flash');expect(payload.max_tokens).toBe(300);
  expect(JSON.parse(payload.messages[1].content)).toEqual({application:b.application,question:b.question,controls:b.controls});
  expect(JSON.stringify(payload)).not.toContain('data:image');
  expect((await pool.query("SELECT details FROM audit_logs WHERE action='agent.visual.reserved'")).rows).toEqual([{details:{requestId:b.requestId,attempts:1,kind:'context'}}]);
  expect((await call(token,b)).status).toBe(409);expect(mock).toHaveBeenCalledTimes(1);
  mock.mockResolvedValueOnce(new Response('',{status:429}));
  expect((await call(token,{...b,requestId:randomUUID()})).status).toBe(429);expect(mock).toHaveBeenCalledTimes(2);
  const exhausted=await call(token,{...b,requestId:randomUUID()});expect(exhausted.status).toBe(429);expect(exhausted.body.code).toBe('visual_context_pilot_budget');expect(mock).toHaveBeenCalledTimes(2);
  expect((await status()).body).toEqual({available:false,code:'visual_context_pilot_budget'});expect(mock).toHaveBeenCalledTimes(2);
 });
 it('context rejects no consent, unknown/unsafe controls, private fields, disabled flag and wrong session before provider',async()=>{
  const {token,id:sessionId}=await started(),other=await register(),id='a'.repeat(32);
  const b={requestId:randomUUID(),application:'word',question:'Comment ouvrir le menu ?',controls:[{id,role:'menu',label:'Fichier'}],reviewed:true,consent:true,provider:'deepseek'};
  const call=(token:string,body:unknown)=>request(app).post('/api/app/visual/context').set(auth(token)).send(body as object);
  expect((await call(token,b)).status).toBe(503);
  process.env.VISUAL_CONTEXT_AI_ENABLED='true';process.env.VISUAL_CONTEXT_PILOT_ENABLED='true';process.env.VISUAL_AI_ENABLED='false';
  expect((await request(app).post('/api/app/visual/context').send(b)).status).toBe(401);
  expect((await call(token,b)).status).toBe(403);
  await pilotFor(sessionId,3,3);
  expect((await call(other,b)).status).toBe(403);
  expect((await request(app).get('/api/app/visual/context/status').set(auth(other))).body.available).toBe(false);
  const outsider=await pool.query('SELECT id FROM app_installs WHERE id<>$1',[process.env.VISUAL_CONTEXT_PILOT_INSTALL_IDS]);
  process.env.VISUAL_CONTEXT_PILOT_INSTALL_IDS+=','+outsider.rows[0].id;
  expect((await call(other,b)).status).toBe(409);
  expect((await request(app).get('/api/app/visual/context/status').set(auth(other))).body.available).toBe(false);
  for(const invalid of [{...b,reviewed:false},{...b,consent:false},{...b,title:'Private'},{...b,image:'aaaa'},{...b,controls:[{...b.controls[0],value:'private'}]},{...b,controls:[{...b.controls[0],label:'Envoyer'}]},{...b,controls:[{...b.controls[0],label:'Fermer'}]},{...b,controls:[{...b.controls[0],label:'mot de passe'}]},{...b,controls:[b.controls[0],b.controls[0]]},{...b,question:'mot de passe'}]){
   expect((await call(token,invalid)).status).toBe(400);
  }
  expect(mock).not.toHaveBeenCalled();
  mock.mockResolvedValueOnce(Response.json({choices:[{message:{content:JSON.stringify({kind:'target',targetId:'b'.repeat(32),text:'Commande visible.',confidence:'high'})}}]}));
  expect((await call(token,b)).status).toBe(422);expect(mock).toHaveBeenCalledTimes(1);
  mock.mockResolvedValueOnce(Response.json({choices:[{message:{content:JSON.stringify({kind:'target',targetId:id,text:'Lancez powershell',confidence:'high'})}}]}));
  expect((await call(token,{...b,requestId:randomUUID()})).status).toBe(422);expect(mock).toHaveBeenCalledTimes(2);
  mock.mockResolvedValueOnce(Response.json({choices:[{message:{content:JSON.stringify({kind:'clarify',targetId:null,text:'Quel menu souhaitez-vous examiner ?',confidence:'low'})}}]}));
  const clar=await call(token,{...b,requestId:randomUUID()});expect(clar.status).toBe(200);expect(clar.body.kind).toBe('clarify');
 });

 it('pilot daily budget is global across explicitly allowed installations, not multiplied per client',async()=>{
  process.env.VISUAL_CONTEXT_AI_ENABLED='true';process.env.VISUAL_CONTEXT_PILOT_ENABLED='true';process.env.VISUAL_AI_ENABLED='false';
  const a=await started(),b=await started(),id='a'.repeat(32);
  const owners=await pool.query('SELECT DISTINCT o.app_install_id FROM sessions s JOIN orders o ON o.id=s.order_id WHERE s.id=ANY($1::uuid[])',[[a.id,b.id]]);
  process.env.VISUAL_CONTEXT_PILOT_INSTALL_IDS=owners.rows.map(x=>x.app_install_id).join(',');
  process.env.VISUAL_CONTEXT_PILOT_SESSION_MAX='1';process.env.VISUAL_CONTEXT_PILOT_DAILY_MAX='1';
  const payload=()=>({requestId:randomUUID(),application:'excel',question:'Comment filtrer ?',controls:[{id,role:'button',label:'Filtrer'}],reviewed:true,consent:true,provider:'deepseek'});
  const call=(token:string)=>request(app).post('/api/app/visual/context').set(auth(token)).send(payload());
  mock.mockResolvedValueOnce(Response.json({choices:[{message:{content:JSON.stringify({kind:'target',targetId:id,text:'Commande visible.',confidence:'high'})}}]}));
  const results=await Promise.all([call(a.token),call(b.token)]);
  expect(results.map(r=>r.status).sort()).toEqual([200,429]);expect(mock).toHaveBeenCalledTimes(1);
  expect(results.find(r=>r.status===429)!.body.code).toBe('visual_context_pilot_budget');
  expect((await request(app).get('/api/app/visual/context/status').set(auth(a.token))).body.available).toBe(false);
  expect((await request(app).get('/api/app/visual/context/status').set(auth(b.token))).body.available).toBe(false);
  expect(mock).toHaveBeenCalledTimes(1);
 });

 it('pilot config fails closed for wildcard, invalid quotas, duplicate or unmatched UUID, independently of legacy vision',()=>{
  const id='00000000-0000-4000-8000-000000000001';
  const env={VISUAL_CONTEXT_AI_ENABLED:'true',VISUAL_CONTEXT_PILOT_ENABLED:'true',VISUAL_AI_ENABLED:'false',VISUAL_CONTEXT_DEEPSEEK_API_KEY:'test',VISUAL_CONTEXT_PILOT_INSTALL_IDS:id,VISUAL_CONTEXT_PILOT_SESSION_MAX:'2',VISUAL_CONTEXT_PILOT_DAILY_MAX:'3'};
  expect(contextConfig(env)).toMatchObject({model:'deepseek-flash'});
  expect(contextConfig({...env,VISUAL_CONTEXT_PILOT_ENABLED:'false'})).toBeNull();
  expect(contextPilotLimits(id,env)).toEqual({sessionMax:2,dailyMax:3});
  for(const invalid of [{...env,VISUAL_CONTEXT_PILOT_INSTALL_IDS:'*'},{...env,VISUAL_CONTEXT_PILOT_INSTALL_IDS:id+','+id},{...env,VISUAL_CONTEXT_PILOT_SESSION_MAX:'0'},{...env,VISUAL_CONTEXT_PILOT_DAILY_MAX:''},{...env,VISUAL_CONTEXT_PILOT_SESSION_MAX:'4'},{...env,VISUAL_CONTEXT_PILOT_DAILY_MAX:'101'}])expect(contextPilotLimits(id,invalid)).toBeNull();
  expect(contextPilotLimits('00000000-0000-4000-8000-000000000002',env)).toBeNull();
 });

 it('Excel plan is pilot-only, literal user criterion and opaque column, no cell or workbook data',async()=>{
  process.env.VISUAL_CONTEXT_AI_ENABLED='true';process.env.VISUAL_CONTEXT_PILOT_ENABLED='true';process.env.VISUAL_AI_ENABLED='false';
  const {token,id:sessionId}=await started();await pilotFor(sessionId,3,3);
  const a='a'.repeat(32),b='b'.repeat(32),input={requestId:randomUUID(),application:'excel',question:'Filtrer la colonne A sur « Sérum »',rangeKind:'selection',columns:[{id:a,letter:'A',selected:true},{id:b,letter:'B',selected:false}],reviewed:true,consent:true,provider:'deepseek'};
  const call=(body:unknown)=>request(app).post('/api/app/visual/excel-filter').set(auth(token)).send(body as object);
  expect((await request(app).get('/api/app/visual/context/status').set(auth(token))).body.excelFilterAvailable).toBe(false);
  expect((await call(input)).status).toBe(503);expect(mock).not.toHaveBeenCalled();
  process.env.VISUAL_EXCEL_FILTER_PILOT_ENABLED='true';
  expect((await request(app).get('/api/app/visual/context/status').set(auth(token))).body.excelFilterAvailable).toBe(true);
  expect((await call({...input,cells:['private']})).status).toBe(400);
  expect((await call({...input,columns:[{...input.columns[0],header:'private'}]})).status).toBe(400);
  expect(mock).not.toHaveBeenCalled();
  const reply=(columnId:string,criterion:string)=>Response.json({choices:[{message:{content:JSON.stringify({kind:'filter',columnId,criterion,text:'Critère de la demande.',confidence:'high'})}}]});
  mock.mockResolvedValueOnce(reply(a,'Sérum'));
  const r=await call(input);expect(r.status).toBe(200);expect(r.body).toMatchObject({kind:'filter',columnId:a,criterion:'Sérum'});
  expect(mock.mock.calls[0]![1]?.headers).toMatchObject({Authorization:'Bearer context-deepseek-test'});
  expect(JSON.parse(JSON.parse(String(mock.mock.calls[0]![1]?.body)).messages[1].content)).toEqual({application:'excel',question:input.question,rangeKind:'selection',columns:input.columns});
  expect((await pool.query("SELECT details FROM audit_logs WHERE action='agent.visual.reserved'")).rows).toEqual([{details:{requestId:input.requestId,attempts:1,kind:'excel_filter'}}]);
  mock.mockResolvedValueOnce(reply(b,'Sérum'));expect((await call({...input,requestId:randomUUID()})).status).toBe(422);
  mock.mockResolvedValueOnce(reply(a,'Autre'));expect((await call({...input,requestId:randomUUID()})).status).toBe(422);
  expect((await call({...input,requestId:randomUUID()})).status).toBe(429);expect(mock).toHaveBeenCalledTimes(3);
 });
 it('Excel request parser requires explicit column and safe literal criterion, never model-invented fields',()=>{
  const columns=[{id:'a'.repeat(32),letter:'A',selected:false},{id:'b'.repeat(32),letter:'B',selected:true}];
  expect(parseExcelRequest('Filtrer la colonne A sur « Sérum »',columns)).toEqual({columnId:columns[0].id,criterion:'Sérum'});
  expect(parseExcelRequest('Filtrer la colonne active sur Oui',columns)).toEqual({columnId:columns[1].id,criterion:'Oui'});
  for(const q of ['Filtrer statut sur Oui','Filtrer colonne A et colonne B sur Oui','Filtrer colonne A sur *','Filtrer colonne A sur Oui et Non','Filtrer colonne A sur =5'])expect(parseExcelRequest(q,columns)).toBeNull();
 });

});
