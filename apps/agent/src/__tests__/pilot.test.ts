import { describe, expect, it } from 'vitest';
import { converse } from '../conversation.js';
import { lessonFor } from '../pilot/lessons.js';
import { cadCommandScript, excelCellScript, isSafeCadCommand, isSafeCellValue, openAppScript } from '../pilot/office.js';
import { BAR_SCRIPT, BarUi } from '../pilot/bar.js';
import { namePlanner } from '../pilot/essai.js';
import { describeElements, isForbidden, runPilot, type PilotPlanner, type PilotStep } from '../pilot/pilot.js';
import { actScript, highlightScript, keyScript, openScript, scrollScript, SNAPSHOT_SCRIPT, type ScreenElement } from '../pilot/screen.js';
import type { CommandRunner } from '../types.js';
import { Recorder, ScriptedConversation } from './fakeScripts.js';

const element = (name: string, patch: Partial<ScreenElement> = {}): ScreenElement => ({ id: 1, type: 'Button', name, rid: '42.100.3', x: 10, y: 20, w: 80, h: 30, ...patch });

function runner(screen: { process?: string; title?: string; elements?: ScreenElement[] } = {}) {
  const scripts: string[] = [];
  const r: CommandRunner = {
    async runPowerShell(script) {
      scripts.push(script);
      const stdout = script === SNAPSHOT_SCRIPT
        ? JSON.stringify({ hwnd: 5, title: screen.title ?? 'Paramètres', process: screen.process ?? 'SystemSettings', elements: screen.elements ?? [element('Son')] })
        : script.includes('TaOverlay') ? (script.includes('AddSeconds(2)') ? 'TIMEOUT' : 'CLICKED') : 'OK';
      return { stdout, stderr: '', exitCode: 0 };
    },
  };
  return { r, scripts };
}

const planner = (...steps: PilotStep[]): PilotPlanner => {
  let i = 0;
  return { next: async () => steps[Math.min(i++, steps.length - 1)] ?? null };
};
const click: PilotStep = { action: 'click', element: 1, say: 'Cliquez sur Son.' };
const done: PilotStep = { action: 'done', say: 'Voilà.' };

