import { describe, expect, it } from 'vitest';
import { nextPilotStep, parseStep, type PilotRequest } from '../assistant/pilot.js';

const request: PilotRequest = { goal: 'régler le son', window: 'Paramètres', elements: [{ id: 1, type: 'Button', name: 'Son' }], done: [] };
const raw = (o: object) => JSON.stringify({ say: 'ok', ...o });

describe('pilote : contrôle de la réponse de l’IA', () => {
  it('accepte un élément listé', () => {
    expect(parseStep(raw({ action: 'click', element: 1 }), request)).toEqual({ action: 'click', element: 1, say: 'ok' });
  });
  it('refuse un élément inconnu, une destination ou un raccourci hors liste', () => {
    expect(parseStep(raw({ action: 'click', element: 9 }), request)).toBeNull();
    expect(parseStep(raw({ action: 'open', target: 'cmd' }), request)).toBeNull();
    expect(parseStep(raw({ action: 'key', key: 'win+r' }), request)).toBeNull();
    expect(parseStep(raw({ action: 'run', element: 1 }), request)).toBeNull();
    expect(parseStep('pas du JSON', request)).toBeNull();
  });
});

describe('pilote : choix de l’IA', () => {
  const env = { DEEPSEEK_API_KEY: 'd', DASHSCOPE_API_KEY: 'q' };
  function spy() {
    const calls: { url: string; body: string }[] = [];
    const fetchImpl = (async (url: string, init: { body: string }) => {
      calls.push({ url, body: init.body });
      return { ok: true, json: async () => ({ choices: [{ message: { content: raw({ action: 'done' }) } }] }) };
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  }
  it('Qwen regarde la capture', async () => {
    const { calls, fetchImpl } = spy();
    await nextPilotStep({ ...request, image: '/9j/AAAA' }, { env, fetchImpl });
    expect(calls[0]!.url).toContain('dashscope');
    expect(calls[0]!.body).toContain('data:image/jpeg;base64,/9j/AAAA');
  });
  it('DeepSeek traite le texte seul', async () => {
    const { calls, fetchImpl } = spy();
    await nextPilotStep(request, { env, fetchImpl });
    expect(calls[0]!.url).toContain('deepseek');
  });
});

describe('pilote : Excel, AutoCAD et logiciels', () => {
  const request = { goal: 'formules', window: '', elements: [], done: [] };
  it('accepte cellule, commande de dessin et ouverture par nom', () => {
    expect(parseStep('{"action":"cell","cell":"D4","text":"=SUM(D2:D3)","say":"Somme."}', request)).toMatchObject({ action: 'cell', cell: 'D4' });
    expect(parseStep('{"action":"cad","text":"_CIRCLE 50,30 15","say":"Cercle."}', request)).toMatchObject({ action: 'cad' });
    expect(parseStep('{"action":"open","target":"app","text":"Sage","say":"J’ouvre Sage."}', request)).toMatchObject({ text: 'Sage' });
    expect(parseStep('{"action":"cell","cell":"1A","text":"x","say":"x"}', request)).toBeNull();
    expect(parseStep('{"action":"open","target":"app","say":"x"}', request)).toBeNull();
  });
});
