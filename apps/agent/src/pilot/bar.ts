/**
 * Barre flottante en haut de l'écran, au-dessus des logiciels : le client écrit, Tech Assist répond par écrit.
 * La fenêtre est un PowerShell qui reste ouvert et dialogue en lignes JSON (texte en base64).
 */
import { spawn } from 'node:child_process';
import type { Action, ConversationUi } from '../types.js';

export const BAR_SCRIPT = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
function Send($message) {
  [Console]::Out.WriteLine(($message | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}
function Enc($value) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($value)) }
function Dec($value) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($value)) }

$canvas = [Drawing.ColorTranslator]::FromHtml('#191A1F')
$surface = [Drawing.ColorTranslator]::FromHtml('#282A30')
$lineColor = [Drawing.ColorTranslator]::FromHtml('#626570')
$accent = [Drawing.ColorTranslator]::FromHtml('#BA243B')
$ink = [Drawing.Color]::WhiteSmoke
$font = [Drawing.Font]::new('Segoe UI',10)
$strong = [Drawing.Font]::new('Segoe UI',10,[Drawing.FontStyle]::Bold)
function New-Button($label, $fill, $border) {
  $button = [Windows.Forms.Button]::new()
  $button.Text = $label
  $button.AccessibleName = $label
  $button.FlatStyle = 'Flat'
  $button.UseVisualStyleBackColor = $false
  $button.BackColor = $fill
  $button.ForeColor = $ink
  $button.FlatAppearance.BorderColor = $border
  $button.Font = $strong
  $button.Cursor = [Windows.Forms.Cursors]::Hand
  return $button
}

$form = [Windows.Forms.Form]::new()
$form.Text = 'Tech Assist — NTIC STRATEGY'
$form.TopMost = $true
$form.FormBorderStyle = 'Sizable'
$form.ShowInTaskbar = $true
$form.MaximizeBox = $false
$form.StartPosition = 'Manual'
$form.BackColor = $canvas
$form.ForeColor = $ink
$form.Font = $font
$form.KeyPreview = $true
$area = [Windows.Forms.Screen]::FromPoint([Windows.Forms.Cursor]::Position).WorkingArea
$width = [Math]::Min(420, $area.Width - 24)
$form.ClientSize = [Drawing.Size]::new($width, [Math]::Max(238, $area.Height - 56))
$form.MinimumSize = [Drawing.Size]::new([Math]::Min(360,$width), 220)
$form.Location = [Drawing.Point]::new(($area.Right - $form.Width - 4), ($area.Top + 4))

$layout = [Windows.Forms.TableLayoutPanel]::new()
$layout.Dock = 'Fill'
$layout.Padding = [Windows.Forms.Padding]::new(12,5,12,8)
$layout.ColumnCount = 1
$layout.RowCount = 4
[void]$layout.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Percent',100))
foreach ($height in @(40,0,0,40)) {
  [void]$layout.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute',$height))
}
$layout.RowStyles[1].SizeType = 'Percent'
$layout.RowStyles[1].Height = 100
$form.Controls.Add($layout)

$header = [Windows.Forms.Panel]::new()
$header.Dock = 'Fill'
$state = [Windows.Forms.Label]::new()
$state.Dock = 'Fill'
$state.TextAlign = 'MiddleLeft'
$state.Font = [Drawing.Font]::new('Segoe UI',12,[Drawing.FontStyle]::Bold)
$stop = New-Button 'Arrêter' $canvas $lineColor
$stop.Name = 'stopAction'
$stop.Dock = 'Right'
$stop.Width = 88
$header.Controls.Add($state)
$header.Controls.Add($stop)
$layout.Controls.Add($header,0,0)

