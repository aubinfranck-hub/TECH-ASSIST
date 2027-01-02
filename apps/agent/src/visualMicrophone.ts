import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MICROPHONE_CS } from './visualMicrophoneCore.js';
import { startVisualBridge } from './visualBridge.js';
import { LOCAL_OVERLAY_UI } from './visualLocalOverlay.js';
import { MICROPHONE_UI } from './visualMicrophoneUi.js';

export const VISUAL_MICROPHONE_SCRIPT = "param([switch]$Smoke,[switch]$InitialMicrophone,[switch]$MockScreen,[switch]$DemoFixture,[switch]$ContextRecetteFixture,[switch]$ContextRecettePaid)\n$ErrorActionPreference='Stop'\n$source=@'\n" + MICROPHONE_CS + "\n'@\nAdd-Type -TypeDefinition $source -ErrorAction Stop\n" + LOCAL_OVERLAY_UI + '\n' + MICROPHONE_UI;

export async function runVisualMicrophone(smoke = false, initialMicrophone = false, mockScreen = false, demoFixture = false, contextRecette?:'mock'|'deepseek'): Promise<number> {
  let recetteToken:string|undefined;
  if(contextRecette){
    if(smoke||demoFixture||!process.env.APPDATA)throw new Error('Mode recette incompatible.');
    const response=await fetch('http://127.0.0.1:18797/health',{redirect:'error',signal:AbortSignal.timeout(5000)});
    const health=await response.json() as {ready?:boolean;recette?:boolean;context?:boolean;mode?:string;remaining?:number};
    if(!response.ok||health.ready!==true||health.recette!==true||health.context!==true||health.mode!==contextRecette||health.remaining!==2)throw new Error('Recette isolée ou deux tentatives non confirmées.');
    recetteToken=(await readFile(join(process.env.APPDATA,'TechAssist','context-recette.token'),'utf8')).trim();
    if(!/^[A-Za-z0-9_.-]{40,1200}$/.test(recetteToken))throw new Error('Jeton recette absent.');
  }
  const mock = !contextRecette && !demoFixture && smoke && mockScreen;
  const bridge = contextRecette ? await startVisualBridge({recetteContext:true,token:()=>recetteToken}) : !demoFixture && (!smoke || mock) ? await startVisualBridge(mock ? {token:()=> 'mock-account',fetchImpl:async(_url,init)=>{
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
    delete env.TECHASSIST_VISUAL_URL; delete env.TECHASSIST_CONTEXT_URL; delete env.TECHASSIST_VISUAL_SECRET;
    if(bridge){env.TECHASSIST_VISUAL_URL=bridge.url;env.TECHASSIST_CONTEXT_URL=bridge.contextUrl;env.TECHASSIST_VISUAL_SECRET=bridge.secret;}
    await writeFile(file, '\ufeff' + VISUAL_MICROPHONE_SCRIPT, { encoding: 'utf8', flag: 'wx' });
    return await new Promise<number>((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-WindowStyle', 'Normal', '-File', file, ...(smoke ? ['-Smoke'] : []), ...(initialMicrophone ? ['-InitialMicrophone'] : []), ...(mock ? ['-MockScreen'] : []), ...(demoFixture ? ['-DemoFixture'] : []), ...(contextRecette ? ['-ContextRecetteFixture'] : []), ...(contextRecette==='deepseek' ? ['-ContextRecettePaid'] : [])], {
        // Do not set SW_HIDE for the native interactive window.
        env, windowsHide: false, stdio: ['ignore', 'inherit', 'inherit'],
      });
      const timer = (smoke || demoFixture || contextRecette) ? setTimeout(() => { child.kill(); reject(new Error('Fenêtre de recette : délai dépassé')); }, 120_000) : undefined;
      child.on('error', err => { if (timer) clearTimeout(timer); reject(err); });
      child.on('close', code => { if (timer) clearTimeout(timer); resolve(code ?? 1); });
    });
  } finally {
    await bridge?.close();
    await rm(dir, { recursive: true, force: true });
  }
}
