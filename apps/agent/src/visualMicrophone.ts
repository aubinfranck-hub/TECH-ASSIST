import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MICROPHONE_CS } from './visualMicrophoneCore.js';
import { MICROPHONE_UI } from './visualMicrophoneUi.js';

export const VISUAL_MICROPHONE_SCRIPT = "param([switch]$Smoke,[switch]$InitialMicrophone)\n$ErrorActionPreference='Stop'\n$source=@'\n" + MICROPHONE_CS + "\n'@\nAdd-Type -TypeDefinition $source -ErrorAction Stop\n" + MICROPHONE_UI;

export async function runVisualMicrophone(smoke = false, initialMicrophone = false): Promise<number> {
  // Native local window. Neither user-provided script nor privileged child process.
  const dir = await mkdtemp(join(tmpdir(), 'techassist-visual-'));
  const file = join(dir, 'microphone.ps1');
  try {
    await writeFile(file, '\ufeff' + VISUAL_MICROPHONE_SCRIPT, { encoding: 'utf8', flag: 'wx' });
    return await new Promise<number>((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-WindowStyle', 'Normal', '-File', file, ...(smoke ? ['-Smoke'] : []), ...(initialMicrophone ? ['-InitialMicrophone'] : [])], {
        // Do not set SW_HIDE for the native interactive window.
        windowsHide: false, stdio: ['ignore', 'inherit', 'inherit'],
      });
      const timer = smoke ? setTimeout(() => { child.kill(); reject(new Error('Fenêtre de recette : délai dépassé')); }, 60_000) : undefined;
      child.on('error', err => { if (timer) clearTimeout(timer); reject(err); });
      child.on('close', code => { if (timer) clearTimeout(timer); resolve(code ?? 1); });
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
