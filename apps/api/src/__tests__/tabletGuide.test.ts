import express from 'express';
import request from 'supertest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signAuthToken } from '../middleware/auth.js';
import { createTabletGuideRouter } from '../routes/tabletGuide.js';
import { validateTabletGuide, TABLET_GUIDE_PROMPT } from '../services/tabletGuide.js';
const jpeg = Buffer.from([255,216,255,224,255,217]).toString('base64');
const valid = {image:jpeg,mimeType:'image/jpeg',question:'Quel menu ?',consent:true};

describe('Pilote tablette, guide IA sans action',()=>{
  const old=process.env.GEMINI_API_KEY;
  beforeEach(()=>{process.env.GEMINI_API_KEY='fake-key';});
  afterEach(()=>{if(old===undefined) delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=old;});
  function setup(){
    const guide=vi.fn(async()=>({text:'Sélectionner le menu visible Paramètres.',model:'mock'}));
    const app=express().use(express.json()).use('/api/admin/tablet-guide',createTabletGuideRouter(guide));
    const token=(role:'admin'|'technician'|'partner')=>signAuthToken({role,sub:'test-'+role,username:'test'});
    const post=(body:unknown,role:'admin'|'technician'|'partner'='admin')=>request(app).post('/api/admin/tablet-guide').set('Authorization','Bearer '+token(role)).send(body as object);
    return {app,guide,post};
  }
  it('refuse un anonyme, technicien et partenaire avant appel IA',async()=>{
    const s=setup();
    expect((await request(s.app).post('/api/admin/tablet-guide').send(valid)).status).toBe(401);
    expect((await s.post(valid,'technician')).status).toBe(403);
    expect((await s.post(valid,'partner')).status).toBe(403);
    expect(s.guide).not.toHaveBeenCalled();
  });
  it('refuse sans consentement, mauvais type ou donnée non JPEG',async()=>{
    const s=setup();
    for(const body of [{...valid,consent:false},{...valid,mimeType:'image/png'},{...valid,image:'YWJjZA=='},{...valid,question:'a'.repeat(301)}]) expect((await s.post(body)).status).toBe(400);
    expect(s.guide).not.toHaveBeenCalled();
  });
  it('un seul appel à l’IA configurée, réponse textuelle seulement',async()=>{
    const s=setup(), r=await s.post(valid);
    expect(r.status).toBe(200); expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toEqual({reply:'Sélectionner le menu visible Paramètres.'});
    expect(s.guide).toHaveBeenCalledTimes(1);
    expect(s.guide).toHaveBeenCalledWith('Quel menu ?',[],expect.objectContaining({context:TABLET_GUIDE_PROMPT,image:{mime:'image/jpeg',data:jpeg}}));
  });
  it('pas d’appel sans Gemini',async()=>{
    delete process.env.GEMINI_API_KEY;
    const s=setup(); expect((await s.post(valid)).status).toBe(503); expect(s.guide).not.toHaveBeenCalled();
  });
  it('rejette longueur, signature incomplète et mauvaise valeur',()=>{
    expect(validateTabletGuide({...valid,image:'A'.repeat(400_004)})).toBeNull();
    expect(validateTabletGuide({...valid,image:Buffer.from([255,216,255,224]).toString('base64')})).toBeNull();
    expect(validateTabletGuide(null)).toBeNull();
    expect(validateTabletGuide(valid)).toEqual(valid);
  });
});
