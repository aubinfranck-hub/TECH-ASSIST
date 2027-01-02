/**
 * Lecture et pilotage de l'écran (Windows UI Automation). Tous les scripts sont écrits ici ; les seules
 * valeurs insérées sont des nombres, des identifiants contrôlés et du texte en base64.
 */
import type { CommandRunner } from '../types.js';

export interface ScreenElement {
  id: number;
  type: string;
  name: string;
  /** Identifiant UI Automation, pour retrouver l'élément. */
  rid: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Snapshot {
  hwnd: number;
  title: string;
  process: string;
  elements: ScreenElement[];
}

const HEADER = `$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,UIAutomationClientsideProviders
# Sans ces traducteurs, les menus et boutons des logiciels Windows classiques restent invisibles.
# L'enregistrement échoue s'il est appelé directement par PowerShell : il passe par une petite classe compilée.
try{Add-Type -ReferencedAssemblies @(@('System.Windows.Automation.ClientSettings','System.Windows.Automation.ControlType'|%{([type]$_).Assembly.Location})+[Reflection.Assembly]::LoadWithPartialName('UIAutomationClientsideProviders').Location) -TypeDefinition 'public static class TaUia{public static void Load(){System.Windows.Automation.ClientSettings.RegisterClientSideProviders(UIAutomationClientsideProviders.UIAutomationClientSideProviders.ClientSideProviderDescriptionTable);}}'
[TaUia]::Load()}catch{$script:err="traducteurs : "+$_.Exception.Message}
Add-Type @'
using System;using System.Text;using System.Runtime.InteropServices;
public static class TaWin{
 public delegate bool P(IntPtr h,IntPtr l);
 [DllImport("user32.dll")]public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")]public static extern bool EnumWindows(P p,IntPtr l);
 [DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,int d,IntPtr e);
 [DllImport("user32.dll")]public static extern short GetAsyncKeyState(int k);
}
'@
[void][TaWin]::SetProcessDPIAware()
$AE=[System.Windows.Automation.AutomationElement]
`;

/** Première fenêtre visible qui n'est pas celle de Tech Assist, et ses éléments cliquables. */
export const SNAPSHOT_SCRIPT = `${HEADER}
$script:found=$null
[void][TaWin]::EnumWindows({param($h,$l)
 if(-not [TaWin]::IsWindowVisible($h) -or [TaWin]::IsIconic($h)){return $true}
 $s=New-Object Text.StringBuilder 300;[void][TaWin]::GetWindowText($h,$s,300);$t=$s.ToString()
 if(-not $t -or $t -eq 'Program Manager' -or $t -like 'Tech Assist*'){return $true}
 $script:found=@{h=$h;t=$t};return $false},[IntPtr]::Zero)
if(-not $script:found){'{"hwnd":0,"title":"","process":"","elements":[]}';exit}
$procId=0;[void][TaWin]::GetWindowThreadProcessId($script:found.h,[ref]$procId)
$proc=(Get-Process -Id $procId -ErrorAction SilentlyContinue).ProcessName
$types='Button','MenuItem','TabItem','CheckBox','RadioButton','ComboBox','Edit','SplitButton','Hyperlink','ListItem','TreeItem'
$root=$AE::FromHandle($script:found.h)
$all=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
$list=New-Object Collections.ArrayList
foreach($e in $all){
 if($list.Count -ge 120){break}
 try{
  $c=$e.Current;$type=$c.ControlType.ProgrammaticName -replace '^ControlType\\.',''
  if($types -notcontains $type -or $c.IsOffscreen -or -not $c.IsEnabled -or $c.IsPassword){continue}
  $r=$c.BoundingRectangle;if($r.IsEmpty -or $r.Width -lt 4){continue}
  $n=[string]$c.Name;if(-not $n){continue};if($n.Length -gt 60){$n=$n.Substring(0,60)}
  [void]$list.Add(@{id=$list.Count+1;type=$type;name=$n;rid=($e.GetRuntimeId() -join '.');x=[int]$r.X;y=[int]$r.Y;w=[int]$r.Width;h=[int]$r.Height})
 }catch{$script:err=$_.Exception.Message}
}
@{total=@($all).Count;error=[string]$script:err;seen=(@($all|%{$_.Current.ControlType.ProgrammaticName+':'+$_.Current.ClassName+':'+$_.Current.Name}|select -First 20) -join ' / ');hwnd=[int64]$script:found.h;title=$script:found.t;process=[string]$proc;elements=@($list)}|ConvertTo-Json -Depth 4 -Compress
`;

const int = (n: number) => {
  if (!Number.isSafeInteger(n)) throw new Error('Nombre invalide');
  return String(n);
};
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const decode = (s: string) => `[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(s)}'))`;

/** Clic (ou saisie) sur l'élément désigné, dans la fenêtre lue juste avant. */
export function actScript(hwnd: number, element: ScreenElement, text?: string): string {
  if (!/^-?\d+(\.-?\d+)*$/.test(element.rid)) throw new Error('Identifiant invalide');
  return `${HEADER}
$h=[IntPtr]${int(hwnd)}
[void][TaWin]::SetForegroundWindow($h);Start-Sleep -Milliseconds 300
$root=$AE::FromHandle($h)
$el=$null
foreach($e in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){
 if(($e.GetRuntimeId() -join '.') -eq '${element.rid}'){$el=$e;break}}
if(-not $el -or $el.Current.IsPassword){'MISSING';exit}
$p=$null
${
  text === undefined
    ? `if($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$p)){$p.Invoke()}
elseif($el.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern,[ref]$p)){$p.Select()}
elseif($el.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern,[ref]$p)){$p.Toggle()}
else{$r=$el.Current.BoundingRectangle
 [void][TaWin]::SetCursorPos([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))
 [TaWin]::mouse_event(2,0,0,0,[IntPtr]::Zero);[TaWin]::mouse_event(4,0,0,0,[IntPtr]::Zero)}`
    : `if($el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$p)){$p.SetValue(${decode(text)})}else{'MISSING';exit}`
}
'OK'
`;
}

