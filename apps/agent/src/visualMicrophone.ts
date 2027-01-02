import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MICROPHONE_CS } from './visualMicrophoneCore.js';
import { startVisualBridge } from './visualBridge.js';
import { MICROPHONE_UI } from './visualMicrophoneUi.js';

export const VISUAL_MICROPHONE_SCRIPT = "param([switch]$Smoke,[switch]$InitialMicrophone,[switch]$MockScreen,[string]$SyntheticProvider)\n$ErrorActionPreference='Stop'\n$source=@'\n" + MICROPHONE_CS + "\n'@\nAdd-Type -TypeDefinition $source -ErrorAction Stop\n" + MICROPHONE_UI;

export async function runVisualMicrophone(smoke = false, initialMicrophone = false, mockScreen = false, recette = false, syntheticProvider?:'gemini'|'deepseek'): Promise<number> {
  const mock = smoke && mockScreen;
  if(syntheticProvider&&!recette)throw Error('Preuve synthétique réservée à la recette.');
  const bridge = !smoke || mock ? await startVisualBridge(mock ? {recette,syntheticProvider,token:()=> 'mock-account',fetchImpl:async(_url,init)=>{
    if(syntheticProvider&&String(_url)==='http://127.0.0.1:18796/health') return Response.json({ready:true,recette:true,mock:false});
    if(recette&&String(_url)!=='http://127.0.0.1:18796/api/app/visual/analyze')throw Error('mock tunnel address');
    const b=JSON.parse(String(init?.body));
    if(b.consent!==true||b.reviewed!==true||!b.image||b.providers[0]!== (syntheticProvider||'gemini') || (syntheticProvider&&!b.image.startsWith('/9j/'))) throw Error('mock consent');
    return Response.json({observations:['SIMULATION CI : formulaire TechAssist visible','Image carrée uniformément rouge, élément visible.'],steps:['Lire la consigne affichée.'],confidence:'medium',provider:syntheticProvider||'gemini',model:'mock',fallback:false});
  }} : {recette,syntheticProvider}) : undefined;
  // Native local window. Neither user-provided script nor privileged child process.
  const dir = await mkdtemp(join(tmpdir(), 'techassist-visual-'));
  const file = join(dir, 'microphone.ps1');
  try {
    const env={...process.env};
    for(const key of ['GEMINI_API_KEY','DEEPSEEK_API_KEY','TECH_ASSIST_TOKEN','JWT_SECRET','SESSION_SECRETS_KEY']) delete env[key];
    delete env.TECHASSIST_VISUAL_URL; delete env.TECHASSIST_VISUAL_SECRET; delete env.TECHASSIST_VISUAL_RECETTE;
    if(recette)env.TECHASSIST_VISUAL_RECETTE='1';
    if(bridge){env.TECHASSIST_VISUAL_URL=bridge.url;env.TECHASSIST_VISUAL_SECRET=bridge.secret;}
    await writeFile(file, '\ufeff' + VISUAL_MICROPHONE_SCRIPT, { encoding: 'utf8', flag: 'wx' });
    return await new Promise<number>((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-WindowStyle', 'Normal', '-File', file, ...(smoke ? ['-Smoke'] : []), ...(initialMicrophone ? ['-InitialMicrophone'] : []), ...(mock ? ['-MockScreen'] : []), ...(syntheticProvider ? ['-SyntheticProvider',syntheticProvider] : [])], {
        // Do not set SW_HIDE for the native interactive window.
        env, windowsHide: false, stdio: ['ignore', 'inherit', 'inherit'],
      });
      const timer = smoke || syntheticProvider ? setTimeout(() => { child.kill(); reject(new Error('Fenêtre de recette : délai dépassé')); }, 60_000) : undefined;
      child.on('error', err => { if (timer) clearTimeout(timer); reject(err); });
      child.on('close', code => { if (timer) clearTimeout(timer); resolve(code ?? 1); });
    });
  } finally {
    await bridge?.close();
    await rm(dir, { recursive: true, force: true });
  }
}
