import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MICROPHONE_CS } from './visualMicrophoneCore.js';
import { startVisualBridge } from './visualBridge.js';
import { LOCAL_OVERLAY_UI } from './visualLocalOverlay.js';
import { EXCEL_FILTER_UI } from './excelFilterLocal.js';
import { MICROPHONE_UI } from './visualMicrophoneUi.js';

export const VISUAL_MICROPHONE_SCRIPT = "param([switch]$Smoke,[switch]$InitialMicrophone,[switch]$MockScreen,[switch]$DemoFixture,[string]$ExcelFilterRequest='',[switch]$ExcelProduct,[switch]$ExcelConnected,[string]$InitialDemand='')\n$ErrorActionPreference='Stop'\n$source=@'\n" + MICROPHONE_CS + "\n'@\nAdd-Type -TypeDefinition $source -ErrorAction Stop\n" + LOCAL_OVERLAY_UI + '\n' + EXCEL_FILTER_UI + '\n' + MICROPHONE_UI;

export function visualBridgeRequired(smoke:boolean,mock:boolean,demoFixture:boolean,excelFilterRequest?:string,excelConnected=false):boolean {return (!excelFilterRequest || excelConnected) && !demoFixture && (!smoke || mock);}

export async function runVisualMicrophone(smoke = false, initialMicrophone = false, mockScreen = false, demoFixture = false, excelFilterRequest?:string,excelProduct=false,excelConnected=false,initialDemand?:string): Promise<number> {
  const mock = !excelFilterRequest && !demoFixture && smoke && mockScreen;
  const bridge = visualBridgeRequired(smoke,mock,demoFixture,excelFilterRequest,excelConnected) ? await startVisualBridge(mock ? {token:()=> 'mock-account',fetchImpl:async(_url,init)=>{
    if(String(_url).endsWith('/visual/context/status'))return Response.json({available:true,excelFilterAvailable:true});
    const b=JSON.parse(String(init?.body));
    if(String(_url).endsWith('/visual/context')){
      if(b.provider!=='deepseek'||b.consent!==true||b.reviewed!==true||b.image||b.title||!Array.isArray(b.controls))throw Error('mock context consent');
      const target=b.controls.find((c:{label:string})=>c.label==='Étape 2 : Examiner le document fictif')||b.controls.find((c:{label:string})=>c.label==='Étape 1 : Vérifier les commandes');
      return Response.json(target?{kind:'target',targetId:target.id,text:'Commande visible, ouvrez-la vous-même.',confidence:'high'}:{kind:'clarify',targetId:null,text:'Quel contrôle souhaitez-vous examiner ?',confidence:'low'});
    }
    if(b.consent!==true||b.reviewed!==true||!b.image||b.providers[0]!=='gemini') throw Error('mock consent');
    return Response.json({observations:['SIMULATION CI : formulaire TechAssist visible','Image carrée uniformément rouge, élément visible.'],steps:['Lire la consigne affichée.'],confidence:'medium',provider:'gemini',model:'mock',fallback:false});
  }} : {}) : undefined;
  // Native local window. Neither user-provided script nor privileged child process.
  const dir = await mkdtemp(join(tmpdir(), 'techassist-visual-'));
  const file = join(dir, 'microphone.ps1');
  try {
    const env={...process.env};
    for(const key of ['GEMINI_API_KEY','DEEPSEEK_API_KEY','TECH_ASSIST_TOKEN','JWT_SECRET','SESSION_SECRETS_KEY']) delete env[key];
    delete env.TECHASSIST_VISUAL_URL; delete env.TECHASSIST_CONTEXT_URL; delete env.TECHASSIST_CONTEXT_STATUS_URL; delete env.TECHASSIST_EXCEL_FILTER_URL; delete env.TECHASSIST_VISUAL_SECRET;
    if(bridge){env.TECHASSIST_VISUAL_URL=bridge.url;env.TECHASSIST_CONTEXT_URL=bridge.contextUrl;env.TECHASSIST_CONTEXT_STATUS_URL=bridge.contextStatusUrl;env.TECHASSIST_EXCEL_FILTER_URL=bridge.excelFilterUrl;env.TECHASSIST_VISUAL_SECRET=bridge.secret;}
    await writeFile(file, '\ufeff' + VISUAL_MICROPHONE_SCRIPT, { encoding: 'utf8', flag: 'wx' });
    return await new Promise<number>((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-WindowStyle', 'Normal', '-File', file, ...(smoke ? ['-Smoke'] : []), ...(initialMicrophone ? ['-InitialMicrophone'] : []), ...(mock ? ['-MockScreen'] : []), ...(demoFixture ? ['-DemoFixture'] : []), ...(excelFilterRequest ? ['-ExcelFilterRequest',excelFilterRequest] : []), ...(excelProduct ? ['-ExcelProduct'] : []), ...(excelConnected ? ['-ExcelConnected'] : []), ...(initialDemand ? ['-InitialDemand',initialDemand] : [])], {
        // Do not set SW_HIDE for the native interactive window.
        env, windowsHide: false, stdio: ['ignore', 'inherit', 'inherit'],
      });
      const timer = (smoke || demoFixture) ? setTimeout(() => { child.kill(); reject(new Error('Fenêtre de recette : délai dépassé')); }, 120_000) : undefined;
      child.on('error', err => { if (timer) clearTimeout(timer); reject(err); });
      child.on('close', code => { if (timer) clearTimeout(timer); resolve(code ?? 1); });
    });
  } finally {
    await bridge?.close();
    await rm(dir, { recursive: true, force: true });
  }
}
