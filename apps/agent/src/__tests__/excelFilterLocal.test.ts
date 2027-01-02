import {describe,expect,it} from 'vitest';
import {EXCEL_FILTER_UI} from '../excelFilterLocal.js';
describe('bounded Excel COM action',()=>{
 it('only attaches running Excel and never reads cell values, opens/saves files, runs macros or global clicks',()=>{
  expect(EXCEL_FILTER_UI).toContain("GetActiveObject('Excel.Application')");
  expect(EXCEL_FILTER_UI).not.toMatch(/New-Object\s+-ComObject|\.Value2\b|\$(?:range|row|cell|sheet|data|table|app)\.Value\b|\.Formula\b|\.Save(?:As)?\(|\.Open\(|\.Quit\(|\.Run\(|SendKeys|SetCursorPos|mouse_event|Invoke-Expression/i);
  expect(EXCEL_FILTER_UI).toContain('EntireRow.Hidden');
  expect(EXCEL_FILTER_UI).toContain('Get-ComIdentity');
  expect(EXCEL_FILTER_UI).toContain('Test-ExcelSnapshotMatch');
 });
 it('requires explicit action confirmation and verifies filter state and undo',()=>{
  expect(EXCEL_FILTER_UI).toContain('Confirmer le filtre Excel');
  expect(EXCEL_FILTER_UI).toContain("AutoFilter($field,('='+$criterion))");
  expect(EXCEL_FILTER_UI).toContain('Read-ExcelApplied');
  expect(EXCEL_FILTER_UI).toContain('Criteria1');
  expect(EXCEL_FILTER_UI).toContain('Undo-ExcelFilter');
  expect(EXCEL_FILTER_UI).toContain('EXCEL_FILTER_VERIFIED');
  expect(EXCEL_FILTER_UI).toContain('EXCEL_FILTER_KERNEL_MOCK_OK');
 });
});
