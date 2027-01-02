import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.env.TA_PLAYWRIGHT_MODULE).href);
const base = 'http://127.0.0.1:4173';
const server = spawn('npm', ['run','preview','--workspace','apps/web','--','--host','127.0.0.1','--port','4173','--strictPort'], { stdio: 'inherit', detached: process.platform !== 'win32' });
let browser;
try {
  for (let n=0;n<60;n++) {
    try { if ((await fetch(base)).ok) break; } catch {}
    if(n===59) throw Error('Preview not ready');
    await new Promise(r=>setTimeout(r,500));
  }
  await mkdir('site-captures',{recursive:true});
  browser=await chromium.launch({headless:true});
  const id = '11111111-1111-4111-8111-111111111111';
  const pendingId = '22222222-2222-4222-8222-222222222222';
  const when = '2027-01-02T00:00:00Z';
  const receipt = { type:'payment_receipt', reference:id, amountFcfa:2000, currency:'XOF', paidAt:when,
    description:'Assistance fictive – recette', channel:'jeko', transactionId:'txn-fictif-1' };
  for (const viewport of [{width:1440,height:1050},{width:390,height:844}]) {
    const context = await browser.newContext({ viewport, acceptDownloads:true });
    await context.addInitScript(() => localStorage.setItem('tech_assist_token','token-fictif-recette'));
    const page = await context.newPage();
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    let reconciled=false, posts=0;
    const unexpected=[];
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'content-type, authorization'};
    await page.route('**/*',async route=>{
      const u=new URL(route.request().url());
      if (u.origin===base) return route.continue();
      if (u.origin!=='http://127.0.0.1:4000') return route.abort();
      if (route.request().method()==='OPTIONS') return route.fulfill({status:204,headers});
      const json=body=>route.fulfill({status:200, headers, contentType:'application/json', body:JSON.stringify(body)});
      if (route.request().method()==='POST') {
        assert.equal(u.pathname,`/api/admin/orders/${pendingId}/reconcile-jeko`,'only mock reconciliation');
        assert.deepEqual(route.request().postDataJSON(),{requestId:'demande-fictive'});
        posts++;reconciled=true;return json({ok:true,alreadyPaid:false});
      }
      assert.equal(route.request().method(),'GET');
      switch (u.pathname) {
        case '/api/pricing': return json({plans:[]});
        case '/api/admin/technician-applications': return json({applications:[]});
        case '/api/admin/pme-requests': return json({requests:[]});
        case '/api/admin/companies': return json({companies:[]});
        case '/api/admin/audit-logs': return json({logs:[]});
        case '/api/admin/overview': return json({onDuty:0, active:0, waiting:0, today:0, paidToday:0, pendingPayments:0, alerts:[], recent:[]});
        case '/api/admin/billing': return json({paymentConfigured:true,freeLaunch:false,
          totals: [{status:'paid',count:reconciled?2:1,amountFcfa:reconciled?12000:2000},{status:'pending_payment',count:reconciled?0:1,amountFcfa:reconciled?0:10000}],
          orders: [
            {id,status:'paid',amount_fcfa:2000,created_at:when,paid_at:when,plan_name:'Assistance fictive – recette',jeko_state:'confirmed',jeko_method:'wave',jeko_request_id:'pr1-fictif',jeko_transaction_id:'txn-fictif-1',receipt},
            {id:pendingId,status:reconciled?'paid':'pending_payment',amount_fcfa:10000,created_at:when,paid_at:reconciled?when:null,plan_name:'Abonnement fictif – recette',jeko_state:reconciled?'confirmed':'uncertain',jeko_method:'orange',jeko_request_id:null,jeko_transaction_id:reconciled?'txn-fictif-2':null,receipt:null},
          ]});
        default: unexpected.push(u.pathname); return route.abort();
      }
    });
    await page.goto(base+'/admin',{waitUntil:'networkidle'});
    await page.getByRole('button',{name:'Facturation'}).first().click();
    await page.getByRole('heading',{name:'Encaissements & justificatifs'}).waitFor();
    await page.getByText('Abonnement fictif – recette',{exact:true}).waitFor();
    const label=viewport.width===390?'mobile':'desktop';
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'facturation sans débordement');
    await page.screenshot({path:`site-captures/techassist-facturation-${label}.png`,fullPage:true});
    const download = page.waitForEvent('download');
    await page.getByRole('button',{name:'Reçu interne',exact:true}).click();
    const downloaded = await download;
    const text = await readFile(await downloaded.path(),'utf8');
    assert.match(text,/JUSTIFICATIF INTERNE D’ENCAISSEMENT/);
    assert.match(text,/ne constitue pas une facture normalisée fiscale/);
    assert.match(text,/txn-fictif-1/);
    await page.getByLabel('Filtrer les commandes').selectOption('pending_payment');
    assert.equal(await page.getByText('Assistance fictive – recette',{exact:true}).count(),0);
    await page.getByRole('button',{name:'Vérifier',exact:true}).click();
    await page.getByLabel('Identifiant de la demande de paiement').fill('demande-fictive');
    await page.getByRole('button',{name:'Vérifier auprès de Jèko'}).click();
    await page.getByText('Paiement vérifié auprès de Jèko.',{exact:true}).waitFor();
    assert.equal(posts,1);
    assert.equal(await page.getByText('Aucune commande pour ce filtre.').isVisible(),true);
    await page.getByLabel('Filtrer les commandes').selectOption('all');
    await page.getByText('12 000 FCFA',{exact:true}).first().waitFor({timeout:3000}).catch(async()=>{
      assert.ok((await page.locator('body').innerText()).replace(/\s/g,'').includes('12000FCFA'));
    });
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    console.log('BILLING_UI_MOCK_OK',label,'registre, filtre, reçu non fiscal, réconciliation sans fournisseur réel');
    await context.close();
  }
} finally {
  if(browser) await browser.close();
  if(process.platform==='win32') server.kill(); else try{process.kill(-server.pid,'SIGTERM');}catch{}
}