/**
 * Encadre l'élément et affiche la consigne par-dessus l'écran. La fenêtre laisse passer les clics et se
 * ferme dès que le client clique dans le cadre (CLICKED) ou après le délai (TIMEOUT).
 */
export function highlightScript(hwnd: number, element: ScreenElement, message: string, seconds = 40): string {
  const [x, y, w, h] = [element.x, element.y, element.w, element.h].map(int);
  return `${HEADER}
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
using System.Windows.Forms;
public class TaOverlay:Form{
 protected override bool ShowWithoutActivation{get{return true;}}
 protected override CreateParams CreateParams{get{var c=base.CreateParams;c.ExStyle|=0x80000|0x20|0x8000000|0x80;return c;}}
}
'@
$x=${x};$y=${y};$w=${w};$h=${h}
[void][TaWin]::SetForegroundWindow([IntPtr]${int(hwnd)})
function New-Layer($bx,$by,$bw,$bh,$color){$f=New-Object TaOverlay;$f.FormBorderStyle='None';$f.StartPosition='Manual';$f.TopMost=$true;$f.ShowInTaskbar=$false
 $f.BackColor=$color;$f.Bounds=New-Object Drawing.Rectangle($bx,$by,$bw,$bh);return $f}
$red=[Drawing.Color]::FromArgb(230,40,40)
# Cercle autour du bouton et flèche qui le désigne.
$pw=[int]($w*1.5)+40;$ph=[int]($h*1.5)+40
$ring=New-Layer ($x+[int]($w/2)-[int]($pw/2)) ($y+[int]($h/2)-[int]($ph/2)) $pw $ph ([Drawing.Color]::Magenta)
$ring.TransparencyKey=[Drawing.Color]::Magenta
$ring.Add_Paint({param($s,$e)
 $pen=New-Object Drawing.Pen($red,5);$e.Graphics.DrawEllipse($pen,4,4,$s.Width-9,$s.Height-9)
 $pen.Width=7;$pen.EndCap=[Drawing.Drawing2D.LineCap]::ArrowAnchor
 $e.Graphics.DrawLine($pen,$s.Width-2,$s.Height-2,[int]($s.Width*0.82),[int]($s.Height*0.82));$pen.Dispose()})
$layers=@($ring)
$screen=[Windows.Forms.Screen]::FromPoint((New-Object Drawing.Point($x,$y))).WorkingArea
$bx=[Math]::Max($screen.Left,[Math]::Min($x,$screen.Right-430));$by=$y+$h+14
if($by+110 -gt $screen.Bottom){$by=$y-124}
$bubble=New-Layer $bx $by 420 110 ([Drawing.Color]::FromArgb(19,29,44))
$label=New-Object Windows.Forms.Label;$label.Dock='Fill';$label.Padding=New-Object Windows.Forms.Padding(12)
$label.ForeColor=[Drawing.Color]::White;$label.Font=New-Object Drawing.Font('Segoe UI',11);$label.Text=${decode(message)}
$bubble.Controls.Add($label);$layers+=$bubble
foreach($f in $layers){$f.Show()}
$end=(Get-Date).AddSeconds(${int(seconds)});$result='TIMEOUT'
[void][TaWin]::GetAsyncKeyState(1);[void][TaWin]::GetAsyncKeyState(27)
while((Get-Date) -lt $end){
 [Windows.Forms.Application]::DoEvents()
 if([TaWin]::GetAsyncKeyState(1) -band 0x8000){$m=[Windows.Forms.Cursor]::Position
  if($m.X -ge $x -and $m.X -le $x+$w -and $m.Y -ge $y -and $m.Y -le $y+$h){$result='CLICKED';break}}
 if([TaWin]::GetAsyncKeyState(27) -band 0x8000){$result='STOP';break}
 Start-Sleep -Milliseconds 40
}
foreach($f in $layers){$f.Close()}
$result
`;
}

