import type { Action, ActionResult, CommandRunner, Diagnosis, Skill } from '../types.js';
import { asArray, extractJson, guarded, readScript, runScript } from './common.js';

/** États normalisés d'un périphérique audio (mêmes valeurs que DEVICE_STATE_* de l'API MMDevice). */
const ACTIVE = 1;
const DISABLED = 2;
const NOT_PRESENT = 4;
const UNPLUGGED = 8;

/**
 * Le registre (HKLM\...\MMDevices\Audio\...\DeviceState) n'utilise pas ces constantes :
 * actif = 0x1, désactivé = 0x10000001, débranché = 0x08000001, absent = 0x04000001.
 * On convertit vers les états normalisés, et on accepte aussi les valeurs de l'API (1, 2, 4, 8).
 */
export function normalizeDeviceState(raw: number): number {
  const value = raw >>> 0;
  const high = value >>> 24;
  if (high & 0x10) return DISABLED;
  if (high & 0x08) return UNPLUGGED;
  if (high & 0x04) return NOT_PRESENT;
  return value & 0xf;
}

const VOLUME_FLOOR = 0.05; // en dessous, on considère le son inaudible
const VOLUME_TARGET = 0.5;
const AUDIO_SERVICES = ['AudioEndpointBuilder', 'Audiosrv'] as const;

