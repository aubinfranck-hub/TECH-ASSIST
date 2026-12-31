import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { signAuthToken } from '../middleware/auth.js';
import { createAction1Router } from '../routes/action1Inventory.js';
import { createAction1Inventory, loadAction1Config } from '../services/action1Inventory.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const entries = [{id:'alpha',label:'Alpha test',orgId:A,host:'app.eu.action1.com',clientId:'alpha-id',clientSecret:'alpha-secret'},
  {id:'beta',label:'Beta test',orgId:B,host:'app.eu.action1.com',clientId:'beta-id',clientSecret:'beta-secret'}];
const fixture = (org: string, name: string, overrides: object = {}) => ({
  id: name, name, organization_id: org, platform: 'Windows', status: 'Connected', last_seen: '2026-12-30_12-00-00',
  missing_updates: {critical:2,other:3}, user:'private@example.invalid', MAC:'not-for-ui', ...overrides,
});
function setup(opts: { wrongOrg?: boolean; rateLimited?: boolean; unknownCounts?: boolean; pagination?: boolean; empty?: boolean; malformed?: boolean } = {}) {
  const http = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/oauth2/token')) {
      const body = init?.body as URLSearchParams;
      return Response.json({ access_token: body.get('client_id') + '-token', expires_in:3600 });
    }
    if (opts.rateLimited) return new Response('', {status:429});
    if (opts.malformed) return Response.json({wrong:'shape'});
    const alpha = url.pathname.endsWith(A);
    expect(init?.headers).toMatchObject({Authorization: `Bearer ${alpha?'alpha':'beta'}-id-token`});
    expect(init?.method).toBe('GET');
    expect(url.searchParams.get('fields')).toBe('missing_updates');
    const first = url.searchParams.get('from') === '0';
    const org = opts.wrongOrg ? B : alpha ? A : B;
    return Response.json({items: opts.empty ? [] : [
      fixture(org, (alpha?'ALPHA':'BETA') + (first?' PC':' PC2'), opts.unknownCounts ? {missing_updates:undefined} : {}),
      ...(first ? [fixture(org, 'Mac', {platform:'Mac'})] : []),
    ], next_page: opts.pagination && first ? 'https://evil.invalid/organizations/wrong?from=2' : ''});
  });
  const service = createAction1Inventory(() => loadAction1Config(JSON.stringify(entries)), http);
  const app = express().use('/api/admin/action1', createAction1Router(service));
  const admin = signAuthToken({role:'admin',sub:'test-admin',username:'test-admin'});
  const tech = signAuthToken({role:'technician',sub:'test-tech',username:'test-tech'});
  const partner = signAuthToken({role:'partner',sub:'test-partner',username:'test-partner'});
  const list = '/api/admin/action1/organizations';
  const get = (org: string) => request(app).get(`${list}/${org}/pcs`).set('Authorization', `Bearer ${admin}`);
  return {app, http, admin, tech, partner, list, get};
}

