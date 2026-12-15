import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChatUi } from '../apps/agent/dist/chatServer.js';
import { HttpAssistant } from '../apps/agent/dist/assistant.js';
import { wav } from '../apps/agent/dist/localMedia.js';
import { askOfficeAssistant } from '../apps/api/dist/assistant/officeAssistant.js';
import { chatChain, providerChain } from '../apps/api/dist/learning/providers.js';

process.env.TECHASSIST_LOCAL = '1';
const env = { TECHASSIST_LOCAL:'1', DEEPSEEK_API_KEY:'fake', GEMINI_API_KEY:'fake', ANTHROPIC_API_KEY:'fake' };
const history = Array.from({length:8}, (_,i) => ({role:i%2?'assistant':'user',text:'a'.repeat(900)}));
const image = {mime:'image/jpeg', data:'/9j/AAAA'};

test('WAV mono 16 kHz et limites', () => {
  const audio = wav(Buffer.alloc(640000).toString('base64'));
  assert.equal(audio.readUInt32LE(24),16000);
  assert.equal(audio.readUInt32LE(40),640000);
  assert.equal(audio.length,640044);
  for (const invalid of ['', '!!!', Buffer.alloc(3201).toString('base64'),Buffer.alloc(640002).toString('base64')])
    assert.throws(() => wav(invalid));
});

test('Aucun repli distant sur image ou échec DeepSeek', async () => {
  assert.deepEqual(providerChain(env),['deepseek']);
  assert.deepEqual(chatChain({...env, DEEPSEEK_API_KEY:''}),[]);
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push([url,JSON.parse(init.body)]); return new Response('',{status:503}); };
  await assert.rejects(askOfficeAssistant('test',[],{env,fetchImpl,image}));
  assert.equal(calls.length,0);
  await assert.rejects(askOfficeAssistant('test',history,{env,fetchImpl}));
  assert.equal(calls.length,1);
  assert.match(calls[0][0],/^https:\/\/api\.deepseek\.com\//);
  const payload = calls[0][1];
  assert.equal(payload.model,'deepseek-flash');
  assert.equal(payload.thinking.type,'disabled');
  assert.equal(payload.max_tokens,650);
  assert.ok(payload.messages.length <= 6);
});

test('Le client refuse toute image et réduit son historique',async () => {
  const sent = [];
  const client = new HttpAssistant('https://example.invalid','fake','session',async (_,init) => {
    sent.push(JSON.parse(init.body));
    return Response.json({answer:'ok'});
  });
  await client.answer('test',history,{image});
  await client.answer('test',history);
  assert.equal(sent.length,1);
  assert.equal(sent[0].history.length,4);
  assert.ok(sent[0].history.every(t => t.text.length === 500));
});

test('Serveur local protégé, sans bascule TTS distante',async () => {
  delete process.env.TA_PIPER;
  delete process.env.TA_PIPER_MODEL;
  const ui = await ChatUi.start();
  let remote = false;
  ui.speaker = async () => {remote=true; return null;};
  const post = (path, body) => fetch(ui.url.replace('/?',path+'?'),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  try {
    assert.equal((await fetch(new URL('/extract',ui.url))).status,403);
    assert.equal((await post('/attach',image)).status,403);
    assert.equal((await post('/extract',{})).status,400);
    assert.equal((await post('/dictate',{pcm:'invalid'})).status,503);
    assert.equal((await post('/speak',{text:'bonjour'})).status,503);
    assert.equal(remote,false);
    const page = await (await fetch(ui.url)).text();
    assert.match(page,/var localOnly = true/);
    new Function(page.match(/<script[^>]*>([\s\S]+?)<\/script>/)[1]);
  } finally { await ui.close(); }
});
