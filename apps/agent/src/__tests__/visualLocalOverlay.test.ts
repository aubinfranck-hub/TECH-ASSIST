import {describe,expect,it} from 'vitest';
import {LOCAL_OVERLAY_UI} from '../visualLocalOverlay.js';
describe('local UIA guide boundaries',()=>{
 it('contains no input injection or provider transport',()=>{
  expect(LOCAL_OVERLAY_UI).not.toMatch(/SendKeys|SetCursorPos|mouse_event|InvokePattern|SetValue\(|SetForegroundWindow|Invoke-WebRequest|Invoke-RestMethod|https?:\/\//i);
  expect(LOCAL_OVERLAY_UI).toContain('FromHandle');
  expect(LOCAL_OVERLAY_UI).toContain('GetRuntimeId');
  expect(LOCAL_OVERLAY_UI).toContain('IsPassword');
 });
 it('checks selected HWND/PID/title and foreground/occlusion before drawing',()=>{
  expect(LOCAL_OVERLAY_UI).toContain('pid==w.Pid&&Title(h)==w.Title');
  expect(LOCAL_OVERLAY_UI).toContain('Foreground($win)');
  expect(LOCAL_OVERLAY_UI).toContain('AtPoint($win');
  expect(LOCAL_OVERLAY_UI).toContain('Élément modifié : repère arrêté.');
 });
 it('captures a fixture solely in CI and has a visible stop/timeout',()=>{
  expect(LOCAL_OVERLAY_UI.match(/CopyFromScreen/g)).toHaveLength(1);
  expect(LOCAL_OVERLAY_UI).toContain("$env:GITHUB_ACTIONS -eq 'true' -and $env:CI -eq 'true'");
  expect(LOCAL_OVERLAY_UI).toContain("TECHASSIST FIXTURE UIA");
  expect(LOCAL_OVERLAY_UI).toContain('Arrêter le repère');
  expect(LOCAL_OVERLAY_UI).toContain('Escape()');
 });
});
