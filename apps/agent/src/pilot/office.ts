/**
 * Excel et AutoCAD pilotés par leur automatisation (COM) : le client voit le logiciel travailler.
 * Toujours sur un document NEUF, jamais sur un fichier du client. Les formules et commandes sont filtrées.
 */
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const decode = (s: string) => `[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(s)}'))`;

const HEAD = `$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'`;

/** Place la fenêtre du logiciel à gauche, pour laisser le panneau d'explications visible à droite. */
const DOCK = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -Name W -Namespace Ta -MemberDefinition '[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int c);[DllImport("user32.dll")]public static extern bool MoveWindow(IntPtr h,int x,int y,int w,int t,bool r);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);'
[void][Ta.W]::SetProcessDPIAware()
$g=[Drawing.Graphics]::FromHwnd([IntPtr]::Zero);$scale=$g.DpiX/96;$g.Dispose()
$a=[Windows.Forms.Screen]::PrimaryScreen.WorkingArea
function Dock($h){[void][Ta.W]::ShowWindow($h,9);[void][Ta.W]::MoveWindow($h,$a.Left,$a.Top,($a.Width-[int](400*$scale)),$a.Height,$true);[void][Ta.W]::SetForegroundWindow($h)}`;

const lessonId = (id: string) => {
  if (!/^[a-z0-9]{1,20}$/.test(id)) throw new Error('Identifiant invalide');
  return id;
};
const path = (id: string) => `(Join-Path $env:TEMP 'TechAssist-Lecon-${lessonId(id)}.xlsx')`;

/** Ouvre le classeur de la leçon (neuf au premier appel). Imprime OK. */
export function excelCellScript(id: string, cell: string, value: string): string {
  if (!/^[A-Z]{1,2}[1-9]\d{0,2}$/.test(cell)) throw new Error('Cellule invalide');
  if (!isSafeCellValue(value)) throw new Error('Valeur refusée');
  return `${HEAD}
${DOCK}
$p=${path(id)}
if(Test-Path $p){try{$wb=[Runtime.InteropServices.Marshal]::BindToMoniker($p)}catch{$wb=$null}}
if(-not $wb -or -not $wb.Application.Visible){
 if($wb){$wb.Close($false)}
 Remove-Item $p -Force -ErrorAction SilentlyContinue
 $xl=New-Object -ComObject Excel.Application;$xl.Visible=$true;$xl.UserControl=$true
 $wb=$xl.Workbooks.Add();$wb.SaveAs($p,51)
}
$xl=$wb.Application;Dock ([IntPtr]$xl.Hwnd)
$ws=$wb.Worksheets.Item(1);$ws.Activate();$c=$ws.Range('${cell}');[void]$c.Select()
Start-Sleep -Milliseconds 600
$c.Formula=${decode(value)}
[void]$ws.Columns.Item($c.Column).AutoFit()
'OK'
`;
}

/** Formules courantes seulement : rien qui sorte du classeur (web, liens, programmes). */
export function isSafeCellValue(value: string): boolean {
  if (value.length > 200 || /[\r\n]/.test(value)) return false;
  if (!/^[=+\-@]/.test(value)) return true;
  return !/[|![\]]|WEBSERVICE|FILTERXML|HYPERLINK|CALL|REGISTER|EXEC|RTD|DDE|IMAGE|IMPORT|ENCODEURL/i.test(value);
}

const CAD_COMMANDS = /^_?(LINE|PLINE|CIRCLE|RECTANG|ARC|ELLIPSE|POLYGON|OFFSET|TRIM|EXTEND|MOVE|COPY|ROTATE|SCALE|MIRROR|FILLET|CHAMFER|DIMLINEAR|DIMALIGNED|DIMRADIUS|ZOOM|UNDO|ERASE)$/i;
const CAD_ARG = /^(@?-?\d+(\.\d+)?([,<]-?\d+(\.\d+)?){0,2}|_?(C|D|R|E|L|N|Y|ALL))?$/i;

/** Une seule commande de dessin connue, suivie de nombres, de points ou d'options d'une lettre. */
export function isSafeCadCommand(command: string): boolean {
  if (command.length > 150 || /[^\w @<.,-]/.test(command)) return false;
  const [name, ...args] = command.split(' ');
  return CAD_COMMANDS.test(name!) && args.every((a) => CAD_ARG.test(a));
}

/** Envoie la commande dans le dessin de la leçon (neuf au premier appel). */
export function cadCommandScript(id: string, command: string): string {
  if (!isSafeCadCommand(command)) throw new Error('Commande refusée');
  const mark = `(Join-Path $env:TEMP 'TechAssist-Dessin-${lessonId(id)}.txt')`;
  return `${HEAD}
${DOCK}
try{$acad=[Runtime.InteropServices.Marshal]::GetActiveObject('AutoCAD.Application')}catch{$acad=New-Object -ComObject AutoCAD.Application}
$acad.Visible=$true
for($i=0;$i -lt 60;$i++){try{$n=$acad.Documents.Count;break}catch{Start-Sleep -Seconds 1}}
$mark=${mark};$doc=$null
if(Test-Path $mark){$name=Get-Content $mark;foreach($d in $acad.Documents){if($d.Name -eq $name){$doc=$d}}}
if(-not $doc){$doc=$acad.Documents.Add();Set-Content $mark $doc.Name}
$doc.Activate();Dock ([IntPtr]$acad.HWND)
Start-Sleep -Milliseconds 500
$doc.SendCommand((${decode(command)})+[char]13)
'OK'
`;
}

/** Ouvre un logiciel installé par son nom dans le menu Démarrer (Sage, AutoCAD, etc.). */
export function openAppScript(name: string): string {
  if (!isSafeAppName(name)) throw new Error('Logiciel refusé');
  return `${HEAD}
$name=${decode(name)}
$app=Get-StartApps | Where-Object { $_.Name -like ('*'+[WildcardPattern]::Escape($name)+'*') -and $_.Name -notmatch 'command|powershell|terminal|registre|regedit|désinstall|uninstall' } | Sort-Object { $_.Name.Length } | Select-Object -First 1
if(-not $app){'MISSING';exit}
Start-Process ('shell:AppsFolder\\'+$app.AppID)
Start-Sleep -Seconds 5
'OK'
`;
}

export function isSafeAppName(name: string): boolean {
  return /^[\p{L}\p{N} .+-]{2,40}$/u.test(name) && !/cmd|command|powershell|terminal|regedit|registre|invite/i.test(name);
}
