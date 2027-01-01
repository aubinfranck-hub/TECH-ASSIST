import express from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { describe,it,expect,vi,beforeEach,afterEach } from 'vitest';
import { signAuthToken } from '../middleware/auth.js';
import { createTabletGuideRouter } from '../routes/tabletGuide.js';
import { RemotePilotStore } from '../services/remotePilot.js';
import { validateTabletGuide } from '../services/tabletGuide.js';
const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');
const capture={image:jpeg,mimeType:'image/jpeg',question:'Quel menu ?',consent:true};
const ROOT='/api/admin/tablet-guide';
describe('Pilote PC / tablette : appairage, consentement et IA en lecture seule',()=>{
  const old=process.env.TABLET_QWEN_API_KEY;
  beforeEach(()=>{process.env.TABLET_QWEN_API_KEY='fake-key';});
  afterEach(()=>{if(old===undefined)delete process.env.TABLET_QWEN_API_KEY;else process.env.TABLET_QWEN_API_KEY=old;});
  function setup(){
    let now=1_000_000;
    const store=new RemotePilotStore(()=>now);
    const guide=vi.fn(async()=> 'Ouvrir le menu visible Paramètres.');
    const app=express().use(express.json()).use(ROOT,createTabletGuideRouter(guide,store));
    const token=(role:'admin'|'technician'|'partner',sub='test-'+role)=>signAuthToken({role,sub,username:'test'});
    const post=(path:string,body:object={},role:'admin'|'technician'|'partner'='admin',sub?:string)=>request(app).post(ROOT+path).set('Authorization','Bearer '+token(role,sub)).send(body);
    const get=(path:string,sub?:string)=>request(app).get(ROOT+path).set('Authorization','Bearer '+token('admin',sub));
    const owner=(path:string,body:object)=>request(app).post(ROOT+'/owner/'+path).send(body);
    async function start(platform:'windows'|'android'='android'){const r=await post('/sessions',{platform});expect(r.status).toBe(201);return {id:r.body.session.id,invite:r.body.invite,path:'/sessions/'+r.body.session.id};}
    async function accept(s:Awaited<ReturnType<typeof start>>,qwenConsent=true,scope='manual-control'){
      const r=await owner('accept',{id:s.id,invite:s.invite,peer:'TEST123456',scope,ownerConsent:true,qwenConsent});expect(r.status).toBe(200);return r;
    }
    function analyze(s:Awaited<ReturnType<typeof start>>,requestId=randomUUID(),payload=capture){return post(s.path+'/analyze',{...payload,requestId});}
    return {app,guide,post,get,owner,start,accept,analyze,advance:(ms:number)=>now+=ms};
  }
  it('anonymous, technician, partner and old endpoint cannot invoke the provider',async()=>{
    const s=setup();
    expect((await request(s.app).post(ROOT+'/sessions').send({platform:'windows'})).status).toBe(401);
    expect((await s.post('/sessions',{platform:'windows'},'technician')).status).toBe(403);
    expect((await s.post('/sessions',{platform:'windows'},'partner')).status).toBe(403);
    expect((await s.post('/',capture)).status).toBe(409);
    expect(s.guide).not.toHaveBeenCalled();
  });
  it('Windows and Android invitations are bound to one admin, no peer until owner accepts',async()=>{
    const s=setup();const a=await s.start('windows');
    expect((await s.get(a.path,'other-admin')).status).toBe(404);
    expect((await s.get('/sessions/current','other-admin')).body.session).toBeNull();
    expect((await s.get('/sessions/current')).body.session.id).toBe(a.id);
    expect((await s.get(a.path)).body.session.peer).toBeUndefined();
    expect((await s.analyze(a)).status).toBe(403);
    expect((await s.owner('accept',{id:a.id,invite:'x'.repeat(32),peer:'TEST123456',scope:'view',ownerConsent:true,qwenConsent:true})).status).toBe(404);
    expect((await s.owner('accept',{id:a.id,invite:a.invite,peer:'TEST123456',scope:'view',ownerConsent:false,qwenConsent:true})).status).toBe(400);
    await s.accept(a,false,'view');
    expect((await s.get(a.path)).body.session).toMatchObject({peer:'TEST123456',scope:'view',qwenConsent:false});
    expect((await s.analyze(a)).status).toBe(403);
    expect((await s.owner('accept',{id:a.id,invite:a.invite,peer:'OTHER123',scope:'view',ownerConsent:true,qwenConsent:false})).status).toBe(409);
    expect((await s.post('/sessions',{platform:'android'})).status).toBe(409);
    expect((await s.post(a.path+'/end')).body.session.status).toBe('ended');
    const b=await s.start('android');await s.accept(b,true);
    expect((await s.get(b.path)).body.session.platform).toBe('android');
    expect(s.guide).not.toHaveBeenCalled();
  });
  it('one capture, one provider request; explicit approval/rejection once; quota enforced across sessions',async()=>{
    const s=setup();const a=await s.start();await s.accept(a);
    for(const body of [{...capture,consent:false},{...capture,mimeType:'image/png'},{...capture,image:'YWJjZA=='},{...capture,question:'x'.repeat(301)}])
      expect((await s.post(a.path+'/analyze',{...body,requestId:randomUUID()})).status).toBe(400);
    const id=randomUUID();const r=await s.analyze(a,id);expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');expect(r.body).toMatchObject({proposalId:id,reply:'Ouvrir le menu visible Paramètres.'});
    expect((await s.analyze(a,id)).status).toBe(409);
    expect((await s.analyze(a)).status).toBe(409);
    expect((await s.post(a.path+'/decision',{proposalId:id,decision:'approved'},'admin','other-admin')).status).toBe(404);
    expect((await s.post(a.path+'/decision',{proposalId:id,decision:'approved'})).body.session.proposal.state).toBe('approved');
    expect((await s.post(a.path+'/decision',{proposalId:id,decision:'approved'})).status).toBe(409);
    for(let i=0;i<4;i++){const r=await s.analyze(a);expect(r.status).toBe(200);expect((await s.post(a.path+'/decision',{proposalId:r.body.proposalId,decision:'rejected'})).status).toBe(200);}
    await s.post(a.path+'/end');const b=await s.start();await s.accept(b);
    expect((await s.analyze(b)).status).toBe(429);expect(s.guide).toHaveBeenCalledTimes(5);
  });
  it('revocation stops in-flight analysis, erases peer and rejects further requests',async()=>{
    const s=setup();const a=await s.start();await s.accept(a);
    let resolveGuide:(value:string)=>void=()=>{};
    s.guide.mockImplementationOnce(()=>new Promise(r=>resolveGuide=r));
    const work=s.analyze(a).then(r=>r);
    for(let i=0;i<100&&!s.guide.mock.calls.length;i++)await new Promise(r=>setTimeout(r,10));
    expect(s.guide).toHaveBeenCalledTimes(1);
    expect((await s.owner('revoke',{id:a.id,invite:a.invite})).body.session.status).toBe('revoked');
    resolveGuide('Late suggestion');
    expect((await work).status).toBe(410);
    const view=(await s.get(a.path)).body.session;expect(view.peer).toBeUndefined();expect(view.proposal).toBeUndefined();
    expect((await s.analyze(a)).status).toBe(403);expect(s.guide).toHaveBeenCalledTimes(1);
  });
  it('expires pending and accepted sessions, never forwards after expiry',async()=>{
    const s=setup();const a=await s.start();s.advance(5*60_000);
    expect((await s.owner('accept',{id:a.id,invite:a.invite,peer:'TEST123456',scope:'view',ownerConsent:true,qwenConsent:true})).status).toBe(409);
    const b=await s.start();await s.accept(b);s.advance(20*60_000);
    expect((await s.analyze(b)).status).toBe(403);expect(s.guide).not.toHaveBeenCalled();
  });
  it('no provider when unconfigured; quota/network errors do not retry a capture',async()=>{
    const s=setup();const a=await s.start();await s.accept(a);delete process.env.TABLET_QWEN_API_KEY;
    expect((await s.analyze(a)).status).toBe(503);expect(s.guide).not.toHaveBeenCalled();
    process.env.TABLET_QWEN_API_KEY='fake-key';s.guide.mockRejectedValueOnce(Object.assign(new Error('upstream secret'),{status:429}));
    const id=randomUUID();const r=await s.analyze(a,id);expect(r.status).toBe(429);expect(JSON.stringify(r.body)).not.toContain('upstream secret');
    expect((await s.analyze(a,id)).status).toBe(409);expect(s.guide).toHaveBeenCalledTimes(1);
  });
  it('refuses a risky proposal without giving approval controls',async()=>{
    const s=setup();const a=await s.start();await s.accept(a);s.guide.mockResolvedValueOnce('Ouvrir PowerShell et saisir le mot de passe');
    expect((await s.analyze(a)).status).toBe(422);expect((await s.get(a.path)).body.session.proposal).toBeUndefined();
    expect(s.guide).toHaveBeenCalledTimes(1);
  });
  it('invalid JPEG never reaches provider',()=>{
    expect(validateTabletGuide({...capture,image:'A'.repeat(400_004)})).toBeNull();
    expect(validateTabletGuide({...capture,image:Buffer.from([255,216,255,224]).toString('base64')})).toBeNull();
    expect(validateTabletGuide(null)).toBeNull();expect(validateTabletGuide(capture)).toEqual(capture);
  });
});
