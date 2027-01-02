import { afterEach,describe,expect,it,vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startVisualBridge } from '../visualBridge.js';
const b={requestId:randomUUID(),question:'Mon écran',image:'aaaa',mimeType:'image/jpeg',consent:true,reviewed:true,providers:['gemini']};
let bridge:Awaited<ReturnType<typeof startVisualBridge>>|undefined;
afterEach(async()=>{await bridge?.close();bridge=undefined;});
describe('local visual bridge HTTP, no paid provider',()=>{
 it('requires local capability and consent, then sends one frame to fixed TechAssist HTTPS',async()=>{
  const mock=vi.fn(async(_url:unknown,_init?:RequestInit)=>Response.json({provider:'gemini',model:'mock',confidence:'low',observations:['Image carrée uniformément rouge, élément visible.'],steps:['Lire'],fallback:false}));
  bridge=await startVisualBridge({token:()=> 'test-install',fetchImpl:mock as typeof fetch});
  const post=(body:unknown,secret:string,origin=false)=>fetch(bridge!.url,{method:'POST',headers:{'Content-Type':'application/json','x-visual-local':secret,...(origin?{Origin:'https://other.example'}:{})},body:JSON.stringify(body)});
  expect((await post(b,'fake')).status).toBe(403);
  expect((await post(b,bridge.secret,true)).status).toBe(403);
  expect((await post({...b,consent:false},bridge.secret)).status).toBe(400);
  expect((await post({...b,reviewed:false},bridge.secret)).status).toBe(400);
  expect(mock).not.toHaveBeenCalled();
  const r=await post({...b,command:'ignored'},bridge.secret);expect(r.status).toBe(200);
  expect(r.headers.get('content-type')).toMatch(/charset=UTF-8/i);
  expect((await r.json()).observations).toEqual(['Image carrée uniformément rouge, élément visible.']);
  expect(mock).toHaveBeenCalledTimes(1);
  expect(mock.mock.calls[0]![0]).toMatch(/^https:\/\/techassist-api\./);
  expect(JSON.parse(String(mock.mock.calls[0]![1]?.body))).toEqual(b);
 });
 it('without app account no network or image transmission',async()=>{
  const mock=vi.fn();
  bridge=await startVisualBridge({token:()=>undefined,fetchImpl:mock as typeof fetch});
  const r=await fetch(bridge.url,{method:'POST',headers:{'Content-Type':'application/json','x-visual-local':bridge.secret},body:JSON.stringify(b)});
  expect(r.status).toBe(401);expect(mock).not.toHaveBeenCalled();
 });
});

describe('synthetic recipe proof only',()=>{
 it('requires pinned nonmock health, sends fixed red image once to single provider',async()=>{
  const mock=vi.fn(async(url:unknown,_init?:RequestInit)=>String(url).endsWith('/health')
    ?Response.json({ready:true,recette:true,mock:false})
    :Response.json({provider:'deepseek',model:'mock',confidence:'high',observations:['Rouge'],steps:[],fallback:false}));
  bridge=await startVisualBridge({recette:true,syntheticProvider:'deepseek',token:()=> 'test-recipe',fetchImpl:mock as typeof fetch});
  const send=(image:string,providers=['deepseek'])=>fetch(bridge!.url,{method:'POST',headers:{'Content-Type':'application/json','x-visual-local':bridge!.secret},body:JSON.stringify({...b,image,providers,question:'never sent user text'})});
  expect((await send('real-screen')).status).toBe(409);expect(mock).not.toHaveBeenCalled();
  expect((await send('SYNTHETIC_RED_NO_CAPTURE',['deepseek','gemini'])).status).toBe(409);
  expect((await send('SYNTHETIC_RED_NO_CAPTURE')).status).toBe(200);
  expect(mock.mock.calls.map(c=>c[0])).toEqual(['http://127.0.0.1:18796/health','http://127.0.0.1:18796/api/app/visual/analyze']);
  const sent=JSON.parse(String(mock.mock.calls[1]![1]?.body));
  expect(sent.image).toMatch(/^\/9j\//);expect(sent.question).not.toContain('never sent');expect(sent.providers).toEqual(['deepseek']);
  expect((await send('SYNTHETIC_RED_NO_CAPTURE')).status).toBe(409);expect(mock).toHaveBeenCalledTimes(2);
 });
 it('rejects mock health before any POST and never retries',async()=>{
  const mock=vi.fn(async()=>Response.json({ready:true,recette:true,mock:true}));
  bridge=await startVisualBridge({recette:true,syntheticProvider:'deepseek',token:()=> 'test-recipe',fetchImpl:mock as typeof fetch});
  const send=()=>fetch(bridge!.url,{method:'POST',headers:{'Content-Type':'application/json','x-visual-local':bridge!.secret},body:JSON.stringify({...b,image:'SYNTHETIC_RED_NO_CAPTURE',providers:['deepseek']})});
  expect((await send()).status).toBe(409);expect((await send()).status).toBe(409);expect(mock).toHaveBeenCalledTimes(1);
 });
});
