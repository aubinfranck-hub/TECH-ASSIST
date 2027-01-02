import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { HomePage, WINDOWS_URL, ANDROID_URL } from '../src/pages/HomePage.js';
const html = renderToStaticMarkup(createElement(StaticRouter, { location: '/' }, createElement(HomePage)));
describe('public TechAssist product information', () => {
  it('presents two primary assistance modes with distinct real routes', () => {
    expect(html).toContain('Assistance automatisée');
    expect(html).toContain('Assistance personnalisée');
    expect(html).toContain('href="#automatisee"');
    expect(html).toContain('href="#personnalisee"');
    expect(html).toContain('Usages transversaux'.toUpperCase());
    expect(html).toContain('J’ai déjà un numéro d’aide');
    expect(html).toContain('href="/session"');
  });
  it('keeps official existing download URLs and technician route', () => {
    expect(html).toContain(WINDOWS_URL);
    expect(html).toContain(ANDROID_URL);
    expect(html).toContain('href="/technicien"');
  });
  it('states published local guides and disabled external capture analysis accurately', () => {
    expect(html).toContain('Guides locaux Windows disponibles');
    expect(html).toContain('analyse contextuelle externe reste désactivée');
    expect(html).toContain('Audio facultatif disponible sur le web mobile');
    expect(html).toContain('Démonstration locale');
    expect(html).not.toMatch(/Gemini|DeepSeek|Qwen/);
  });
  it('contains separate demonstrations with explicit fiction and real CTA labels', () => {
    expect(html).toContain('id="demo-auto"');
    expect(html).toContain('id="demo-personal"');
    expect(html).toContain('Données fictives, aucune action sur votre appareil');
    expect(html).toContain('Simuler le diagnostic');
    expect(html).toContain('Simuler une demande de technicien');
    expect(html).toContain('Accès au service réel');
  });
  it('labels three informative local editorial images as illustrations', () => {
    for (const name of ['assistance','formation','mobile']) expect(html).toContain('/img/techassist-'+name+'.webp');
    expect(html).toContain('Visuels illustratifs générés pour TechAssist');
    expect(html).toContain('loading="lazy"');
  });
  it('exposes application and tracking pathways, not invented public account creation', () => {
    for (const app of ['Outlook','Word','Excel','Chrome','Windows','Sage','Odoo','AutoCAD','Autre application']) expect(html).toContain(app);
    for (const anchor of ['services','applications','comment','telecharger','suivre']) expect(html).toContain('id="'+anchor+'"');
    expect(html).not.toContain('href="/inscription"');
  });
});