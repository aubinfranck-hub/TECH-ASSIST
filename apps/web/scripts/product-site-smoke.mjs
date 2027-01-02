import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.env.TA_PLAYWRIGHT_MODULE).href);
const server = spawn('npm', ['run','preview','--workspace','apps/web','--','--host','127.0.0.1','--port','4173','--strictPort'], { stdio: 'inherit', detached: process.platform !== 'win32' });
let browser;
try {
  const base='http://127.0.0.1:4173';
  for(let n=0;n<60;n++){
    try { if((await fetch(base)).ok) break; } catch{}
    if(n===59) throw Error('Preview not ready');
    await new Promise(r=>setTimeout(r,500));
  }
  await mkdir('site-captures',{recursive:true});
  browser=await chromium.launch({headless:true});
  for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
    const context=await browser.newContext({viewport,deviceScaleFactor:1});
    const page=await context.newPage();
    const unexpected=[];
    const apiRequests=[];
    await page.route('**/*',async route=>{
      const u=new URL(route.request().url());
      if(u.origin===base)return route.continue();
      if(u.hostname==='127.0.0.1'&&u.port==='4000'){
        apiRequests.push(route.request().method()+' '+u.pathname);
        if(route.request().method()==='OPTIONS') return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'content-type'}});
        assert.equal(route.request().method(),'GET','No mutation or paid call');
        if(u.pathname==='/api/tts/status') return route.fulfill({status:200,contentType:'application/json',body:'{"available":false}',headers:{'access-control-allow-origin':'*'}});
        if(u.pathname==='/api/sessions/123456789') return route.fulfill({status:404,contentType:'application/json',body:'{"error":"Session fictive introuvable"}',headers:{'access-control-allow-origin':'*'}});
        unexpected.push(u.pathname);
      }
      return route.abort();
    });
    const errors=[];page.on('pageerror', e=>errors.push(e.message));
    await page.goto(base,{waitUntil:'networkidle'});
    await page.getByRole('heading',{name:'Assistance informatique automatisée ou personnalisée.'}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No page overflow');
    if(viewport.width===1440){
      const desktopNav=page.getByRole('navigation',{name:'Navigation principale'});
      for(const link of await desktopNav.getByRole('link').all()){
        assert.equal(await link.evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap','Desktop nav must not wrap');
        const rect=await link.boundingBox();assert.ok(rect&&rect.height<=44,'Desktop menu one line');
      }
      await page.setViewportSize({width:1024,height:900});
      assert.equal(await desktopNav.isVisible(),false,'Tablet uses hamburger before nav wraps');
      assert.equal(await page.getByLabel('Menu',{exact:true}).isVisible(),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Tablet no overflow');
      await page.setViewportSize(viewport);
      await page.evaluate(()=>window.scrollTo(0,0));
    }
    assert.equal(await page.getByRole('link',{name:'Télécharger Windows',exact:true}).getAttribute('href'),'https://github.com/aubinfranck-hub/TECH-ASSIST/releases/download/agent-latest/tech-assist-agent.exe');
    assert.equal(await page.getByRole('link',{name:'Télécharger pour Android',exact:true}).getAttribute('href'),'https://github.com/aubinfranck-hub/TECH-ASSIST/releases/download/android-latest/tech-assist-android.apk');
    const modes=page.locator('[aria-label="Choisir un mode d’assistance"]');
    for(const name of ['Assistance automatisée','Assistance personnalisée']){
      const title=modes.getByRole('heading',{name,exact:true});
      assert.equal(await title.isVisible(),true);
      const box=await title.boundingBox();
      assert.ok(box&&box.y>=0&&box.y+box.height<=viewport.height,'Both mode titles must be visible at the top');
    }
    const auto=modes.getByRole('link',{name:'Découvrir l’assistance automatisée'});
    await auto.click();assert.equal(new URL(page.url()).hash,'#automatisee');
    await page.locator('#automatisee').getByRole('heading',{name:'Assistance automatisée',exact:true}).waitFor();
    assert.equal(await page.locator('#automatisee').getByRole('link',{name:'Télécharger Windows'}).getAttribute('href'),'https://github.com/aubinfranck-hub/TECH-ASSIST/releases/download/agent-latest/tech-assist-agent.exe');
    const perso=modes.getByRole('link',{name:'Découvrir l’assistance personnalisée'});
    await perso.click();assert.equal(new URL(page.url()).hash,'#personnalisee');
    const personal=page.locator('#personnalisee');
    assert.equal(await personal.getByRole('link',{name:'Démarrer une demande dans l’application'}).getAttribute('href'),'#telecharger');
    await personal.getByRole('link',{name:'J’ai déjà un numéro d’aide'}).click();
    await page.getByRole('heading',{name:'Rejoindre ma session'}).waitFor();
    const illustration=page.getByRole('img',{name:'Illustration symbolique : ordinateur et assistance TechAssist'});assert.equal(await illustration.isVisible(),true);
    assert.equal(new URL(page.url()).pathname,'/session');
    await page.goto(base,{waitUntil:'networkidle'});
    const modeLabel=viewport.width===390?'mobile':'desktop';
    const beforeDemo=apiRequests.length;
    const ad=page.locator('#demo-auto'),pd=page.locator('#demo-personal');
    await ad.getByRole('button',{name:'Simuler le diagnostic'}).press('Enter');
    await ad.getByRole('heading',{name:'Diagnostic fictif'}).waitFor();
    await ad.getByRole('button',{name:'Voir la proposition fictive'}).click();
    assert.equal(await ad.getByRole('progressbar').getAttribute('aria-valuenow'),'3');
    await ad.getByRole('button',{name:'Simuler mon refus'}).click();
    await ad.getByRole('heading',{name:'Action refusée dans la démo'}).waitFor();
    await ad.getByRole('button',{name:'Étape précédente'}).click();
    await ad.getByRole('button',{name:'Simuler mon accord'}).click();
    await ad.getByRole('heading',{name:'Relecture simulée'}).waitFor();
    await ad.scrollIntoViewIfNeeded();
    await page.screenshot({path:'site-captures/techassist-demo-auto-'+modeLabel+'.png',animations:'disabled'});
    await ad.getByRole('button',{name:'Simuler un passage au technicien'}).click();
    await ad.getByRole('heading',{name:'Relais humain simulé'}).waitFor();
    await ad.getByRole('link',{name:'Découvrir l’autre démonstration'}).click();
    assert.equal(new URL(page.url()).hash,'#demo-personal');
    await pd.getByRole('button',{name:'Simuler une demande de technicien'}).click();
    await pd.getByRole('heading',{name:'Un technicien fictif répond'}).waitFor();
    await pd.getByRole('button',{name:'Voir la proposition d’assistance'}).click();
    await pd.getByRole('button',{name:'Simuler mon refus'}).click();
    await pd.getByRole('heading',{name:'Partage refusé dans la démo'}).waitFor();
    await pd.getByRole('button',{name:'Étape précédente'}).click();
    await pd.getByRole('button',{name:'Simuler mon accord'}).click();
    await pd.getByRole('heading',{name:'Suivi de session fictif'}).waitFor();
    await pd.scrollIntoViewIfNeeded();
    await page.screenshot({path:'site-captures/techassist-demo-personal-'+modeLabel+'.png',animations:'disabled'});
    await pd.getByRole('button',{name:'Terminer la simulation'}).click();
    await pd.getByRole('heading',{name:'Démonstration terminée'}).waitFor();
    await ad.getByRole('button',{name:'Recommencer'}).click();
    await pd.getByRole('button',{name:'Recommencer'}).click();
    assert.equal(await ad.getByRole('progressbar').getAttribute('aria-valuenow'),'1');
    assert.equal(await pd.getByRole('progressbar').getAttribute('aria-valuenow'),'1');
    assert.equal(apiRequests.length,beforeDemo,'Simulations do not contact assistance API');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Simulations no overflow');
    console.log('MODE_DEMOS_OK',modeLabel,'keyboard, accord/refus, progression, reset, no API');
    await page.locator('#modes').scrollIntoViewIfNeeded();
    await page.screenshot({path:'site-captures/techassist-modes-'+modeLabel+'.png',animations:'disabled'});
    console.log('ASSISTANCE_MODES_OK',modeLabel,'two modes and actual client routes');
    await page.getByRole('button',{name:'Diagnostic',exact:true}).click();
    await page.getByText('Contrôler le microphone',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Guidage écran',exact:true}).click();
    await page.getByText('Choisir un écran',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Applications',exact:true}).click();
    await page.getByText('Filtrer un tableau',{exact:true}).waitFor();
    const label=viewport.width===390?'mobile':'desktop';
    const photos=page.locator('#modes figure img, #services figure img');
    assert.equal(await photos.count(),3);
    for(let i=0;i<3;i++){
      const img=photos.nth(i);
      await img.scrollIntoViewIfNeeded();
      const info=await img.evaluate(async el=>{
        await el.decode();
        return {loaded:el.complete,width:el.naturalWidth,height:el.naturalHeight,src:el.currentSrc,alt:el.alt,loading:el.loading};
      });
      assert.equal(info.loaded,true);assert.equal(info.width,960);assert.equal(info.height,540);
      assert.equal(new URL(info.src).origin,base);assert.equal(info.loading,'lazy');assert.ok(info.alt.length>15);
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.locator('#modes figure').first().scrollIntoViewIfNeeded();
    assert.equal(await page.locator('header').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)','Sticky header must be opaque');
    await page.screenshot({path:'site-captures/techassist-photos-'+label+'.png',animations:'disabled'});
    console.log('EDITORIAL_IMAGES_OK',label,3,'local WebP, 960x540');
    await page.screenshot({path:'site-captures/techassist-site-'+label+'.png',fullPage:true,animations:'disabled'});
    await page.evaluate(()=>{document.documentElement.style.scrollBehavior='auto';window.scrollTo(0,0);});
    await page.waitForFunction(()=>window.scrollY===0);
    await page.screenshot({path:'site-captures/techassist-hero-'+label+'.png',animations:'disabled'});
    assert.equal(await page.getByRole('link',{name:'Accéder à mon assistance sur mobile'}).getAttribute('href'),'/session');
    if(viewport.width===390){
      await page.getByLabel('Menu',{exact:true}).click();
      await page.getByRole('navigation',{name:'Navigation mobile'}).getByRole('link',{name:'Applications',exact:true}).click();
      assert.equal(await page.getByRole('navigation',{name:'Navigation mobile'}).isVisible(),false);
      assert.equal(new URL(page.url()).hash,'#applications');
    } else {
      await page.getByRole('navigation',{name:'Navigation principale'}).getByRole('link',{name:'Applications',exact:true}).click();
      assert.equal(new URL(page.url()).hash,'#applications');
    }
    await page.getByRole('heading',{name:'Une question sur votre logiciel ?'}).waitFor();
    const input=page.getByLabel('Votre numéro d’aide',{exact:true});
    await input.fill('12345');assert.equal(await page.getByRole('button',{name:'Voir',exact:true}).isEnabled(),false);
    await input.fill('123 456 789');await page.getByRole('button',{name:'Voir',exact:true}).click();
    await page.getByRole('heading',{name:'Cette session n’est plus disponible.'}).waitFor();
    assert.equal(new URL(page.url()).pathname,'/session');
    assert.equal(new URL(page.url()).searchParams.get('code'),'123456789');
    await page.goto(base+'/session',{waitUntil:'networkidle'});
    await page.getByRole('heading',{name:'Rejoindre ma session'}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Session overflow');
    await page.screenshot({path:'site-captures/techassist-client-'+label+'.png',animations:'disabled'});
    await page.goto(base+'/technicien',{waitUntil:'networkidle'});
    await page.getByRole('heading',{name:'Console technicien'}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Technician login overflow');
    await page.goto(base+'/confidentialite',{waitUntil:'networkidle'});
    await page.getByRole('heading',{name:'Politique de confidentialité'}).waitFor();
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PRODUCT_SITE_OK',label,viewport.width);
    await context.close();
  }
}finally{
  await browser?.close();
  try { if(process.platform!=='win32'&&server.pid)process.kill(-server.pid,'SIGTERM');else server.kill(); } catch {}
  // npm preview can leave its Vite subprocess; workflow runner cleans up.
}