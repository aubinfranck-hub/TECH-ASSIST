/**
 * Essai du pilote sans serveur ni IA (--essai-pilote) : le client écrit le nom d'un bouton visible,
 * l'agent l'encadre ou clique. Sert à vérifier la partie Windows sur un vrai PC.
 * --essai-smoke : la même vérification, automatique, pour la fabrication.
 */
import type { CommandRunner } from '../types.js';
import { BarUi, launchBar } from './bar.js';
import { lessonFor } from './lessons.js';
import { runPilot, type PilotPlanner } from './pilot.js';
import { actScript, captureScript, highlightScript, openScript, readScreen, SNAPSHOT_SCRIPT } from './screen.js';

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function namePlanner(wanted: string): PilotPlanner {
  return {
    async next({ window, elements, done }) {
      if (done.length) {
        if (done[done.length - 1]!.startsWith('échec')) return { action: 'giveup', say: 'Le clic a échoué. Vérifiez que l’élément est toujours visible.' };
        return { action: 'done', say: 'Étape terminée.' };
      }
      const found = elements.find((e) => fold(e.name) === fold(wanted)) ?? elements.find((e) => fold(e.name).includes(fold(wanted)));
      if (!found) return { action: 'giveup', say: `Je ne trouve pas « ${wanted} » dans « ${window} ». Je vois : ${elements.slice(0, 15).map((e) => e.name).join(' | ') || 'aucun bouton'}` };
      return { action: 'click', element: found.id, say: `Voici « ${found.name} ».` };
    },
  };
}

export async function runEssai(runner: CommandRunner): Promise<void> {
  const ui = new BarUi();
  ui.info('Essai local sans IA. Écrivez « montre-moi les formules Excel » ou « montre-moi AutoCAD ». Vous pouvez aussi écrire le nom d’un élément visible à l’écran.');
  for (;;) {
    const wanted = await ui.ask('Que voulez-vous faire ?');
    if (wanted === null) break;
    const lesson = lessonFor(wanted);
    if (lesson) {
      const outcome = await runPilot(wanted, 'teach', { runner, ui, planner: lesson });
      if (outcome === 'stopped') ui.info('Leçon arrêtée.');
      continue;
    }
    const pick = await ui.choose('Préférez-vous cliquer vous-même ou confier le clic à TechAssist ?', ['Montrez-moi', 'Cliquez pour moi']);
    if (pick === null) continue;
    const result = await runPilot(wanted, pick === 0 ? 'show' : 'do', { runner, ui, planner: namePlanner(wanted) });
    if (result === 'stopped') ui.info('Essai arrêté.');
  }
  ui.close();
}

/** true si la lecture d'écran, la capture, l'encadré et la barre fonctionnent sur cette machine. */
export async function runSmoke(runner: CommandRunner, log: (line: string) => void = console.log): Promise<boolean> {
  await runner.runPowerShell(openScript('explorer'), { timeoutMs: 30_000 });
  await new Promise((r) => setTimeout(r, 10_000));
  const screen = await readScreen(runner);
  log(`Lecture : fenêtre « ${screen?.title} » (${screen?.process}), ${screen?.elements.length ?? 0} élément(s) : ${screen?.elements.slice(0, 10).map((e) => e.name).join(' | ')}`);
  if (!screen?.elements.length) {
    const raw = await runner.runPowerShell(SNAPSHOT_SCRIPT, { timeoutMs: 45_000 });
    log(`Détail : ${raw.stdout.slice(0, 1500)} ${raw.stderr.slice(0, 1500)}`);
    return false;
  }
  const shot = await runner.runPowerShell(captureScript(screen.hwnd), { timeoutMs: 30_000 });
  log(`Capture : ${shot.stdout.trim().length} caractères ${shot.stderr.slice(0, 500)}`);
  const ring = await runner.runPowerShell(highlightScript(screen.hwnd, screen.elements[0]!, 'Essai', 2), { timeoutMs: 30_000 });
  log(`Encadré : ${ring.stdout.trim()} ${ring.stderr.slice(0, 500)}`);
  const target = screen.elements.find((e) => e.type === 'TabItem') ?? screen.elements.find((e) => e.type === 'TreeItem' || e.type === 'ListItem');
  const act = target ? await runner.runPowerShell(actScript(screen.hwnd, target), { timeoutMs: 45_000 }) : null;
  log(`Clic sur « ${target?.name} » : ${act?.stdout.trim()} ${act?.stderr.slice(0, 500) ?? ''}`);
  const bar = launchBar();
  const closed = new Promise<boolean>((resolve) => {
    bar.onLine((line) => resolve(line.includes('closed')));
    bar.onExit(() => resolve(false));
    setTimeout(() => resolve(false), 30_000);
  });
  bar.send(JSON.stringify({ type: 'info', data: Buffer.from('Essai').toString('base64') }));
  setTimeout(() => bar.close(), 4000);
  const barOk = await closed;
  log(`Barre : ${barOk ? 'ouverte puis fermée' : 'ÉCHEC'}`);
  return barOk && !!act?.stdout.includes('OK') && shot.stdout.trim().startsWith('/9j/') && ring.stdout.includes('TIMEOUT');
}
