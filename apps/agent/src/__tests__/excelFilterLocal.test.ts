import {describe,expect,it} from 'vitest';
import {EXCEL_FILTER_UI} from '../excelFilterLocal.js';
describe('bounded Excel COM action',()=>{
 it('existing-window mode only attaches running Excel, never saves or runs macros/global clicks',()=>{
  expect(EXCEL_FILTER_UI).toContain("GetActiveObject('Excel.Application')");
  const owned=EXCEL_FILTER_UI.slice(EXCEL_FILTER_UI.indexOf('function Open-OwnedExcelCsv'),EXCEL_FILTER_UI.indexOf('function Get-ExcelActiveObjects'));
  const attached=EXCEL_FILTER_UI.replace(owned,'');
  expect(attached).not.toMatch(/New-Object\s+-ComObject|\.Value2\b|\$(?:range|row|cell|sheet|data|table|app)\.Value\b|\.Formula\b|\.Save(?:As)?\(|\.Open\(|\.Quit\(|\.Run\(|SendKeys|SetCursorPos|mouse_event|Invoke-Expression/i);
  expect(EXCEL_FILTER_UI).not.toMatch(/\.Value2\b|\$(?:range|row|cell|sheet|data|table|app)\.Value\b|\.Formula\b|\.Save(?:As)?\(|\.Quit\(|\.Run\(|SendKeys|SetCursorPos|mouse_event|Invoke-Expression/i);
  expect(owned).toContain("Autoriser l ouverture Excel");
  expect(owned).toContain("Get-ExcelCsvLayout $full");
  expect(owned).toContain("$owner -in $prior");
  expect(owned).toContain("$app.AutomationSecurity=3");
  expect(owned).toContain("Workbooks.Open($full,0,$true");
  expect(owned).toContain("$wb.ReadOnly -ne $true");
  expect(owned).toContain("Get-ComIdentity $wb");
  expect(EXCEL_FILTER_UI).toContain("EXCEL_CSV_LAYOUT_SAFE_OK");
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
