/**
 * « Montrez-moi » / « Faites-le pour moi » : l'agent lit la fenêtre du client, demande la prochaine étape,
 * puis l'encadre à l'écran ou l'exécute. Tout est écrit, sans voix.
 */
import type { CommandRunner, ConversationUi } from '../types.js';
import { cadCommandScript, excelCellScript, isSafeAppName, isSafeCadCommand, isSafeCellValue, openAppScript } from './office.js';
import { actScript, captureScript, highlightScript, keyScript, OPEN_TARGETS, openScript, readScreen, scrollScript, type ScreenElement, type Snapshot } from './screen.js';

/** show : le client clique ; do : l'agent fait ; teach : l'agent fait en expliquant, le client avance. */
export type PilotMode = 'show' | 'do' | 'teach';

export interface PilotStep {
  action: 'click' | 'type' | 'scroll' | 'key' | 'open' | 'cell' | 'cad' | 'answer' | 'done' | 'giveup';
  cell?: string;
  direction?: 'up' | 'down';
  key?: string;
  element?: number;
  text?: string;
  target?: string;
  say: string;
}

export interface PilotPlanner {
  /** Leçon intégrée : rien à lire à l'écran, rien à envoyer. */
  offline?: boolean;
  next(request: { mode?: PilotMode; goal: string; window: string; elements: { id: number; type: string; name: string }[]; done: string[]; image?: string }): Promise<PilotStep | null>;
}