/** Identifiant de périphérique (GUID entre accolades) : validé avant d'entrer dans un script. */
const GUID_PATTERN = /^\{[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\}$/;

export interface AudioEndpoint {
  flow: 'Render' | 'Capture';
  guid: string;
  state: number;
  name: string;
}

export interface SoundFacts {
  services: { name: string; status: string }[];
  endpoints: AudioEndpoint[];
  /** Volume principal du périphérique par défaut (0 à 1), null si illisible. */
  volume: number | null;
  muted: boolean | null;
  admin: boolean | null;
  /** false si l'inventaire des sorties n'a pas pu être lu intégralement. */
  renderRead?: boolean;
}

/** Contrôle du volume / de la sourdine via l'API Core Audio de Windows (COM). */
const VOLUME_CS = String.raw`
using System;
using System.Runtime.InteropServices;
[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  [PreserveSig] int RegisterControlChangeNotify(IntPtr callback);
  [PreserveSig] int UnregisterControlChangeNotify(IntPtr callback);
  [PreserveSig] int GetChannelCount(out uint count);
  [PreserveSig] int SetMasterVolumeLevel(float level, IntPtr context);
  [PreserveSig] int SetMasterVolumeLevelScalar(float level, IntPtr context);
  [PreserveSig] int GetMasterVolumeLevel(out float level);
  [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
  [PreserveSig] int SetChannelVolumeLevel(uint channel, float level, IntPtr context);
  [PreserveSig] int SetChannelVolumeLevelScalar(uint channel, float level, IntPtr context);
  [PreserveSig] int GetChannelVolumeLevel(uint channel, out float level);
  [PreserveSig] int GetChannelVolumeLevelScalar(uint channel, out float level);
  [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr context);
  [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  [PreserveSig] int Activate(ref Guid id, uint clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.Interface)] out IAudioEndpointVolume aev);
}
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  [PreserveSig] int EnumAudioEndpoints(int dataFlow, uint stateMask, out IntPtr devices);
  [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }
public class TaAudioState {
  public readonly float Volume;
  public readonly bool Muted;
  public TaAudioState(float volume, bool muted) { Volume = volume; Muted = muted; }
}
public class TaAudio {
  static IAudioEndpointVolume Vol() {
    var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorComObject();
    IMMDevice dev = null;
    Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0, 1, out dev));
    if (dev == null) throw new InvalidOperationException("Sortie audio par défaut indisponible.");
    IAudioEndpointVolume epv = null;
    var epvid = typeof(IAudioEndpointVolume).GUID;
    Marshal.ThrowExceptionForHR(dev.Activate(ref epvid, 23, IntPtr.Zero, out epv));
    if (epv == null) throw new InvalidOperationException("Contrôle du volume indisponible.");
    return epv;
  }
  public static TaAudioState ReadState() {
    var epv = Vol();
    float v;
    bool m;
    Marshal.ThrowExceptionForHR(epv.GetMasterVolumeLevelScalar(out v));
    Marshal.ThrowExceptionForHR(epv.GetMute(out m));
    if (float.IsNaN(v) || float.IsInfinity(v) || v < 0 || v > 1)
      throw new InvalidOperationException("Volume audio hors bornes.");
    return new TaAudioState(v, m);
  }
  public static float Volume {
    get { return ReadState().Volume; }
    set { Marshal.ThrowExceptionForHR(Vol().SetMasterVolumeLevelScalar(value, IntPtr.Zero)); }
  }
  public static bool Mute {
    get { return ReadState().Muted; }
    set { Marshal.ThrowExceptionForHR(Vol().SetMute(value, IntPtr.Zero)); }
  }
}
`;

/**
 * Activation d'un périphérique désactivé (IPolicyConfig, interface Windows non
 * documentée mais utilisée par de nombreux outils). NON VALIDÉ sur une vraie
 * machine : voir `verified: false` sur l'action.
 */
const POLICY_CS = String.raw`
using System;
using System.Runtime.InteropServices;
[Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPolicyConfig {
  [PreserveSig] int GetMixFormat([MarshalAs(UnmanagedType.LPWStr)] string n, IntPtr f);
  [PreserveSig] int GetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string n, int d, IntPtr f);
  [PreserveSig] int ResetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string n);
  [PreserveSig] int SetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string n, IntPtr a, IntPtr b);
  [PreserveSig] int GetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string n, int d, IntPtr a, IntPtr b);
  [PreserveSig] int SetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string n, IntPtr a);
  [PreserveSig] int GetShareMode([MarshalAs(UnmanagedType.LPWStr)] string n, IntPtr m);
  [PreserveSig] int SetShareMode([MarshalAs(UnmanagedType.LPWStr)] string n, IntPtr m);
  [PreserveSig] int GetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string n, int fx, IntPtr k, IntPtr v);
  [PreserveSig] int SetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string n, int fx, IntPtr k, IntPtr v);
  [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string n, int role);
  [PreserveSig] int SetEndpointVisibility([MarshalAs(UnmanagedType.LPWStr)] string n, int visible);
}
[ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] class PolicyConfigClient { }
public class TaPolicy {
  public static int SetVisible(string id, bool visible) {
    var p = (IPolicyConfig)new PolicyConfigClient();
    return p.SetEndpointVisibility(id, visible ? 1 : 0);
  }
}
`;

/** Lecture seule : services, périphériques (registre MMDevices), volume, sourdine, droits. */
export const COLLECT_SCRIPT = guarded(String.raw`
# Toute exception COM invalide la paire volume/sourdine. Ne jamais convertir
# $null en double ou booléen : PowerShell produirait 0 et false.
$ErrorActionPreference = 'Stop'
$svc = @(foreach ($serviceName in 'Audiosrv','AudioEndpointBuilder') {
  try {
    $service = Get-Service -Name $serviceName -ErrorAction Stop
    [pscustomobject]@{ name = $serviceName; status = [string]$service.Status }
  } catch { [pscustomobject]@{ name = $serviceName; status = 'Unknown' } }
})
$base = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio'
$renderRead = $true
$eps = @(foreach ($flow in 'Render','Capture') {
  try {
    Get-ChildItem -Path "$base\$flow" -ErrorAction Stop | ForEach-Object {
      $state = (Get-ItemProperty -Path $_.PSPath -ErrorAction Stop).DeviceState
      if ($null -eq $state) { throw 'État périphérique audio illisible.' }
      $name = ''
      try {
        $props = Get-ItemProperty -Path "$($_.PSPath)\Properties" -ErrorAction Stop
        $name = [string]$props.'{a45c254e-df1c-4efd-8020-67d146a850e0},2'
        if (-not $name) { $name = [string]$props.'{b3f8fa53-0004-438e-9003-51a46e139bfc},6' }
      } catch { }
      [pscustomobject]@{ flow = $flow; guid = $_.PSChildName; state = [int]$state; name = $name }
    }
  } catch { if ($flow -eq 'Render') { $renderRead = $false } }
})
$vol = $null
$mute = $null
$audioRead = $false
$code = @'
${VOLUME_CS}
'@
try {
  Add-Type -TypeDefinition $code -ErrorAction Stop
  $read = [TaAudio]::ReadState()
  if ($null -eq $read -or $null -eq $read.Volume -or ($read.Muted -isnot [bool])) { throw 'Lecture audio incomplète.' }
  $vol = $read.Volume
  $mute = $read.Muted
  $audioRead = $true
} catch {
  $vol = $null
  $mute = $null
  $audioRead = $false
}
$admin = $null
try { $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) } catch { }
[pscustomobject]@{ services = $svc; endpoints = $eps; volume = $vol; muted = $mute; audioRead = $audioRead; renderRead = $renderRead; admin = $admin } | ConvertTo-Json -Depth 4 -Compress
`);

/** Lit la sortie JSON du script de collecte, de façon tolérante (objet seul, BOM, texte parasite). */
export function parseFacts(stdout: string): SoundFacts {
  const raw = extractJson(stdout);

  const services = asArray<{ name?: unknown; status?: unknown }>(raw.services).map((s) => ({
    name: String(s.name ?? ''),
    status: String(s.status ?? ''),
  }));
  const endpoints = asArray<{ flow?: unknown; guid?: unknown; state?: unknown; name?: unknown }>(raw.endpoints)
    .filter((e) => (e.flow === 'Render' || e.flow === 'Capture') && GUID_PATTERN.test(String(e.guid ?? '')))
    .map((e) => ({
      flow: e.flow as 'Render' | 'Capture',
      guid: String(e.guid),
      state: normalizeDeviceState(Number(e.state ?? 0)),
      name: String(e.name ?? '').trim(),
    }));

  const audioRead = raw.audioRead === true && typeof raw.volume === 'number' && Number.isFinite(raw.volume) && raw.volume >= 0 && raw.volume <= 1 && typeof raw.muted === 'boolean';
  return {
    services,
    endpoints,
    volume: audioRead ? raw.volume as number : null,
    muted: audioRead ? raw.muted as boolean : null,
    ...(typeof raw.renderRead === 'boolean' ? { renderRead: raw.renderRead } : {}),
    admin: typeof raw.admin === 'boolean' ? raw.admin : null,
  };
}

const run = (runner: Parameters<typeof runScript>[0], script: string) => runScript(runner, script, 45_000);

/** Une commande terminée n'est pas une preuve de correction. Relit l'état effectivement obtenu. */
async function runVerified(runner: CommandRunner, script: string, check: (facts: SoundFacts) => string | null): Promise<ActionResult> {
  const result = await run(runner, script);
  if (!result.ok) return result;
  if (result.message !== 'OK') return { ok: false, message: "Opération audio non confirmée par Windows." };
  try {
    const facts = parseFacts(await readScript(runner, COLLECT_SCRIPT, 'Vérification du son', 45_000));
    const message = check(facts);
    return message ? { ok: true, message } : { ok: false, message: "L'état audio attendu n'a pas été vérifié. Aucune correction confirmée." };
  } catch {
    return { ok: false, message: "La relecture audio a échoué. Aucune correction confirmée." };
  }
}
const servicesReady = (facts: SoundFacts) => AUDIO_SERVICES.every(name => facts.services.some(s => s.name === name && s.status === 'Running'));
const readableOutput = (facts: SoundFacts) => facts.renderRead !== false && facts.endpoints.some(e => e.flow === 'Render' && e.state === ACTIVE) && facts.volume !== null && facts.muted !== null;


function startServicesAction(): Action {
  return {
    id: 'start_audio_services',
    title: 'Redémarrer le service audio de Windows',
    explanation: "Le service qui gère le son est arrêté. Je le démarre : cela ne modifie aucun de vos fichiers.",
    requiresAdmin: true,
    verified: true,
    run: (runner) =>
      runVerified(
        runner,
        guarded(`Start-Service -Name ${AUDIO_SERVICES[0]}\nStart-Service -Name ${AUDIO_SERVICES[1]}\nWrite-Output 'OK'`),
        facts => servicesReady(facts) ? "Services audio vérifiés en cours d'exécution." : null,
      ),
  };
}

function enableEndpointAction(endpoint: AudioEndpoint): Action {
  if (!GUID_PATTERN.test(endpoint.guid)) throw new Error('Identifiant de périphérique invalide');
  const label = endpoint.name || 'le périphérique audio';
  return {
    id: 'enable_endpoint',
    title: `Réactiver « ${label} »`,
    explanation: `« ${label} » est désactivé dans Windows : aucun son ne peut en sortir. Je le réactive, comme le ferait le bouton « Autoriser » des paramètres du son.`,
    requiresAdmin: true,
    verified: false,
    run: (runner) =>
      runVerified(
        runner,
        guarded(
          `$code = @'\n${POLICY_CS}\n'@\nAdd-Type -TypeDefinition $code\n` +
            `$hr = [TaPolicy]::SetVisible('{0.0.0.00000000}.${endpoint.guid}', $true)\n` +
            `if ($hr -ne 0) { throw ('Windows a refusé la réactivation (code 0x{0:X8})' -f $hr) }\nWrite-Output 'OK'`,
        ),
        facts => facts.renderRead !== false && facts.endpoints.some(e => e.guid.toLowerCase() === endpoint.guid.toLowerCase() && e.state === ACTIVE) ? 'Sortie audio réactivée et vérifiée.' : null,
      ),
  };
}

function unmuteAction(): Action {
  return {
    id: 'unmute',
    title: 'Désactiver la sourdine',
    explanation: 'Le son de votre ordinateur est coupé (sourdine). Je le rétablis.',
    requiresAdmin: false,
    verified: true,
    run: (runner) => runVerified(runner, guarded(`$code = @'\n${VOLUME_CS}\n'@\nAdd-Type -TypeDefinition $code -ErrorAction Stop\n[TaAudio]::Mute = $false\nWrite-Output 'OK'`), facts => readableOutput(facts) && facts.muted === false ? 'Sourdine désactivée et vérifiée.' : null),
  };
}

function setVolumeAction(): Action {
  return {
    id: 'set_volume',
    title: `Remettre le volume à ${Math.round(VOLUME_TARGET * 100)} %`,
    explanation: 'Le volume est presque à zéro. Je le remonte à un niveau moyen ; vous pourrez le régler ensuite.',
    requiresAdmin: false,
    verified: true,
    run: (runner) =>
      runVerified(
        runner,
        guarded(`$code = @'\n${VOLUME_CS}\n'@\nAdd-Type -TypeDefinition $code -ErrorAction Stop\n[TaAudio]::Volume = ${VOLUME_TARGET}\nWrite-Output 'OK'`),
        facts => readableOutput(facts) && Math.abs(facts.volume! - VOLUME_TARGET) <= 0.03 ? `Volume vérifié à ${Math.round(facts.volume! * 100)} %.` : null,
      ),
  };
}

/** Transforme les faits observés en diagnostic et en actions proposées. Fonction pure, testable sans Windows. */
export function diagnoseSound(facts: SoundFacts): Diagnosis {
  const problems: string[] = [];
  const actions: Action[] = [];
  const advice: string[] = [];
  const sentences: string[] = [];
  let needsHuman = false;

  const stopped = facts.services.filter(s => AUDIO_SERVICES.some(name => name === s.name) && s.status === 'Stopped');
  const unknown = facts.services.filter(s => AUDIO_SERVICES.some(name => name === s.name) && !['Running','Stopped'].includes(s.status));
  const missing = AUDIO_SERVICES.filter((name) => !facts.services.some((s) => s.name === name));
  if (missing.length > 0) {
    problems.push('audio_service_missing');
    sentences.push("Un service audio de Windows n'a pas été retrouvé : son état n'est pas vérifié.");
    needsHuman = true;
  } else if (unknown.length > 0) {
    problems.push('audio_service_unknown');
    sentences.push("L'état d'un service audio est inconnu ou en transition : il n'est pas vérifié.");
    needsHuman = true;
  } else if (stopped.length > 0) {
    problems.push('audio_service_stopped');
    sentences.push('Le service audio de Windows est arrêté.');
    actions.push(startServicesAction());
  }

  const render = facts.endpoints.filter((e) => e.flow === 'Render');
  const active = render.filter((e) => e.state === ACTIVE);
  const disabled = render.filter((e) => e.state === DISABLED);
  const unplugged = render.filter((e) => e.state === UNPLUGGED);
  const present = render.filter((e) => e.state !== NOT_PRESENT);

  if (facts.renderRead === false) {
    problems.push('render_inventory_unknown');
    sentences.push("L'inventaire des sorties audio n'a pas pu être lu intégralement.");
    needsHuman = true;
  } else if (active.length === 0) {
    if (disabled.length > 0) {
      problems.push('render_disabled');
      for (const endpoint of disabled) {
        sentences.push(`La sortie son « ${endpoint.name || 'inconnue'} » est désactivée dans Windows.`);
        actions.push(enableEndpointAction(endpoint));
      }
    } else if (unplugged.length > 0) {
      problems.push('render_unplugged');
      sentences.push('Aucune sortie son n\'est branchée.');
      advice.push('Branchez vos enceintes ou votre casque (ou reconnectez votre appareil Bluetooth), puis relancez.');
    } else if (present.length > 0) {
      // Des sorties existent mais leur état n'est pas un état connu : ne pas conclure « pas de pilote » à tort.
      problems.push('render_state_unknown');
      sentences.push("Je ne comprends pas l'état de votre sortie son : un technicien doit regarder.");
      needsHuman = true;
    } else if (missing.length === 0) {
      problems.push('no_render_device');
      sentences.push("Windows ne voit aucune carte son : le pilote audio est probablement absent ou en panne.");
      advice.push('Un technicien doit réinstaller le pilote audio de votre appareil.');
      needsHuman = true;
    }
  } else if (facts.volume === null || facts.muted === null) {
    problems.push('audio_controls_unknown');
    sentences.push("Le volume et la sourdine n'ont pas pu être vérifiés.");
    advice.push("Vérifiez manuellement Paramètres Windows > Système > Son et la sortie sélectionnée ; une mesure illisible n'est pas un volume à zéro.");
    if (!stopped.length || missing.length || unknown.length) needsHuman = true;
  } else if (servicesReady(facts)) {
    if (facts.muted === true) {
      problems.push('muted');
      sentences.push('Le son est coupé (sourdine).');
      actions.push(unmuteAction());
    }
    if (facts.volume !== null && facts.volume < VOLUME_FLOOR) {
      problems.push('volume_low');
      sentences.push('Le volume est presque à zéro.');
      actions.push(setVolumeAction());
    }
  }

  if (facts.admin === false && actions.some((a) => a.requiresAdmin)) {
    advice.push("L'agent n'est pas lancé en administrateur : certaines corrections peuvent échouer.");
  }

  const healthy = problems.length === 0;
  return {
    summary: healthy ? 'Côté Windows, la sortie son semble correcte.' : sentences.join(' '),
    problems,
    actions,
    advice,
    healthy,
    needsHuman,
  };
}

export const soundSkill: Skill = {
  id: 'sound',
  title: 'Son : pas de son sur l\'ordinateur',
  verifyQuestion: 'Entendez-vous du son maintenant ?',
  async diagnose(runner) {
    return diagnoseSound(parseFacts(await readScript(runner, COLLECT_SCRIPT, 'Le diagnostic du son', 45_000)));
  },
};