describe('pilote d’écran', () => {
  it('« montrez-moi » : encadre sans cliquer à la place du client', async () => {
    const { r, scripts } = runner();
    expect(await runPilot('régler le son', 'show', { runner: r, ui: new ScriptedConversation(), planner: planner(click, done) })).toBe('done');
    expect(scripts.some((s) => s.includes('TaOverlay'))).toBe(true);
    expect(scripts.some((s) => s.includes('InvokePattern'))).toBe(false);
  });

  it('« faites-le » : clique sur l’élément désigné', async () => {
    const { r, scripts } = runner();
    expect(await runPilot('régler le son', 'do', { runner: r, ui: new ScriptedConversation(), planner: planner(click, done) })).toBe('done');
    expect(scripts.some((s) => s.includes('InvokePattern') && s.includes('42.100.3'))).toBe(true);
  });

  it.each([0, 1])('« montrez-moi » laisse aussi au client l’ouverture de la fenêtre (%i)', async (pick) => {
    const { r, scripts } = runner();
    const ui = new ScriptedConversation({ picks: [pick] });
    const open: PilotStep = { action: 'open', target: 'explorer', say: 'Ouvrez l’Explorateur.' };
    expect(await runPilot('trouver un fichier', 'show', { runner: r, ui, planner: planner(open, done) }))
      .toBe(pick === 0 ? 'done' : 'stopped');
    expect(ui.choices[0]?.options).toEqual(['La fenêtre est ouverte', 'Arrêter']);
    expect(scripts).not.toContain(openScript('explorer'));
  });

  it('en essai local, redessine le repère si le client le redemande', async () => {
    const { r } = runner();
    const ui = new ScriptedConversation({ picks: [1, 0] });
    let overlays = 0;
    const wrapped: CommandRunner = {
      async runPowerShell(script, options) {
        if (script.includes('TaOverlay')) {
          overlays++;
          return { stdout: 'TIMEOUT', stderr: '', exitCode: 0 };
        }
        return r.runPowerShell(script, options);
      },
    };
    expect(await runPilot('Son', 'show', { runner: wrapped, ui, planner: namePlanner('Son') })).toBe('done');
    expect(overlays).toBe(2);
  });

  it('en essai local, signale au client un clic qui a échoué', async () => {
    const { r } = runner();
    const ui = new ScriptedConversation();
    const wrapped: CommandRunner = {
      runPowerShell: (script, options) => script.includes('InvokePattern')
        ? Promise.resolve({ stdout: '', stderr: '', exitCode: 1 })
        : r.runPowerShell(script, options),
    };
    expect(await runPilot('Son', 'do', { runner: wrapped, ui, planner: namePlanner('Son') })).toBe('failed');
    expect(ui.said).toContain('Le clic a échoué');
  });

  it('bloque le clic si l’aperçu a échoué', async () => {
    const { r, scripts } = runner();
    const wrapped: CommandRunner = {
      runPowerShell: (script, options) => script.includes('TaOverlay')
        ? Promise.resolve({ stdout: '', stderr: '', exitCode: 0 })
        : r.runPowerShell(script, options),
    };
    expect(await runPilot('Son', 'do', { runner: wrapped, ui: new ScriptedConversation(), planner: planner(click, done) })).toBe('failed');
    expect(scripts.some((s) => s.includes('InvokePattern'))).toBe(false);
  });

  it('demande l’accord avant un bouton dangereux et s’arrête au refus', async () => {
    const { r, scripts } = runner({ elements: [element('Supprimer le compte')] });
    const ui = new ScriptedConversation({ picks: [1] });
    expect(await runPilot('compte', 'do', { runner: r, ui, planner: planner(click) })).toBe('stopped');
    expect(scripts.some((s) => s.includes('InvokePattern') || s.includes('TaOverlay'))).toBe(false);
  });

  it('n’entre ni dans une banque ni dans une ligne de commande', async () => {
    expect(isForbidden({ process: 'chrome', title: 'Ma banque en ligne' })).toBe(true);
    expect(isForbidden({ process: 'powershell', title: 'x' })).toBe(true);
    const { r, scripts } = runner({ process: 'cmd' });
    expect(await runPilot('x y z', 'do', { runner: r, ui: new ScriptedConversation(), planner: planner(click) })).toBe('stopped');
    expect(scripts).toEqual([SNAPSHOT_SCRIPT]);
  });

  it('masque adresses et numéros, et n’envoie pas la liste des mails', () => {
    const elements = [element('Écrire à jean@exemple.ci 0707070707'), element('Relevé confidentiel', { id: 2, type: 'ListItem' })];
    const sent = describeElements({ hwnd: 1, title: 'Boîte', process: 'OUTLOOK', elements });
    expect(sent).toEqual([{ id: 1, type: 'Button', name: 'Écrire à [adresse] [numéro]' }]);
  });

  it('défile et utilise un raccourci autorisé, confirme « Entrée »', async () => {
    const { r, scripts } = runner();
    const ui = new ScriptedConversation({ picks: [1] });
    const steps: PilotStep[] = [{ action: 'scroll', direction: 'down', say: 'Je descends.' }, { action: 'key', key: 'ctrl+p', say: 'Imprimer.' }, { action: 'key', key: 'enter', say: 'Je valide.' }];
    expect(await runPilot('imprimer', 'do', { runner: r, ui, planner: planner(...steps) })).toBe('stopped');
    expect(scripts.some((s) => s.includes('-480'))).toBe(true);
    expect(scripts.some((s) => s.includes("SendWait('^p')"))).toBe(true);
    expect(scripts.some((s) => s.includes("SendWait('{ENTER}')"))).toBe(false);
    expect(() => keyScript(1, 'win+r')).toThrow();
    expect(scrollScript(1, 'up')).toContain(',480,');
  });

  it('les scripts refusent les valeurs non contrôlées et tiennent sur une ligne de commande Windows', () => {
    expect(() => actScript(1, element('a', { rid: "1';calc" }))).toThrow();
    expect(() => openScript('calc')).toThrow();
    expect(() => openScript('toString')).toThrow();
    const typed = actScript(1, element('a'), "'; Remove-Item x #");
    expect(typed).not.toContain('Remove-Item');
    for (const script of [SNAPSHOT_SCRIPT, typed, highlightScript(1, element('a'), 'x'.repeat(520))]) {
      expect(Buffer.from(script, 'utf16le').toString('base64').length).toBeLessThan(31_000);
    }
  });

  it('dans la conversation, une question d’usage propose de montrer à l’écran', async () => {
    const { r, scripts } = runner();
    const ui = new ScriptedConversation({ asks: ['comment changer le fond d’écran', 'non merci'], picks: [1] });
    await converse({ runner: r, ui, reporter: new Recorder(), pilot: planner(click, done) });
    expect(scripts.some((s) => s.includes('TaOverlay'))).toBe(true);
  });
});

