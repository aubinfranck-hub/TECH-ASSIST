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
 it('requires exact reviewed metadata and accepts only proposed opaque target, without image or extra fields',async()=>{
  const id='a'.repeat(32), body={requestId:randomUUID(),application:'excel',question:'Comment filtrer ?',controls:[{id,role:'button',label:'Filtrer'}],reviewed:true,consent:true,provider:'deepseek'};
  const mock=vi.fn(async(_url:unknown,_init?:RequestInit)=>Response.json({kind:'target',targetId:id,text:'Commande visible.',confidence:'high'}));
  bridge=await startVisualBridge({token:()=> 'test-install',fetchImpl:mock as typeof fetch});
  const post=(b:unknown,secret=bridge!.secret)=>fetch(bridge!.contextUrl,{method:'POST',headers:{'Content-Type':'application/json','x-visual-local':secret},body:JSON.stringify(b)});
  expect((await post(body,'bad')).status).toBe(403);
  expect((await post({...body,reviewed:false})).status).toBe(400);
  expect((await post({...body,image:'aaa'})).status).toBe(400);
  expect((await post({...body,controls:[{...body.controls[0],value:'private'}]})).status).toBe(400);
  expect(mock).not.toHaveBeenCalled();
  let r=await post(body);expect(r.status).toBe(200);expect((await r.json()).targetId).toBe(id);
  expect(mock.mock.calls[0]![0]).toMatch(/\/api\/app\/visual\/context$/);
  expect(JSON.parse(String(mock.mock.calls[0]![1]?.body))).toEqual(body);
  mock.mockResolvedValueOnce(Response.json({kind:'target',targetId:'b'.repeat(32),text:'Commande visible.',confidence:'high'}));
  r=await post(body);expect(r.status).toBe(422);
 });

 it('checks pilot availability without sending context or triggering inference',async()=>{
  const mock=vi.fn(async(_url:unknown,_init?:RequestInit)=>Response.json({available:false,code:'visual_context_pilot_unavailable'}));
  bridge=await startVisualBridge({token:()=> 'test-install',fetchImpl:mock as typeof fetch});
  const post=(body:unknown)=>fetch(bridge!.contextStatusUrl,{method:'POST',headers:{'Content-Type':'application/json','x-visual-local':bridge!.secret},body:JSON.stringify(body)});
  expect((await post({question:'private'})).status).toBe(400);expect(mock).not.toHaveBeenCalled();
  const r=await post({});expect(r.status).toBe(200);expect((await r.json()).available).toBe(false);
  expect(mock.mock.calls[0]![0]).toMatch(/\/api\/app\/visual\/context\/status$/);
  expect(mock.mock.calls[0]![1]?.method).toBe('GET');expect(mock.mock.calls[0]![1]?.body).toBeUndefined();
 });

 it('Excel plan bridge allows only reviewed column metadata and proposed literal criterion',async()=>{
  const id='a'.repeat(32),body={requestId:randomUUID(),application:'excel',question:'Filtrer la colonne A sur « Sérum »',rangeKind:'selection',columns:[{id,letter:'A',selected:true}],reviewed:true,consent:true,provider:'deepseek'};
  const mock=vi.fn(async(_url:unknown,_init?:RequestInit)=>Response.json({kind:'filter',columnId:id,criterion:'Sérum',text:'Critère explicite.',confidence:'high'}));
  bridge=await startVisualBridge({token:()=> 'test-install',fetchImpl:mock as typeof fetch});
  const post=(data:unknown)=>fetch(bridge!.excelFilterUrl,{method:'POST',headers:{'Content-Type':'application/json','x-visual-local':bridge!.secret},body:JSON.stringify(data)});
  expect((await post({...body,header:'private'})).status).toBe(400);
  expect((await post({...body,reviewed:false})).status).toBe(400);expect(mock).not.toHaveBeenCalled();
  expect((await post(body)).status).toBe(200);
  expect(mock.mock.calls[0]![0]).toMatch(/\/api\/app\/visual\/excel-filter$/);
  expect(JSON.parse(String(mock.mock.calls[0]![1]?.body))).toEqual(body);
  mock.mockResolvedValueOnce(Response.json({kind:'filter',columnId:id,criterion:'Autre',text:'Critère.',confidence:'high'}));
  expect((await post(body)).status).toBe(422);
 });

});
