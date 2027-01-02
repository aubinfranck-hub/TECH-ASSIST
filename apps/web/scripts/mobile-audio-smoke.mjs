import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const {chromium}=await import(pathToFileURL(process.env.TA_PLAYWRIGHT_MODULE).href);
const server=spawn('npm',['run','preview','--workspace','apps/web','--','--host','127.0.0.1','--port','4173','--strictPort'],{stdio:'inherit',detached:process.platform!=='win32'});
let browser;
try{
  const base='http://127.0.0.1:4173';
  for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}if(i===59)throw Error('Preview indisponible');await new Promise(r=>setTimeout(r,500));}
  browser=await chromium.launch({headless:true});
  const unmocked=await browser.newPage();
  await unmocked.goto('about:blank');
  console.log('BROWSER_SUPPORT_NO_MIC',await unmocked.evaluate(()=>({recognition:!!(window.SpeechRecognition||window.webkitSpeechRecognition),synthesis:!!window.speechSynthesis,localFrench:(window.speechSynthesis?.getVoices()??[]).some(v=>v.localService&&/^fr/i.test(v.lang))})));
  await unmocked.close();
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await page.addInitScript(()=>{
    const state={starts:0,stops:0,aborts:0,spoken:[],cancels:0,voices:[{lang:'fr-FR',name:'FR locale fictive',localService:true,default:true},{lang:'fr-FR',name:'FR distante fictive',localService:false,default:true}],rec:null};
    window.__voice=state;
    Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>state.voices,speak:u=>state.spoken.push(u),cancel:()=>state.cancels++}});
    Object.defineProperty(window,'SpeechSynthesisUtterance',{configurable:true,value:class{constructor(text){this.text=text;}}});
    const MockRecognition=class{
      start(){state.starts++;state.rec=this;}
      stop(){state.stops++;this.onend?.();}
      abort(){state.aborts++;}
    };
    Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:MockRecognition});
    Object.defineProperty(window,'webkitSpeechRecognition',{configurable:true,value:MockRecognition});
  });
  const posts=[],bad=[];
  const session={id:'11111111-1111-4111-8111-111111111111',session_code:'123456789',status:'active',mode:'ia',requested_mode:'ia',duration_minutes:60,code_expires_at:'2027-12-31T10:00:00Z'};
  const sessionPath='/api/sessions/'+session.id;
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin===base)return route.continue();
    if(u.hostname==='127.0.0.1'&&u.port==='4000'){
      const method=route.request().method(),headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type'};
      if(method==='OPTIONS')return route.fulfill({status:204,headers});
      const json=(body,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(body)});
      if(method==='GET'&&u.pathname==='/api/sessions/123456789')return json({session});
      if(method==='GET'&&u.pathname===sessionPath+'/messages')return json({messages:[{id:1,sender:'assistant',body:'Dans Excel, ouvrez Données puis Filtrer.',at:'2027-01-02T00:00:00Z'}]});
      if(method==='POST'&&u.pathname===sessionPath+'/chat'){posts.push(route.request().postDataJSON());return json({answer:'Réponse simulée'});}
      bad.push(method+' '+u.pathname);return json({error:'Unexpected'},500);
    }
    return route.abort();
  });
  await page.goto(base+'/session?code=123456789',{waitUntil:'networkidle'});
  const listen=page.getByRole('button',{name:'Écouter cette réponse'});
  await listen.waitFor();
  assert.equal(await page.getByRole('img',{name:'Illustration symbolique : ordinateur et assistance TechAssist'}).isVisible(),true);
  assert.equal(await page.evaluate(()=>window.__voice.spoken.length),0,'No autoplay');
  await listen.click();
  assert.equal(await page.evaluate(()=>window.__voice.spoken[0].voice.localService),true);
  await page.getByRole('button',{name:'Arrêter la lecture'}).click();
  assert.equal(await page.evaluate(()=>window.__voice.cancels),1);
  await page.evaluate(()=>window.__voice.voices=[{lang:'fr-FR',localService:false,default:true}]);
  await listen.click();await page.getByText('Aucune voix française locale disponible.',{exact:false}).waitFor();
  assert.equal(await page.evaluate(()=>window.__voice.spoken.length),1,'No remote synthesis');
  const microphone=page.getByRole('button',{name:'Microphone • dicter'});
  const input=page.getByLabel('Votre message');
  await input.fill('Excel :');
  await microphone.click();
  assert.equal(await page.evaluate(()=>window.__voice.starts),0,'No recording until consent');
  await page.getByText('Le navigateur peut transmettre votre voix',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Annuler',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.__voice.starts),0);
  await microphone.click();await page.getByRole('button',{name:'Autoriser et dicter'}).click();
  assert.equal(await page.evaluate(()=>window.__voice.starts),1);
  assert.equal(await page.getByRole('button',{name:'Envoyer',exact:true}).isEnabled(),false);
  await page.evaluate(()=>{const rec=window.__voice.rec;rec.onresult({results:[{isFinal:true,0:{transcript:'comment filtrer'}}]});rec.onend();});
  assert.equal(await input.inputValue(),'Excel : comment filtrer');
  assert.equal(posts.length,0,'Dictation must not send');
  await input.fill('Excel : comment filtrer mon tableau ?');
  await mkdir('site-captures',{recursive:true});
  await page.getByRole('button',{name:'Envoyer',exact:true}).scrollIntoViewIfNeeded();
  await page.screenshot({path:'site-captures/techassist-audio-mobile.png',fullPage:true,animations:'disabled'});
  await microphone.scrollIntoViewIfNeeded();
  await page.screenshot({path:'site-captures/techassist-audio-viewport.png',animations:'disabled'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.getByRole('button',{name:'Envoyer',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('input[aria-label="Votre message"]').value==='');
  assert.equal(posts.length,1);
  assert.equal(posts[0].message,'Excel : comment filtrer mon tableau ?');
  assert.equal('image' in posts[0],false);
  await microphone.click();await page.getByRole('button',{name:'Autoriser et dicter'}).click();
  await page.evaluate(()=>window.__voice.rec.onerror({error:'not-allowed'}));
  await page.getByText('Microphone refusé.',{exact:false}).waitFor();
  await microphone.click();await page.getByRole('button',{name:'Autoriser et dicter'}).click();
  await page.getByRole('button',{name:'■ Arrêter la dictée'}).click();
  assert.equal(await page.evaluate(()=>window.__voice.stops),1);
  await input.fill('Brouillon à conserver');
  await microphone.click();await page.getByRole('button',{name:'Autoriser et dicter'}).click();
  const started=await page.evaluate(()=>window.__voice.starts);
  const aborted=await page.evaluate(()=>window.__voice.aborts);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
  await page.getByText('Dictée interrompue : page masquée.',{exact:false}).waitFor();
  assert.equal(await page.evaluate(()=>window.__voice.aborts),aborted+1);
  assert.equal(await input.inputValue(),'Brouillon à conserver');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
  assert.equal(await page.evaluate(()=>window.__voice.starts),started,'No automatic restart after visibility change');
  await microphone.waitFor();
  await microphone.click();await page.getByRole('button',{name:'Autoriser et dicter'}).click();
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  assert.equal(await page.evaluate(()=>window.__voice.aborts),aborted+2);
  assert.equal(await input.inputValue(),'Brouillon à conserver');
  await page.evaluate(()=>window.__voice.voices=[{lang:'fr-FR',localService:true,default:true}]);
  await listen.click();await page.getByRole('button',{name:'Arrêter la lecture'}).waitFor();
  const cancelled=await page.evaluate(()=>window.__voice.cancels);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
  assert.equal(await page.evaluate(()=>window.__voice.cancels),cancelled+1);
  console.log('MOBILE_AUDIO_HIDDEN_OK: immediate abort, no automatic restart, draft retained, local reading stopped');
  assert.deepEqual(bad,[]);assert.equal(posts.length,1);
  console.log('MOBILE_AUDIO_MOCK_OK: local voice, stop, consent, no auto send, error, explicit send only');
}finally{await browser?.close();try{if(process.platform!=='win32'&&server.pid)process.kill(-server.pid,'SIGTERM');else server.kill();}catch{}}