describe('Parc Action1 pilote - HTTP et fournisseur simulé', () => {
  it('le vrai point d’entrée API est monté et protégé, sans config ni fournisseur', async () => {
    const saved = process.env.ACTION1_INVENTORY_ORGS;
    try {
      delete process.env.ACTION1_INVENTORY_ORGS;
      const app = createApp();
      const url = '/api/admin/action1/organizations';
      const token = signAuthToken({role:'admin',sub:'test-admin',username:'test-admin'});
      expect((await request(app).get(url)).status).toBe(401);
      const r=await request(app).get(url).set('Authorization',`Bearer ${token}`);
      expect(r.status).toBe(200); expect(r.body).toEqual({organizations:[]});
    } finally {
      if (saved===undefined) delete process.env.ACTION1_INVENTORY_ORGS; else process.env.ACTION1_INVENTORY_ORGS=saved;
    }
  });
  it('refuse anonyme, technicien et partenaire sans joindre le fournisseur', async () => {
    const s = setup();
    expect((await request(s.app).get(s.list)).status).toBe(401);
    expect((await request(s.app).get(s.list).set('Authorization',`Bearer ${s.tech}`)).status).toBe(403);
    expect((await request(s.app).get(s.list+'/alpha/pcs').set('Authorization',`Bearer ${s.partner}`)).status).toBe(403);
    expect(s.http).not.toHaveBeenCalled();
  });
  it('ne publie aucun secret ni ID Action1 dans la liste', async () => {
    const s = setup();
    const r = await request(s.app).get(s.list).set('Authorization', `Bearer ${s.admin}`);
    expect(r.body).toEqual({organizations:[{id:'alpha',label:'Alpha test'},{id:'beta',label:'Beta test'}]});
    expect(r.headers['cache-control']).toBe('no-store');
    expect(s.http).not.toHaveBeenCalled();
  });
  it('isole deux organisations et leurs jetons, filtre Windows, minimise les champs', async () => {
    const s=setup();
    const a=await s.get('alpha'), b=await s.get('beta');
    expect(a.status).toBe(200); expect(b.status).toBe(200);
    expect(a.body.pcs).toEqual([{id:'ALPHA PC',name:'ALPHA PC',status:'Connected',lastSeen:'2026-12-30_12-00-00',critical:2,other:3}]);
    expect(b.body.pcs[0].name).toBe('BETA PC');
    expect(JSON.stringify(a.body)).not.toContain('BETA');
    expect(JSON.stringify(b.body)).not.toContain('ALPHA');
    expect(s.http).toHaveBeenCalledTimes(4);
  });
  it('refuse un parc non déclaré sans appeler le fournisseur', async () => {
    const s=setup(); expect((await s.get('all')).status).toBe(404); expect(s.http).not.toHaveBeenCalled();
  });
  it('rejette une réponse contenant une autre organisation sans exposer la donnée', async () => {
    const s=setup({wrongOrg:true}); const r=await s.get('alpha');
    expect(r.status).toBe(502); expect(r.body.pcs).toBeUndefined(); expect(JSON.stringify(r.body)).not.toContain('ALPHA');
  });
  it('affiche les compteurs inconnus comme null et non zéro', async () => {
    const s=setup({unknownCounts:true}); const r=await s.get('alpha');
    expect(r.status).toBe(200); expect(r.body.pcs[0]).toMatchObject({critical:null,other:null});
  });
  it('reconstruit une pagination liée à son organisation, ignore URL externe', async () => {
    const s=setup({pagination:true}); const r=await s.get('alpha');
    expect(r.status).toBe(200); expect(r.body.pcs).toHaveLength(2);
    expect(s.http).toHaveBeenCalledTimes(3);
    expect(s.http.mock.calls.every(call => String(call[0]).startsWith('https://app.eu.action1.com/'))).toBe(true);
  });
  it('ne crée qu’une consultation concurrente et conserve le cache par organisation', async () => {
    const s=setup(); const [a,b]=await Promise.all([s.get('alpha'),s.get('alpha')]);
    expect(a.status).toBe(200); expect(b.status).toBe(200);
    expect(s.http).toHaveBeenCalledTimes(2);
    await s.get('alpha'); expect(s.http).toHaveBeenCalledTimes(2);
    await s.get('beta'); expect(s.http).toHaveBeenCalledTimes(4);
  });
  it('ne relance pas immédiatement un fournisseur limité', async () => {
    const s=setup({rateLimited:true});
    expect((await s.get('alpha')).status).toBe(503); expect((await s.get('alpha')).status).toBe(503);
    expect(s.http).toHaveBeenCalledTimes(2);
  });
  it('distingue parc vide et réponse invalide', async () => {
    const empty=await setup({empty:true}).get('alpha'); expect(empty.status).toBe(200); expect(empty.body.pcs).toEqual([]);
    const invalid=await setup({malformed:true}).get('alpha'); expect(invalid.status).toBe(502);
  });
  it('n’accepte pas un hôte arbitraire ni une configuration dupliquée', () => {
    expect(() => loadAction1Config(JSON.stringify([{...entries[0],host:'evil.invalid'}]))).toThrow();
    expect(() => loadAction1Config(JSON.stringify([entries[0],entries[0]]))).toThrow();
    expect(loadAction1Config('[]')).toEqual([]);
  });
});
