import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { HomePage, WINDOWS_URL, ANDROID_URL } from '../src/pages/HomePage.js';
const html = renderToStaticMarkup(createElement(StaticRouter, { location: '/' }, createElement(HomePage)));
describe('public TechAssist product information', () => {
  it('keeps official existing download URLs and technician route', () => {
    expect(html).toContain(WINDOWS_URL);
    expect(html).toContain(ANDROID_URL);
    expect(html).toContain('href="/technicien"');
  });
  it('distinguishes the published version from the new Windows preview', () => {
    expect(html).toContain('en préparation');
    expect(html).toContain('ne figurent pas encore dans ces téléchargements');
    expect(html).toContain('Démonstration locale');
    expect(html).not.toMatch(/Gemini|DeepSeek|Qwen/);
  });
  it('exposes application and tracking pathways, not invented public account creation', () => {
    for (const app of ['Outlook','Word','Excel','Chrome','Windows','Sage','Odoo','AutoCAD','Autre application']) expect(html).toContain(app);
    for (const anchor of ['services','applications','comment','telecharger','suivre']) expect(html).toContain('id="'+anchor+'"');
    expect(html).not.toContain('href="/inscription"');
  });
});