/** Molette au centre de la fenêtre. */
export function scrollScript(hwnd: number, direction: 'up' | 'down'): string {
  return `${HEADER}
$h=[IntPtr]${int(hwnd)}
[void][TaWin]::SetForegroundWindow($h);Start-Sleep -Milliseconds 300
$r=$AE::FromHandle($h).Current.BoundingRectangle
[void][TaWin]::SetCursorPos([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))
[TaWin]::mouse_event(0x800,0,0,${direction === 'up' ? 480 : -480},[IntPtr]::Zero)
'OK'
`;
}

/** Raccourcis autorisés : liste fermée, la même que côté serveur. */
export const KEYS: Record<string, string> = {
  enter: '{ENTER}', tab: '{TAB}', escape: '{ESC}', 'ctrl+a': '^a', 'ctrl+c': '^c', 'ctrl+v': '^v', 'ctrl+z': '^z', 'ctrl+s': '^s', 'ctrl+p': '^p', 'ctrl+f': '^f', 'alt+left': '%{LEFT}',
};

export function keyScript(hwnd: number, key: string): string {
  if (!Object.hasOwn(KEYS, key)) throw new Error('Raccourci inconnu');
  return `${HEADER}
Add-Type -AssemblyName System.Windows.Forms
[void][TaWin]::SetForegroundWindow([IntPtr]${int(hwnd)});Start-Sleep -Milliseconds 300
[System.Windows.Forms.SendKeys]::SendWait('${KEYS[key]}')
'OK'
`;
}

/** Image de la seule fenêtre pilotée, réduite à 1280 px, champs jamais enregistrés sur le disque. */
export function captureScript(hwnd: number): string {
  return `${HEADER}
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$h=[IntPtr]${int(hwnd)}
[void][TaWin]::SetForegroundWindow($h);Start-Sleep -Milliseconds 300
$r=$AE::FromHandle($h).Current.BoundingRectangle
$area=[Drawing.Rectangle]::Intersect((New-Object Drawing.Rectangle([int]$r.X,[int]$r.Y,[int]$r.Width,[int]$r.Height)),[Windows.Forms.SystemInformation]::VirtualScreen)
if($area.Width -lt 50 -or $area.Height -lt 50){'';exit}
$bm=New-Object Drawing.Bitmap($area.Width,$area.Height);$g=[Drawing.Graphics]::FromImage($bm)
$g.CopyFromScreen($area.Location,[Drawing.Point]::Empty,$area.Size);$g.Dispose()
if($bm.Width -gt 1280){$small=New-Object Drawing.Bitmap($bm,1280,[int]($bm.Height*1280/$bm.Width));$bm.Dispose();$bm=$small}
$ms=New-Object IO.MemoryStream;$bm.Save($ms,[Drawing.Imaging.ImageFormat]::Jpeg);$bm.Dispose()
[Convert]::ToBase64String($ms.ToArray())
`;
}

/** Destinations ouvrables : liste fermée, la même que côté serveur. */
export const OPEN_TARGETS: Record<string, string> = {
  sound: 'ms-settings:sound', network: 'ms-settings:network', bluetooth: 'ms-settings:bluetooth', display: 'ms-settings:display',
  printers: 'ms-settings:printers', apps: 'ms-settings:appsfeatures', update: 'ms-settings:windowsupdate', storage: 'ms-settings:storagesense',
  startup: 'ms-settings:startupapps', mail: 'ms-settings:emailandaccounts', controlpanel: 'control.exe', explorer: 'explorer.exe',
  notepad: 'notepad.exe', word: 'winword.exe', excel: 'excel.exe', outlook: 'outlook.exe', browser: 'https://www.google.com',
};

export function openScript(target: string): string {
  const path = OPEN_TARGETS[target];
  if (!path || !Object.hasOwn(OPEN_TARGETS, target)) throw new Error('Destination inconnue');
  return `$ErrorActionPreference='Stop'\nStart-Process '${path}'\nStart-Sleep -Seconds 2\n'OK'`;
}

export async function readScreen(runner: CommandRunner): Promise<Snapshot | null> {
  const res = await runner.runPowerShell(SNAPSHOT_SCRIPT, { timeoutMs: 45_000 });
  if (res.exitCode !== 0) return null;
  try {
    const data = JSON.parse(res.stdout.trim()) as Snapshot;
    return { ...data, elements: Array.isArray(data.elements) ? data.elements : [] };
  } catch {
    return null;
  }
}
