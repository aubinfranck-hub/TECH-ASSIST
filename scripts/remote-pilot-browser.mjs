import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import {once} from 'node:events';
process.env.NODE_ENV='test';
process.env.JWT_SECRET='test-only-no-production-token';
process.env.TABLET_QWEN_API_KEY='qwen-mock-key-not-real';
const {createTabletGuideRouter}=await import('../apps/api/dist/routes/tabletGuide.js');
const {askQwenTabletGuide}=await import('../apps/api/dist/services/tabletQwen.js');
const {signAuthToken}=await import('../apps/api/dist/middleware/auth.js');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
let calls=0;
const fakeProvider=async(url,init)=>{
  assert.equal(url,'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions');
  const body=JSON.parse(init.body);assert.equal(body.model,'qwen3.5-flash');assert.equal(body.tools,undefined);
  assert.ok(body.messages[1].content[1].image_url.url.startsWith('data:image/jpeg;base64,'));
  calls++;
  return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'Observation : le menu Paramètres est visible. Proposition : ouvrir Affichage pour consulter les réglages.'}}]}),{status:200});
};
const app=express();app.use(express.json({limit:'500kb'}));
app.use('/api/admin/tablet-guide',createTabletGuideRouter((input,prompt,env,_fetch,signal)=>askQwenTabletGuide(input,prompt,env,fakeProvider,signal)));
for(const [url,data] of Object.entries({'/api/pricing':{plans:[]},'/api/admin/technician-applications':{applications:[]},'/api/admin/pme-requests':{requests:[]},'/api/admin/companies':{companies:[]},'/api/admin/audit-logs':{logs:[]},'/api/admin/overview':{onDuty:0,active:0,waiting:0,today:0,paidToday:0,pendingPayments:0,alerts:[],recent:[]}}))app.get(url,(_req,res)=>res.json(data));
const dist=path.resolve('apps/web/dist');app.use(express.static(dist));app.get('*',(_req,res)=>res.sendFile(path.join(dist,'index.html')));
const server=app.listen(4000,'127.0.0.1');await once(server,'listening');
const origin='http://127.0.0.1:4000';
const args=['--no-sandbox','--disable-dev-shm-usage'];
let launch={headless:true,args};
if(process.env.PACKAGED_CHROMIUM_MODULE){const remote=(await import(process.env.PACKAGED_CHROMIUM_MODULE)).default;launch={headless:true,args:[...remote.args,...args],executablePath:await remote.executablePath()};}
const browser=await chromium.launch(launch);
const output=process.env.BROWSER_ARTIFACT_DIR||'browser-artifacts';await fs.mkdir(output,{recursive:true});
const adminToken=signAuthToken({role:'admin',sub:'pilot-admin-fixture',username:'fixture'});
async function waitVisible(locator){await locator.waitFor({state:'visible',timeout:15000});}
try {
 const context=await browser.newContext({viewport:{width:1365,height:1500}});
 await context.addInitScript(token=>{
  localStorage.setItem('tech_assist_token',token);
  // Mock display selection solely for this browser test; no actual desktop captured.
  if(navigator.mediaDevices)navigator.mediaDevices.getDisplayMedia=async()=>{
   const canvas=document.createElement('canvas');canvas.width=720;canvas.height=405;const ctx=canvas.getContext('2d');
   function draw(){ctx.fillStyle='#dde8f6';ctx.fillRect(0,0,720,405);ctx.fillStyle='#203b63';ctx.font='30px sans-serif';ctx.fillText('Windows - Paramètres (simulation)',35,65);ctx.font='22px sans-serif';ctx.fillText('Affichage    Réseau    Système',35,155);}
   draw();const stream=canvas.captureStream(12),track=stream.getVideoTracks()[0];
   const real=track.getSettings.bind(track);track.getSettings=()=>({...real(),displaySurface:'window'});
   window.__fixtureStream=stream;const t=setInterval(()=>{if(track.readyState==='ended')clearInterval(t);else draw();},100);
   return stream;
  };
 },adminToken);
 const admin=await context.newPage();await admin.goto(origin+'/admin');
 await admin.getByRole('button',{name:/Assistance PC \/ tablette/}).first().click();
 await waitVisible(admin.getByRole('heading',{name:'Assistance PC & tablette'}));
 async function pair(platform,ownerViewport,peer){
  await admin.getByLabel('Appareil à assister').selectOption(platform);
  await admin.getByRole('button',{name:'Créer une invitation'}).click();
  const field=admin.getByLabel('Lien privé d’autorisation');await waitVisible(field);
  const link=await field.inputValue();assert.ok(link.includes('#id='));
  const ownerContext=await browser.newContext({viewport:ownerViewport,isMobile:platform==='android',hasTouch:platform==='android'});
  const owner=await ownerContext.newPage();await owner.goto(link);
  await waitVisible(owner.getByRole('heading',{name:'Votre accord est nécessaire'}));
  await owner.getByLabel('Votre identifiant RustDesk').fill(peer);
  await owner.getByLabel('Permission de session').selectOption('manual-control');
  await owner.getByRole('checkbox',{name:/J'autorise cette session ponctuelle/}).check();
  await owner.getByRole('checkbox',{name:/Facultatif/}).check();
  await owner.getByRole('button',{name:'Autoriser cette session'}).click();
  await waitVisible(owner.getByText('Consentement reçu · contrôle manuel'));
  await waitVisible(admin.getByText(/^Appareil autorisé ·/));
  await admin.getByRole('checkbox',{name:/Le propriétaire a aussi accepté/}).check();
  await admin.getByRole('button',{name:'Mode IA guidée'}).click();
  return {owner,ownerContext};
 }
 const win=await pair('windows',{width:1100,height:760},'TESTWINDOWS');
 await admin.getByRole('button',{name:'Afficher la fenêtre RustDesk'}).click();
 await admin.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
 await admin.getByRole('button',{name:'Capturer cet écran'}).click();
 await admin.getByRole('checkbox',{name:/Je confirme cette capture/}).check();
 await admin.getByRole('button',{name:/Analyser cette capture/}).click();
 await waitVisible(admin.getByText('Observation : le menu Paramètres est visible.',{exact:false}));
 await admin.getByRole('button',{name:'Valider pour exécution manuelle'}).click();
 await waitVisible(admin.getByText('Validée pour lecture',{exact:false}));
 await admin.evaluate(()=>window.scrollTo(0,0));await admin.screenshot({path:output+'/01-windows-admin-simulation.png'});
 await win.owner.getByRole('button',{name:'Retirer mon autorisation'}).click();
 await waitVisible(admin.getByText('Autorisation retirée',{exact:true}));
 assert.equal(await admin.evaluate(()=>window.__fixtureStream.getTracks().every(t=>t.readyState==='ended')),true);
 await win.ownerContext.close();
 const and=await pair('android',{width:390,height:844},'TESTANDROID');
 await and.owner.screenshot({path:output+'/02-android-consentement-simulation.png',fullPage:true});
 const dummy=await and.ownerContext.newPage();await dummy.setContent('<body style="font:24px sans-serif;background:#f6f8fc;padding:24px"><h2>Android – Paramètres</h2><p>Affichage</p><p>Réseau</p><p>Son</p><small>Écran de test fictif, aucun appareil réel.</small></body>');
 const png=await dummy.screenshot();await dummy.close();
 await admin.locator('input[type=file]').setInputFiles({name:'android-demo.png',mimeType:'image/png',buffer:png});
 await admin.getByRole('checkbox',{name:/Je confirme cette capture/}).check();
 await admin.getByRole('button',{name:/Analyser cette capture/}).click();
 await waitVisible(admin.getByText('Observation : le menu Paramètres est visible.',{exact:false}));
 await admin.getByRole('button',{name:'Rejeter',exact:true}).click();
 await waitVisible(admin.getByText('Suggestion rejetée.',{exact:false}));
 await admin.evaluate(()=>window.scrollTo(0,0));await admin.screenshot({path:output+'/03-android-admin-simulation.png'});
 await and.owner.getByRole('button',{name:'Retirer mon autorisation'}).click();
 await waitVisible(admin.getByText('Autorisation retirée',{exact:true}));
 assert.equal(calls,2,'two analyses only, both mocked');
 await and.ownerContext.close();await context.close();
 console.log('OK navigateur Chromium : PC Windows (fenêtre simulée), Android (mobile simulé, capture importée), vrai appairage HTTP, consentement/révocation, 2 analyses Qwen simulées, validation/rejet et arrêt du flux.');
} finally{await browser.close();await new Promise(r=>server.close(r));}