$transcriptPanel = [Windows.Forms.Panel]::new()
$transcriptPanel.Dock = 'Fill'
$transcriptPanel.Padding = [Windows.Forms.Padding]::new(10,5,6,5)
$transcriptPanel.BackColor = $surface
$log = [Windows.Forms.RichTextBox]::new()
$log.AccessibleName = 'Conversation TechAssist'
$log.Dock = 'Fill'
$log.ReadOnly = $true
$log.DetectUrls = $false
$log.BackColor = $surface
$log.ForeColor = $ink
$log.BorderStyle = 'None'
$log.ScrollBars = 'Vertical'
$transcriptPanel.Controls.Add($log)
$layout.Controls.Add($transcriptPanel,0,1)
function Add-Message($value) {
  $log.AppendText($value.TrimEnd() + [Environment]::NewLine)
  $log.SelectionStart = $log.TextLength
  $log.ScrollToCaret()
}

$choices = [Windows.Forms.FlowLayoutPanel]::new()
$choices.Dock = 'Fill'
$choices.AutoScroll = $true
$choices.WrapContents = $true
$choices.Margin = [Windows.Forms.Padding]::new(0,2,0,0)
$layout.Controls.Add($choices,0,2)

$composer = [Windows.Forms.TableLayoutPanel]::new()
$composer.Dock = 'Fill'
$composer.Margin = [Windows.Forms.Padding]::new(0,3,0,0)
$composer.ColumnCount = 2
[void]$composer.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Percent',100))
[void]$composer.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Absolute',100))
$box = [Windows.Forms.TextBox]::new()
$box.Name = 'messageInput'
$box.AccessibleName = 'Votre message'
$box.MaxLength = 1000
$box.Anchor = 'Left, Right'
$box.Font = [Drawing.Font]::new('Segoe UI',11)
$go = New-Button 'Envoyer' $accent $accent
$go.Name = 'sendMessage'
$go.Dock = 'Fill'
$composer.Controls.Add($box,0,0)
$composer.Controls.Add($go,1,0)
$layout.Controls.Add($composer,0,3)

function Set-State($mode) {
  $picking = $mode -eq 'choose'
  $layout.SuspendLayout()
  $choices.Visible = $picking
  if ($picking) {
    $layout.RowStyles[2].Height = 76
    $layout.RowStyles[3].Height = 0
    $composer.Visible = $false
    $form.AcceptButton = $null
  } else {
    $layout.RowStyles[2].Height = 0
    $layout.RowStyles[3].Height = 40
    $composer.Visible = $true
    $form.AcceptButton = $go
  }
  $state.Text = switch ($mode) {
    'ask' { 'Votre demande' }
    'choose' { 'Choisissez une option' }
    'busy' { 'Assistance en cours' }
    'stopping' { 'Arrêt demandé' }
  }
  $stop.Enabled = $mode -eq 'choose' -or $mode -eq 'busy'
  $box.Enabled = $mode -ne 'stopping'
  $go.Enabled = $box.Enabled -and $box.Text.Trim().Length -gt 0
  $layout.ResumeLayout($true)
}
function Clear-Choices {
  while ($choices.Controls.Count) { $choices.Controls[0].Dispose() }
}
function Show-Choices($options) {
  Clear-Choices
  Set-State 'choose'
  foreach ($option in $options) {
    $button = New-Button (Dec $option) $surface $lineColor
    $button.AutoSize = $true
    $button.AutoSizeMode = 'GrowAndShrink'
    $button.MinimumSize = [Drawing.Size]::new(0,30)
    $button.MaximumSize = [Drawing.Size]::new([Math]::Max(120,$choices.ClientSize.Width - 24),0)
    $button.Padding = [Windows.Forms.Padding]::new(8,0,8,0)
    $button.Tag = $choices.Controls.Count
    $button.Name = 'option' + $button.Tag
    $button.Add_Click({ param($sender,$eventArgs)
      $index = [int]$sender.Tag
      Add-Message ('Vous : ' + $sender.Text)
      Set-State 'busy'
      Clear-Choices
      Send @{type='pick';index=$index}
    })
    $choices.Controls.Add($button)
  }
  if ($form.ContainsFocus -and $choices.Controls.Count) { [void]$choices.Controls[0].Focus() }
}
$box.Add_TextChanged({ $go.Enabled = $box.Enabled -and $box.Text.Trim().Length -gt 0 })
$go.Add_Click({
  $value = $box.Text.Trim()
  if ($value) {
    Add-Message ('Vous : ' + $value)
    $box.Clear()
    Set-State 'busy'
    Send @{type='text';data=(Enc $value)}
  }
})
$stop.Add_Click({
  Set-State 'stopping'
  Clear-Choices
  Send @{type='stop'}
})
$form.Add_KeyDown({ param($sender,$eventArgs)
  if ($eventArgs.KeyCode -eq 'Escape' -and $stop.Enabled) {
    $eventArgs.SuppressKeyPress = $true
    $stop.PerformClick()
  }
})

