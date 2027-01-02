import { describe, expect, it } from 'vitest';
import { personalSupportUrl } from '../personalSupport.js';
describe('Dossier personnalisé', () => {
  it('ouvre exactement le dossier avec le seul code de session', () => {
    expect(personalSupportUrl('https://techassist.example','123456789')).toBe('https://techassist.example/session?code=123456789');
  });
  it('refuse code absent, extra, et destination non HTTPS', () => {
    expect(personalSupportUrl('https://techassist.example',undefined)).toBeNull();
    expect(personalSupportUrl('https://techassist.example','123456789&token=x')).toBeNull();
    expect(personalSupportUrl('http://techassist.example','123456789')).toBeNull();
  });
});
