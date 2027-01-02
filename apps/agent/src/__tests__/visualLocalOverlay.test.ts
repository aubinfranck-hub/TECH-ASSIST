import {describe,expect,it} from 'vitest';
import {LOCAL_OVERLAY_UI} from '../visualLocalOverlay.js';
describe('local UIA guide boundaries',()=>{
 it('has no global keyboard/mouse injection or provider transport',()=>{
  expect(LOCAL_OVERLAY_UI).not.toMatch(/SendKeys|SetCursorPos|mouse_event|SetValue\(|SetForegroundWindow|Invoke-WebRequest|Invoke-RestMethod|https?:\/\//i);
  expect(LOCAL_OVERLAY_UI).toContain('FromHandle');
  expect(LOCAL_OVERLAY_UI).toContain('GetRuntimeId');
  expect(LOCAL_OVERLAY_UI).toContain('IsPassword');
 });
 it('validates selected exact window, element, foreground and occlusion',()=>{
  expect(LOCAL_OVERLAY_UI).toContain('pid==w.Pid&&Title(h)==w.Title');
  expect(LOCAL_OVERLAY_UI).toContain('Foreground($win)');
  expect(LOCAL_OVERLAY_UI).toContain('AtPoint($win');
  expect(LOCAL_OVERLAY_UI).toContain('Élément modifié : repère arrêté.');
 });
 it('has one bounded invocation and requires CI, explicit demo or confirmation plus exact owned fixture identity',()=>{
  expect(LOCAL_OVERLAY_UI.match(/\.Invoke\(\)/g)).toHaveLength(2);
  expect(LOCAL_OVERLAY_UI).toContain("$env:GITHUB_ACTIONS -ne 'true' -or $env:CI -ne 'true'");
  expect(LOCAL_OVERLAY_UI).toContain('$window.Pid -ne $proc.Id');
  expect(LOCAL_OVERLAY_UI).toContain('$fresh.Rid -ne $element.Rid');
  expect(LOCAL_OVERLAY_UI).toContain('CI fixture target refused.');
  expect(LOCAL_OVERLAY_UI).toContain('Fixture action not authorized.');
  expect(LOCAL_OVERLAY_UI).toContain('TECHASSIST CONTEXT FIXTURE');
  expect(LOCAL_OVERLAY_UI).toContain('Fixture contextuelle hors limites.');
  expect(LOCAL_OVERLAY_UI.match(/\.Toggle\(\)/g)).toHaveLength(1);
  expect(LOCAL_OVERLAY_UI).toContain('Confirmer cette action fictive');
  expect(LOCAL_OVERLAY_UI).toContain('FixtureArea($win');
  expect(LOCAL_OVERLAY_UI).toContain('Capture finale non isolée.');
  expect(LOCAL_OVERLAY_UI).toContain('techassist-visual-overlay-result.png');
 });
 it('re-evaluates exact controls and wraps labels without reading field values',()=>{
  expect(LOCAL_OVERLAY_UI).toContain('Resolve-ContextStep');
  expect(LOCAL_OVERLAY_UI).toContain('Read-ToggleState');
  expect(LOCAL_OVERLAY_UI).toContain('Réévaluer après mon clic');
  expect(LOCAL_OVERLAY_UI).toContain('TextFormatFlags]::WordBreak');
  expect(LOCAL_OVERLAY_UI).not.toContain('ValuePattern');
 });
 it('captures only the fixture in CI and stops with Escape or visible button',()=>{
  expect(LOCAL_OVERLAY_UI.match(/CopyFromScreen/g)).toHaveLength(3);
  expect(LOCAL_OVERLAY_UI).toContain("$env:GITHUB_ACTIONS -eq 'true' -and $env:CI -eq 'true'");
  expect(LOCAL_OVERLAY_UI).toContain('TECHASSIST FIXTURE UIA');
  expect(LOCAL_OVERLAY_UI).toContain('Arrêter le repère');
  expect(LOCAL_OVERLAY_UI).toContain('Escape()');
 });
 it('limits connected guidance to one reviewed window and opaque selected controls',()=>{
  expect(LOCAL_OVERLAY_UI).toContain('IsPasswordProperty');
  expect(LOCAL_OVERLAY_UI).toContain('Windows.Forms.CheckedListBox');
  expect(LOCAL_OVERLAY_UI).toContain('$payload.controls=$selected');
  expect(LOCAL_OVERLAY_UI).toContain('$handler.UseProxy=$false');
  expect(LOCAL_OVERLAY_UI).toContain('$handler.AllowAutoRedirect=$false');
  expect(LOCAL_OVERLAY_UI).toContain('$cancel.Cancel()');
  expect(LOCAL_OVERLAY_UI).toContain('Réévaluation demandée.');
  expect(LOCAL_OVERLAY_UI).toContain('VISUAL_AI_CONTEXT_REEVALUATION_OK');
  expect(LOCAL_OVERLAY_UI).toContain('Recette contextuelle non autorisée.');
  expect(LOCAL_OVERLAY_UI).toContain('techassist-visual-context-recette-result.png');
 });

});
