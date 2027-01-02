import { describe, expect, it } from 'vitest';
import { parseStep, type PilotRequest } from '../assistant/pilot.js';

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