describe('leçons Excel et AutoCAD', () => {
  it('fait la leçon Excel en expliquant, sans lire l’écran ni appeler d’IA', async () => {
    const { r, scripts } = runner();
    const ui = new ScriptedConversation({ picks: Array(30).fill(0) });
    const lesson = lessonFor('montre-moi comment on fait des formules sur Excel')!;
    expect(await runPilot('formules', 'teach', { runner: r, ui, planner: lesson })).toBe('done');
    expect(scripts).toHaveLength(20);
    expect(scripts.every((s) => s.includes('Excel.Application'))).toBe(true);
  });

  it('chaque commande de la leçon AutoCAD passe le filtre, et le client peut arrêter', async () => {
    const { r, scripts } = runner();
    const all = await runPilot('autocad', 'teach', { runner: r, ui: new ScriptedConversation({ picks: Array(10).fill(0) }), planner: lessonFor('montre-moi AutoCAD')! });
    expect(all).toBe('done');
    expect(scripts).toHaveLength(6);
    expect(await runPilot('autocad', 'teach', { runner: r, ui: new ScriptedConversation({ picks: [1] }), planner: lessonFor('montre-moi AutoCAD')! })).toBe('stopped');
  });

  it('refuse les formules et commandes qui sortent du document', () => {
    expect(isSafeCellValue('=SUM(A1:A3)')).toBe(true);
    for (const bad of ["=cmd|' /C calc'!A0", '=WEBSERVICE("http://x")', '=HYPERLINK("x")']) expect(isSafeCellValue(bad)).toBe(false);
    for (const bad of ['_SHELL', '_LINE 0,0 1,1  SHELL', '(startapp "cmd")', '_SCRIPT a']) expect(isSafeCadCommand(bad)).toBe(false);
    expect(() => excelCellScript("x'", 'A1', '1')).toThrow();
    expect(() => cadCommandScript('a', 'NETLOAD x')).toThrow();
    expect(() => openAppScript('cmd')).toThrow();
    expect(openAppScript('Sage 100')).toContain('Get-StartApps');
    expect(Buffer.from(excelCellScript('a', 'A1', 'x'.repeat(200)), 'utf16le').toString('base64').length).toBeLessThan(31_000);
  });
});

describe('barre flottante', () => {
  function fake() {
    const sent: { type: string }[] = [];
    let line: (l: string) => void = () => undefined;
    const ui = new BarUi({ send: (l) => sent.push(JSON.parse(l)), onLine: (f) => (line = f), onExit: () => undefined, close: () => undefined });
    const receive = (m: object) => line(JSON.stringify(m));
    return { ui, sent, receive };
  }
  const text = (t: string) => ({ type: 'text', data: Buffer.from(t).toString('base64') });

  it.each(['stop', 'closed'])('annule le clic si la barre reçoit %s pendant l’aperçu', async (type) => {
    const { r, scripts } = runner();
    const { ui, receive } = fake();
    const wrapped: CommandRunner = {
      async runPowerShell(script, options) {
        const result = await r.runPowerShell(script, options);
        if (script.includes('TaOverlay')) receive({ type });
        return result;
      },
    };
    expect(await runPilot('Son', 'do', { runner: wrapped, ui, planner: planner(click, done) })).toBe('stopped');
    expect(scripts.some((s) => s.includes('InvokePattern'))).toBe(false);
    expect(await ui.choose('Continuer ?', ['Oui'])).toBeNull();
  });

  it('reçoit la demande, une précision en cours de route et le bouton Stop', async () => {
    const { ui, receive } = fake();
    const asked = ui.ask('Que puis-je faire ?');
    receive(text('mon écran est sombre'));
    expect(await asked).toBe('mon écran est sombre');
    receive(text('le portable, pas l’écran externe'));
    expect(ui.takeCorrection()).toContain('portable');
    expect(ui.takeCorrection()).toBeNull();
    const pick = ui.choose('Continuer ?', ['Oui']);
    receive({ type: 'stop' });
    expect(await pick).toBeNull();
    expect(ui.stopRequested()).toBe(true);
  });

  it('le script tient sur une ligne de commande Windows', () => {
    expect(Buffer.from(BAR_SCRIPT, 'utf16le').toString('base64').length).toBeLessThan(31_000);
  });
});