# Le thread WinForms ne doit jamais attendre une ligne de l'agent.
Add-Type -TypeDefinition @'
using System;
using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Threading;
public static class TechAssistWindow {
    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hwnd, int command);
    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hwnd);
}
public static class TechAssistInput {
    public static readonly ConcurrentQueue<string> Lines = new ConcurrentQueue<string>();
    public static volatile bool Ended;
    public static void Start() {
        var thread = new Thread(() => {
            try {
                string line;
                while ((line = Console.In.ReadLine()) != null) Lines.Enqueue(line);
            } catch (System.IO.IOException) {
                // The agent closed its pipe.
            } finally {
                Ended = true;
            }
        });
        thread.IsBackground = true;
        thread.Start();
    }
}
'@
$timer = [Windows.Forms.Timer]::new()
$timer.Interval = 60
$script:firstTick = $true
$timer.Add_Tick({
  if ($script:firstTick) {
    $script:firstTick = $false
    # Windows peut appliquer le démarrage masqué de la console à la première fenêtre WinForms.
    [void][TechAssistWindow]::ShowWindow($form.Handle,9)
    if (![TechAssistWindow]::IsWindowVisible($form.Handle)) { [void][TechAssistWindow]::ShowWindow($form.Handle,1) }
    $form.Activate()
    [void]$box.Focus()
  }
  [string]$line = ''
  while ([TechAssistInput]::Lines.TryDequeue([ref]$line)) {
    $message = $line | ConvertFrom-Json
    switch ($message.type) {
      'info' { Add-Message (Dec $message.data) }
      'ask' {
        Clear-Choices
        Set-State 'ask'
        Add-Message (Dec $message.data)
        if ($form.ContainsFocus) { [void]$box.Focus() }
      }
      'choose' { Add-Message (Dec $message.data); Show-Choices $message.options }
    }
  }
  if ([TechAssistInput]::Ended -and [TechAssistInput]::Lines.IsEmpty) { $form.Close() }
})
Set-State 'ask'
[TechAssistInput]::Start()
$timer.Start()
[Windows.Forms.Application]::Run($form)
$timer.Dispose()
Send @{type='closed'}
`;

export interface BarProcess {
  send(line: string): void;
  onLine(listener: (line: string) => void): void;
  onExit(listener: () => void): void;
  close(): void;
}

export function launchBar(): BarProcess {
  const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand', Buffer.from(BAR_SCRIPT, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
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
    return new Promise((resolve) => {
      this.waitingText = resolve;
      this.send({ type: 'ask', data: b64(prompt) });
    });
  }

  choose(question: string, options: string[]): Promise<number | null> {
    if (this.stopRequested()) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.waitingPick = resolve;
      this.send({ type: 'choose', data: b64(question), options: options.map(b64) });
    });
  }

  async confirmAction(action: Action) {
    return (await this.choose(`${action.title} — ${action.explanation}`, ['Oui', 'Non'])) === 0;
  }

  async confirmFixed(question: string) {
    return (await this.choose(question, ['Oui', 'Non'])) === 0;
  }

  stopRequested() {
    return this.closed || this.stopFlag;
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
