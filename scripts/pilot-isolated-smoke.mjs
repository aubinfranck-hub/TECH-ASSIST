import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const base='http://127.0.0.1:'+(process.env.PORT||4000);
let cookie='',token='';
async function req(path,body,auth=true){
 const r=await fetch(base+path,{redirect:'manual',method:body===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),...(auth&&token?{authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'content-type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
 const data=(r.headers.get('content-type')||'').includes('application/json')?await r.json():null;
 return {status:r.status,headers:r.headers,data};
}
try{
 const health=await req('/api/health');assert.equal(health.status,200);assert.equal(health.data.mode,'pilot-only');assert.match(health.headers.get('x-robots-tag')||'',/noindex/);
 assert.equal((await req('/pilote-remote')).status,401);
 const unlock=await fetch(base+'/pilot-access',{method:'POST',redirect:'manual',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({password:process.env.PILOT_ACCESS_PASSWORD||''})});
 assert.equal(unlock.status,303);cookie=(unlock.headers.get('set-cookie')||'').split(';')[0];assert.ok(cookie.startsWith('__Host-techassist-pilot='));
 assert.equal((await req('/pilote-remote')).status,200);
 assert.equal((await req('/api/pilot-mode')).data.mode,'mock');
 assert.equal((await req('/api/orders',{})).status,404);
 assert.equal((await req('/api/remote-config')).status,404);
 assert.equal((await req('/api/payments',{})).status,404);
 assert.equal((await req('/api/admin/tablet-guide/sessions',{platform:'android'},false)).status,401);
 const login=await req('/api/auth/technician/login',{username:'pilot-admin',password:process.env.PILOT_ADMIN_PASSWORD||''});assert.equal(login.status,200);token=login.data.token;assert.ok(token);
 const start=await req('/api/admin/tablet-guide/sessions',{platform:'android'});assert.equal(start.status,201);
 const {id}=start.data.session,invite=start.data.invite;
 const owner=await req('/api/admin/tablet-guide/owner/accept',{id,invite,peer:'TESTISOLATED',ownerConsent:true,scope:'view',qwenConsent:true},false);assert.equal(owner.status,200);
 const capture=await req('/api/admin/tablet-guide/sessions/'+id+'/analyze',{requestId:randomUUID(),image:'/9j/4P/Z',mimeType:'image/jpeg',consent:true,question:'Test fictif'});
 assert.equal(capture.status,200);assert.match(capture.data.reply,/Simulation/);
 assert.equal((await req('/api/admin/tablet-guide/sessions/'+id+'/decision',{proposalId:capture.data.proposalId,decision:'rejected'})).status,200);
 assert.equal((await req('/api/admin/tablet-guide/owner/revoke',{id,invite},false)).data.session.status,'revoked');
 assert.equal((await req('/api/admin/tablet-guide/sessions/'+id+'/analyze',{requestId:randomUUID(),image:'/9j/4P/Z',mimeType:'image/jpeg',consent:true,question:'Test fictif'})).status,403);
 console.log('OK : portail recette, accès privé, login admin de test, appairage/consentement, Qwen simulé, rejet et révocation. Routes production/paiement/RustDesk absentes.');
}catch(e){console.error('Échec recette isolée :',e?.message||'erreur');process.exitCode=1;}
