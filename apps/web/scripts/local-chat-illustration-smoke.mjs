import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { ChatUi } from '../../agent/dist/chatServer.js';
const { chromium } = await import(pathToFileURL(process.env.TA_PLAYWRIGHT_MODULE).href);
let browser;
try {
  await mkdir('site-captures',{recursive:true});
  browser=await chromium.launch({headless:true});
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    // Actual local ChatUi server. Mock all site assets; never reach an external network.
    const ui=await ChatUi.start({fetchImpl:async()=>new Response(null,{status:404}),openWaitMs:120000});
    let page,opened=0;
    ui.onVisual=()=>{opened++;return true;};
    try {
      page=await browser.newPage({viewport,deviceScaleFactor:1});
      const origin=new URL(ui.url).origin;
      await page.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();return r.abort();});
      await page.goto(ui.url,{waitUntil:'domcontentloaded'});
      const figure=page.getByRole('img',{name:'Illustration symbolique d’un ordinateur accompagné par TechAssist, pas une mesure réelle'});
      await figure.waitFor();
      const btn=page.getByRole('button',{name:'Ouvrir le guidage',exact:true});
      assert.equal(await btn.isVisible(),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await figure.scrollIntoViewIfNeeded();
      await page.screenshot({path:'site-captures/techassist-local-welcome-'+(viewport.width===390?'mobile':'desktop')+'.png',animations:'disabled'});
      await btn.click();
      for(let attempt=0;attempt<30 && opened===0;attempt++) await new Promise(r=>setTimeout(r,50));
      // Preserve the real strict CSP: poll callback locally, do not evaluate scripts in page.
      assert.equal(opened,1,'Only one mock local launch; no agent process');
      console.log('LOCAL_CHAT_ILLUSTRATION_OK',viewport.width);
    } finally {await page?.close();await ui.close();}
  }
}finally{await browser?.close();}
