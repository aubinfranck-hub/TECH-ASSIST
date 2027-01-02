import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { COLLECT_SCRIPT, parseFacts, diagnoseSound } from '../skills/sound.js';

// Runs on a disposable Windows CI runner, not on a user's PC. Read-only:
 // no volume changes, service starts, device enables or other corrections.
function powershell(script: string): string {
  return execFileSync('powershell.exe', [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
    Buffer.from(script, 'utf16le').toString('base64'),
  ], { encoding: 'utf8', timeout: 60_000, windowsHide: true });
}
describe.skipIf(process.platform !== 'win32')('collecteur audio Windows PowerShell réel, lecture seule', () => {
  it('compile les signatures C# corrigées sans appeler le matériel', () => {
    const code = /\$code = @'\r?\n([\s\S]*?)\r?\n'@/.exec(COLLECT_SCRIPT)?.[1];
    expect(code).toBeTruthy();
    expect(powershell("$ErrorActionPreference='Stop'\n$code = @'\n" + code + "\n'@\nAdd-Type -TypeDefinition $code -ErrorAction Stop\nWrite-Output 'COMPILED'").trim()).toBe('COMPILED');
  }, 75_000);
  it('exécute le véritable collecteur et ne fabrique jamais volume ou sourdine', () => {
    const raw = JSON.parse(powershell(COLLECT_SCRIPT).trim().replace(/^\uFEFF/, ''));
    expect(typeof raw.audioRead).toBe('boolean');
    const facts = parseFacts(JSON.stringify(raw));
    if (raw.audioRead) {
      expect(facts.volume).toBeGreaterThanOrEqual(0);
      expect(facts.volume).toBeLessThanOrEqual(1);
      expect(typeof facts.muted).toBe('boolean');
    } else {
      expect(raw.volume).toBeNull(); expect(raw.muted).toBeNull();
      expect(facts.volume).toBeNull(); expect(facts.muted).toBeNull();
      expect(diagnoseSound(facts).healthy).toBe(false);
    }
  }, 75_000);
  it('simule classe COM inexistante via CLSID de test et observe null/null', () => {
    const broken = COLLECT_SCRIPT.replace('BCDE0395-E52F-467C-8E3D-C4579291692E', '00000000-0000-0000-0000-000000000001');
    expect(broken).not.toBe(COLLECT_SCRIPT);
    const raw = JSON.parse(powershell(broken).trim().replace(/^\uFEFF/, ''));
    expect(raw).toMatchObject({audioRead:false,volume:null,muted:null});
    const facts = parseFacts(JSON.stringify(raw));
    expect(facts.volume).toBeNull();expect(facts.muted).toBeNull();
    const diagnosis = diagnoseSound(facts);
    expect(diagnosis.healthy).toBe(false);
    expect(diagnosis.actions.map(a=>a.id)).not.toContain('set_volume');
    expect(diagnosis.actions.map(a=>a.id)).not.toContain('unmute');
  }, 75_000);
});
