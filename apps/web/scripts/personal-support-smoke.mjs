import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.env.TA_PLAYWRIGHT_MODULE).href);
const server=spawn('npm',['run','preview','--workspace','apps/web','--','--host','127.0.0.1','--port','4174','--strictPort'],{stdio:'inherit',detached:true});
const base='http://127.0.0.1:4174', id='11111111-1111-4111-8111-111111111111', code='123456789';
let browser;
try{
  for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}if(i===59)throw Error('preview unavailable');await new Promise(r=>setTimeout(r,500));}
  await mkdir('site-captures',{recursive:true});
  browser=await chromium.launch();
  for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
    let assigned=false, shared=false, complete=false;
    const clientContext=await browser.newContext({viewport}), techContext=await browser.newContext({viewport});
    await techContext.addInitScript(()=>localStorage.setItem('tech_assist_token','token-fictif'));
    for(const context of [clientContext,techContext]){
      await context.route('**/*',async route=>{
        const req=route.request(),u=new URL(req.url());
        if(u.origin===base)return route.continue();
        if(u.origin!=='http://127.0.0.1:4000')return route.abort();
        const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS','access-control-allow-headers':'authorization,content-type'};
        const json=(body,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(body)});
        if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
        const status=complete?'completed':assigned?'active':'waiting_technician', at=new Date().toISOString();
        const session={id,session_code:code,status,mode:'humain',duration_minutes:20,code_expires_at:at,technician_id:assigned?id:null,remote_paired_at:shared?at:null,consent_control_at:shared?at:null};
        const detail={session:{id,code:'6789',status,mode:'humain',platform:'windows',createdAt:at,requestedAt:at,startedAt:assigned?at:null,endsAt:null,technician:assigned?'Technicien fictif':null,mine:assigned,canWrite:assigned,consentScreen:shared,consentControl:shared},client:{name:'Client fictif (recette)',phone:'0000000000',email:null},progress:null,timeline:[],messages:[]};
        if(u.pathname==='/api/sessions/'+code)return json({session});
        if(u.pathname==='/api/sessions/'+code+'/remote-bootstrap')return json({rustdesk:null});
        if(u.pathname==='/api/sessions/'+id+'/messages')return json({messages:[]});
        if(u.pathname==='/api/sessions/'+id+'/manual-pair'){
          assert.equal(req.method(),'POST');assert.deepEqual(req.postDataJSON(),{sessionCode:code,remotePeerId:'987654321',consent:true});assert.ok(assigned);
          shared=true;return json({shared:true},201);
        }
        if(u.pathname==='/api/sessions/'+id+'/manual-revoke'){assert.deepEqual(req.postDataJSON(),{sessionCode:code});shared=false;return json({revoked:true});}
        if(u.pathname==='/api/sessions/'+id+'/stop'){assert.equal(req.postDataJSON().sessionCode,code);complete=true;shared=false;return json({session});}
        if(u.pathname==='/api/technician/sessions/'+id+'/claim'){assert.equal(req.method(),'PATCH');assigned=true;return json({session});}
        if(u.pathname==='/api/technician/sessions/'+id+'/remote-credentials')return shared?json({remotePeerId:'987654321',remotePassword:null,manual:true}):json({error:'Autorisation révoquée'},403);
        if(u.pathname==='/api/technician/sessions/'+id)return json(detail);
        if(u.pathname==='/api/technician/sessions/'+id+'/messages')return json({status,canWrite:assigned,progress:null,messages:[]});
        if(u.pathname==='/api/technician/queue')return json({queue:[]});
        if(u.pathname==='/api/technician/my-sessions')return json({sessions:[]});
        if(u.pathname==='/api/orders/pending-payment')return json({orders:[]});
        if(u.pathname==='/api/technician/remote-config')return json({custom:false,windows:{url:'https://rustdesk.com',sha256:'f'.repeat(64)}});
        if(u.pathname==='/api/tts/status')return json({available:false});
        return json({},404);
      });
    }
    const client=await clientContext.newPage(),tech=await techContext.newPage();
    await client.goto(base+'/session?code='+code);
    const panel=client.getByTestId('personal-remote');
    await panel.getByText(/Attendez qu'un technicien/).waitFor();
    await tech.goto(base+'/technicien?session='+id);
    await tech.getByRole('button',{name:'Prendre en charge',exact:true}).click();
    await panel.getByLabel('Votre ID RustDesk').fill('987654321');
    const authorize=panel.getByRole('button',{name:'Autoriser ce technicien'});
    assert.equal(await authorize.isEnabled(),false);
    await panel.getByLabel(/J’autorise le technicien assigné/).check();
    await authorize.click();
    await panel.getByRole('status').waitFor();
    await tech.getByText('987654321',{exact:true}).waitFor();
    const link=tech.getByRole('link',{name:'Ouvrir RustDesk (attendre l’accord)'});
    assert.equal(await link.getAttribute('href'),'rustdesk://connection/new/987654321');
    assert.equal(await tech.getByText('Mot de passe',{exact:true}).count(),0);
    await panel.scrollIntoViewIfNeeded();
    await client.screenshot({path:'site-captures/personal-support-client-'+viewport.width+'.png'});
    await link.scrollIntoViewIfNeeded();
    await tech.screenshot({path:'site-captures/personal-support-technician-'+viewport.width+'.png'});
    const revoke=panel.getByRole('button',{name:'Révoquer la prise en main'});
    assert.equal(await revoke.isEnabled(),false);
    await panel.getByLabel(/J’ai déconnecté et quitté RustDesk/).check();
    await revoke.click();
    await tech.getByText('987654321',{exact:true}).waitFor({state:'hidden'});
    await client.getByRole('button',{name:'Arrêter la session maintenant'}).click();
    await client.getByText('Votre assistance est terminée.',{exact:true}).waitFor();
    console.log('PERSONAL_SUPPORT_UI_MOCK_OK',viewport.width,'code, claim, consent, ID only, revoke, stop; no native transport');
    await clientContext.close();await techContext.close();
  }
} finally {await browser?.close();try{process.kill(-server.pid,'SIGTERM');}catch{}}
