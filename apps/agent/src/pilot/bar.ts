/**
 * Panneau à droite de l'écran, au-dessus des logiciels : le client écrit, Tech Assist répond par écrit.
 * La fenêtre est un PowerShell qui reste ouvert et dialogue en lignes JSON (texte en base64).
 */
import { spawn } from 'node:child_process';
import type { Action, ConversationUi } from '../types.js';

export const BAR_SCRIPT = `$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
function Send($o){[Console]::Out.WriteLine(($o|ConvertTo-Json -Compress));[Console]::Out.Flush()}
function Enc($s){[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s))}
function Dec($s){[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($s))}
$white=[Drawing.Color]::White
$f=New-Object Windows.Forms.Form;$f.Text='Tech Assist barre';$f.TopMost=$true;$f.FormBorderStyle='FixedToolWindow';$f.StartPosition='Manual'
$f.BackColor=[Drawing.Color]::FromArgb(19,29,44);$f.ForeColor=$white;$f.Font=New-Object Drawing.Font('Segoe UI',10)
$a=[Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$w=380;$h=$a.Height-40;$f.ClientSize=New-Object Drawing.Size($w,$h);$f.Location=New-Object Drawing.Point(($a.Right-$w-16),$a.Top)
$log=New-Object Windows.Forms.TextBox;$log.Multiline=$true;$log.ReadOnly=$true;$log.ScrollBars='Vertical';$log.SetBounds(10,8,($w-20),($h-180))
$log.BackColor=$f.BackColor;$log.ForeColor=$white;$log.BorderStyle='None';$log.Font=New-Object Drawing.Font('Segoe UI',11)
$buttons=New-Object Windows.Forms.FlowLayoutPanel;$buttons.SetBounds(8,($h-166),($w-16),90);$buttons.AutoScroll=$true
$box=New-Object Windows.Forms.TextBox;$box.SetBounds(10,($h-70),($w-20),28)
$go=New-Object Windows.Forms.Button;$go.Text='Envoyer';$go.SetBounds(($w-182),($h-38),80,30);$go.FlatStyle='Flat'
$stop=New-Object Windows.Forms.Button;$stop.Text='Stop';$stop.SetBounds(($w-94),($h-38),80,30);$stop.FlatStyle='Flat';$stop.BackColor=[Drawing.Color]::FromArgb(150,40,40)
$f.Controls.AddRange(@($log,$buttons,$box,$go,$stop));$f.AcceptButton=$go
$go.Add_Click({if($box.Text.Trim()){$log.AppendText('Vous : '+$box.Text+[Environment]::NewLine);Send @{type='text';data=(Enc $box.Text)};$box.Clear()}})
$stop.Add_Click({$buttons.Controls.Clear();Send @{type='stop'}})
$script:read=[Console]::In.ReadLineAsync()
$t=New-Object Windows.Forms.Timer;$t.Interval=60
$t.Add_Tick({
 while($script:read.IsCompleted){
  $line=$script:read.Result
  if($null -eq $line){$f.Close();return}
  $script:read=[Console]::In.ReadLineAsync()
  $m=$line|ConvertFrom-Json
  if($m.type -eq 'info'){$log.AppendText((Dec $m.data).Replace([string][char]10,[Environment]::NewLine)+[Environment]::NewLine+[Environment]::NewLine)}
  if($m.type -eq 'choose'){
   $log.AppendText((Dec $m.data)+[Environment]::NewLine);$buttons.Controls.Clear();$i=0
   foreach($o in $m.options){$b=New-Object Windows.Forms.Button;$b.Text=(Dec $o);$b.AutoSize=$true;$b.FlatStyle='Flat';$b.Tag=$i;$i++
    $b.Add_Click({param($s,$e) $n=[int]$s.Tag;$buttons.Controls.Clear();Send @{type='pick';index=$n}});$buttons.Controls.Add($b)}
  }
 }
})
$t.Start();$f.Add_Shown({$box.Focus()})
[Windows.Forms.Application]::Run($f)
Send @{type='closed'}
`;

export interface BarProcess {
  send(line: string): void;
  onLine(listener: (line: string) => void): void;
  onExit(listener: () => void): void;
  close(): void;
}

export function launchBar(): BarProcess {
  const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand', Buffer.from(BAR_SCRIPT, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let buffer = '';
  let line: (l: string) => void = () => undefined;
  let exit: () => void = () => undefined;
  child.stdout!.setEncoding('utf8');
  child.stdout!.on('data', (chunk: string) => {
    buffer += chunk;
    const parts = buffer.split('\n');
    buffer = parts.pop()!;
    for (const part of parts) line(part.trim());
  });
  child.on('error', () => exit());
  child.on('close', () => exit());
  child.stdin!.on('error', () => undefined);
  return {
    send: (l) => void child.stdin!.write(`${l}\n`),
    onLine: (listener) => (line = listener),
    onExit: (listener) => (exit = listener),
    close: () => void child.stdin!.end(),
  };
}

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');

export class BarUi implements ConversationUi {
  private closed = false;
  private stopFlag = false;
  private correction: string | null = null;
  private waitingText: ((v: string | null) => void) | null = null;
  private waitingPick: ((v: number | null) => void) | null = null;

  constructor(private readonly bar: BarProcess = launchBar()) {
    bar.onLine((raw) => this.receive(raw));
    bar.onExit(() => this.shut());
  }

  private receive(raw: string) {
    let m: { type?: string; data?: string; index?: number };
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (m.type === 'closed') this.shut();
    if (m.type === 'stop') {
      this.stopFlag = true;
      this.answerPick(null);
    }
    if (m.type === 'pick') this.answerPick(typeof m.index === 'number' ? m.index : null);
    if (m.type === 'text' && m.data) {
      const text = Buffer.from(m.data, 'base64').toString('utf8').slice(0, 1000);
      if (this.waitingText) {
        const done = this.waitingText;
        this.waitingText = null;
        done(text);
      } else this.correction = text.slice(0, 100);
    }
  }

  private answerPick(value: number | null) {
    const done = this.waitingPick;
    this.waitingPick = null;
    done?.(value);
  }

  private shut() {
    this.closed = true;
    this.answerPick(null);
    this.waitingText?.(null);
    this.waitingText = null;
  }

  private send(message: object) {
    if (!this.closed) this.bar.send(JSON.stringify(message));
  }

  info(message: string) {
    this.send({ type: 'info', data: b64(message) });
  }

  ask(prompt: string): Promise<string | null> {
    if (this.closed) return Promise.resolve(null);
    // Nouvelle demande : le « Stop » et les précisions précédentes ne comptent plus.
    this.stopFlag = false;
    this.correction = null;
    this.info(prompt);
    return new Promise((resolve) => (this.waitingText = resolve));
  }

  choose(question: string, options: string[]): Promise<number | null> {
    if (this.closed) return Promise.resolve(null);
    this.send({ type: 'choose', data: b64(question), options: options.map(b64) });
    return new Promise((resolve) => (this.waitingPick = resolve));
  }

  async confirmAction(action: Action) {
    return (await this.choose(`${action.title} — ${action.explanation}`, ['Oui', 'Non'])) === 0;
  }

  async confirmFixed(question: string) {
    return (await this.choose(question, ['Oui', 'Non'])) === 0;
  }

  stopRequested() {
    return this.stopFlag;
  }

  takeCorrection() {
    const text = this.correction;
    this.correction = null;
    return text;
  }

  wasHandedOff() {
    return false;
  }

  close() {
    this.bar.close();
  }
}
