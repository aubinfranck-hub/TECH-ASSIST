import {readFileSync} from 'node:fs';
import {randomUUID,randomBytes} from 'node:crypto';
const [flag,step,tokenPath]=process.argv.slice(2);
if(!['--confirm-mock','--confirm-synthetic-paid','--reject-nonfixture','--expect-budget'].includes(flag)||!['step1','step2'].includes(step)||!tokenPath){
 console.error('Usage: node scripts/context-recette-smoke.mjs --confirm-mock|--confirm-synthetic-paid step1|step2 /root/context.token');process.exit(2);
}
const base='http://127.0.0.1:18797';
const health=await fetch(base+'/health',{redirect:'error',signal:AbortSignal.timeout(5000)}).then(r=>r.json());
const expected=flag==='--confirm-synthetic-paid'?'deepseek':'mock';
if(health.recette!==true||health.context!==true||health.ready!==true||health.mode!==expected)throw new Error('Mode recette non confirmé, aucun appel.');
if(flag!=='--expect-budget'&&health.remaining<1)throw new Error('Budget épuisé, aucun appel.');
const token=readFileSync(tokenPath,'utf8').trim();if(!/^[A-Za-z0-9_.-]{40,1200}$/.test(token))throw new Error('Jeton recette absent.');
const target=randomBytes(16).toString('hex');
const first='Étape 1 : Vérifier les commandes',second='Étape 2 : Examiner le document fictif';
const controls=step==='step1'?[{id:target,role:'button',label:first}]:[{id:randomBytes(16).toString('hex'),role:'button',label:'Étape 1 : Vérifiée'},{id:target,role:'button',label:second}];
const body={requestId:randomUUID(),application:flag==='--reject-nonfixture'?'excel':'techassist-fixture',question:step==='step1'?'Comment vérifier les commandes de cette formation fictive ?':'Comment examiner le document fictif après vérification ?',controls,...(step==='step2'?{previous:{label:first,state:'not_visible'}}:{}),reviewed:true,consent:true,provider:'deepseek'};
const r=await fetch(base+'/api/app/visual/context',{method:'POST',redirect:'error',signal:AbortSignal.timeout(28_000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
const data=await r.json();
const ok=flag==='--reject-nonfixture'?r.status===400&&data.code==='visual_recette_fixture_only':flag==='--expect-budget'?r.status===429&&data.code==='visual_budget':r.ok&&data.kind==='target'&&data.targetId===target;
console.log(JSON.stringify({status:r.status,mode:health.mode,step,kind:data.kind,targetConfirmed:ok&&r.ok,text:data.text,confidence:data.confidence,code:data.code}));
if(!ok)process.exitCode=1;