export class HttpPilotPlanner implements PilotPlanner {
  constructor(
    private readonly apiBase: string,
    private readonly token: string,
    private readonly sessionId: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async next(request: Parameters<PilotPlanner['next']>[0]): Promise<PilotStep | null> {
    try {
      const res = await this.fetchImpl(`${this.apiBase.replace(/\/$/, '')}/api/app/sessions/${this.sessionId}/pilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) return null;
      return ((await res.json()) as { step?: PilotStep }).step ?? null;
    } catch {
      return null;
    }
  }
}

export const MAX_PILOT_STEPS = 40;

/** Fenêtres où l'agent n'entre pas : argent, mots de passe, lignes de commande, registre. */
const FORBIDDEN_PROCESS = /^(cmd|powershell|pwsh|windowsterminal|conhost|regedit|keepass\w*|1password|bitwarden|lastpass|dashlane)$/i;
const FORBIDDEN_TITLE = /banque|bank|\bwave\b|orange money|mtn momo|moov money|paypal|mot de passe|password|gestionnaire d'identification/i;
const MAIL_PROCESS = /^(olk|outlook|thunderbird|hxoutlook)$/i;
/** Boutons qui peuvent faire perdre des données ou de l'argent : toujours confirmés par le client. */
const DANGEROUS = /supprim|effacer|delete|remove|désinstall|desinstall|format|réinitialis|reinitialis|reset|payer|acheter|buy|pay\b|envoyer|send|transf[eé]rer|vider|arrêter|redémarrer|restart|shut ?down|désactiver|disable/i;

const mask = (s: string) => s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[adresse]').replace(/\d[\d .-]{6,}\d/g, '[numéro]');

export function isForbidden(screen: Pick<Snapshot, 'process' | 'title'>): boolean {
  return FORBIDDEN_PROCESS.test(screen.process) || FORBIDDEN_TITLE.test(screen.title);
}

/** Ce qui part vers l'IA : types et noms courts, sans adresses ni longs numéros, sans la liste des mails. */
export function describeElements(screen: Snapshot): { id: number; type: string; name: string }[] {
  return screen.elements
    .filter((e) => !(MAIL_PROCESS.test(screen.process) && (e.type === 'ListItem' || e.type === 'Hyperlink')))
    .slice(0, 120)
    .map((e) => ({ id: e.id, type: e.type, name: mask(e.name).slice(0, 60) }));
}

export interface PilotDeps {
  runner: CommandRunner;
  ui: ConversationUi;
  planner: PilotPlanner;
}

export type PilotOutcome = 'done' | 'stopped' | 'failed';

export async function runPilot(goal: string, mode: PilotMode, { runner, ui, planner }: PilotDeps): Promise<PilotOutcome> {
  const done: string[] = [];
  const lesson = Date.now().toString(36);
  const teaching = mode === 'teach';
  const stopped = () => ui.wasHandedOff?.() || ui.stopRequested?.();
  for (let i = 0; i < MAX_PILOT_STEPS; i++) {
    const correction = ui.takeCorrection?.();
    if (correction) goal = `${goal.slice(0, 180)}. Précision du client : ${correction}`;
    if (stopped()) return 'stopped';
    let screen: Snapshot = { hwnd: 0, title: '', process: '', elements: [] };
    let step: PilotStep | null;
    if (planner.offline) {
      step = await planner.next({ goal, window: '', elements: [], done });
    } else {
    const read = await readScreen(runner);
    if (stopped()) return 'stopped';
    if (!read) {
      ui.info("Je n'arrive pas à lire la fenêtre ouverte.");
      return 'failed';
    }
    screen = read;
    if (isForbidden(screen)) {
      ui.info("La fenêtre affichée touche à de l'argent, à des mots de passe ou au système : je n'y vais pas. Fermez-la ou réduisez-la, puis redemandez-moi.");
      return 'stopped';
    }
    // Pas de capture d'une messagerie : on ne photographie pas le courrier du client.
    let image: string | undefined;
    if (screen.hwnd && !MAIL_PROCESS.test(screen.process)) {
      const shot = await runner.runPowerShell(captureScript(screen.hwnd), { timeoutMs: 30_000 }).catch(() => null);
      const data = shot?.exitCode === 0 ? shot.stdout.trim() : '';
      if (data.startsWith('/9j/') && data.length <= 800_000) image = data;
    }
    if (stopped()) return 'stopped';
    step = await planner.next({ mode, goal: mask(goal).slice(0, 300), window: mask(screen.title).slice(0, 120), elements: describeElements(screen), done: done.slice(-20), ...(image ? { image } : {}) });
    }
    if (stopped()) return 'stopped';
    if (!step) {
      ui.info("L'assistant en ligne ne répond pas.");
      return 'failed';
    }
    ui.info(step.say);
    if (step.action === 'done' || (step.action === 'answer' && !teaching)) return 'done';
    if (step.action === 'giveup') return 'failed';
    if (step.action === 'answer') {
      if (!(await goOn(ui))) return 'stopped';
      done.push('expliqué');
      continue;
    }

    if (step.action === 'cell' || step.action === 'cad') {
      const value = step.text ?? '';
      const ok = step.action === 'cell' ? /^[A-Z]{1,2}[1-9]\d{0,2}$/.test(step.cell ?? '') && isSafeCellValue(value) : isSafeCadCommand(value);
      if (!ok || mode === 'show') {
        if (!ok) return 'failed';
        ui.info(step.action === 'cell' ? `À saisir en ${step.cell} : ${value}` : `À taper dans la ligne de commande : ${value}`);
      } else {
        const script = step.action === 'cell' ? excelCellScript(lesson, step.cell!, value) : cadCommandScript(lesson, value);
        const res = await runner.runPowerShell(script, { timeoutMs: 120_000 }).catch(() => null);
        if (!res || res.exitCode !== 0 || !res.stdout.includes('OK')) {
          ui.info(step.action === 'cell' ? "Je n'ai pas pu piloter Excel sur ce PC." : "Je n'ai pas pu piloter AutoCAD sur ce PC (la version LT ne le permet pas toujours).");
          return 'failed';
        }
      }
      done.push(step.action === 'cell' ? `écrit en ${step.cell} : ${mask(value)}` : `commande : ${value}`);
      if ((teaching || mode === 'show') && !(await goOn(ui))) return 'stopped';
      continue;
    }

    if (step.action === 'open') {
      const app = step.target === 'app' ? (step.text ?? '') : null;
      if (app === null ? !step.target || !Object.hasOwn(OPEN_TARGETS, step.target) : !isSafeAppName(app)) return 'failed';
      if (mode === 'show') {
        const pick = await ui.choose('Ouvrez la fenêtre indiquée, puis confirmez ici.', ['La fenêtre est ouverte', 'Arrêter']);
        if (pick !== 0 || stopped()) return 'stopped';
      } else {
        const res = await runner.runPowerShell(app === null ? openScript(step.target!) : openAppScript(app), { timeoutMs: 40_000 }).catch(() => null);
        if (!res || res.exitCode !== 0 || res.stdout.includes('MISSING')) {
          ui.info("Je n'ai pas pu ouvrir cette fenêtre.");
          return 'failed';
        }
      }
      done.push(`ouvert : ${app ?? step.target}`);
      if (teaching && !(await goOn(ui))) return 'stopped';
      continue;
    }

    if (step.action === 'scroll' || step.action === 'key') {
      const what = step.action === 'scroll' ? `défilement vers le ${step.direction === 'up' ? 'haut' : 'bas'}` : `touches ${step.key}`;
      if (mode === 'show') {
        const pick = await ui.choose(`À vous : ${what}. C'est fait ?`, ['Oui, continuez', 'Arrêter']);
        if (pick !== 0) return 'stopped';
      } else {
        // « Entrée » peut valider une suppression ou un envoi : le client confirme.
        if (step.key === 'enter' && !/^(excel|acad|acadlt|winword|notepad)$/i.test(screen.process)) {
          const pick = await ui.choose('Je vais appuyer sur Entrée pour valider. Je le fais ?', ['Oui', 'Non, arrêtez']);
          if (pick !== 0 || stopped()) return 'stopped';
        }
        const script = step.action === 'scroll' ? scrollScript(screen.hwnd, step.direction === 'up' ? 'up' : 'down') : keyScript(screen.hwnd, step.key ?? '');
        const res = await runner.runPowerShell(script, { timeoutMs: 30_000 }).catch(() => null);
        if (!res || res.exitCode !== 0) return 'failed';
      }
      done.push(what);
      if (teaching && !(await goOn(ui))) return 'stopped';
      continue;
    }

    const element: ScreenElement | undefined = screen.elements.find((e) => e.id === step.element);
    if (!element || (step.action === 'type' && !step.text)) return 'failed';

    if (mode === 'show') {
      const message = step.action === 'type' ? `${step.say}\nÀ saisir : ${step.text}` : step.say;
      const res = await runner.runPowerShell(highlightScript(screen.hwnd, element, message), { timeoutMs: 60_000 }).catch(() => null);
      if (stopped()) return 'stopped';
      if (!res || res.exitCode !== 0) {
        ui.info("Je n'ai pas pu encadrer le bouton à l'écran.");
        return 'failed';
      }
      if (res.stdout.includes('STOP')) return 'stopped';
      if (step.action === 'type' || !res.stdout.includes('CLICKED')) {
        const pick = await ui.choose("C'est fait ?", ["Oui, continuez", 'Montrez-moi encore', 'Arrêter']);
        if (pick === null || pick === 2) return 'stopped';
        if (pick === 1) continue;
      }
    } else {
      if (DANGEROUS.test(element.name)) {
        const pick = await ui.choose(`L'étape suivante est « ${element.name} », qui peut modifier ou supprimer quelque chose. Je le fais ?`, ['Oui', 'Non, arrêtez']);
        if (pick !== 0 || stopped()) return 'stopped';
      }
      // Le client voit ce qui va être fait, et peut l'arrêter avec Échap.
      const preview = await runner.runPowerShell(highlightScript(screen.hwnd, element, `${step.say}\n(Échap pour arrêter)`, teaching ? 4 : 2), { timeoutMs: 20_000 }).catch(() => null);
      const signal = preview?.stdout.trim();
      if (stopped() || signal === 'STOP') return 'stopped';
      if (preview?.exitCode !== 0 || (signal !== 'TIMEOUT' && signal !== 'CLICKED')) {
        ui.info("L’aperçu de cette étape a échoué. Vous pouvez réessayer.");
        return 'failed';
      }
      if (signal === 'CLICKED' && step.action === 'click') {
        done.push(`cliqué « ${mask(element.name)} »`);
        if (teaching && !(await goOn(ui))) return 'stopped';
        continue;
      }
      const res = await runner.runPowerShell(actScript(screen.hwnd, element, step.action === 'type' ? step.text : undefined), { timeoutMs: 45_000 }).catch(() => null);
      if (!res || res.exitCode !== 0 || !res.stdout.includes('OK')) {
        done.push(`échec sur « ${mask(element.name)} »`);
        continue;
      }
    }
    done.push(`${step.action === 'type' ? 'saisi dans' : 'cliqué'} « ${mask(element.name)} »`);
    if (teaching && !(await goOn(ui))) return 'stopped';
  }
  ui.info("Je n'ai pas terminé en 40 étapes : mieux vaut qu'un technicien regarde.");
  return 'failed';
}

/** Le client avance à son rythme. */
async function goOn(ui: ConversationUi): Promise<boolean> {
  return (await ui.choose('Continuer ?', ['Suivant', 'Arrêter'])) === 0;
}
