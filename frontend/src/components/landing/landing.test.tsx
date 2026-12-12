import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { LandingPage } from './LandingPage';
vi.mock('next/font/google', () => ({ Manrope: () => ({ variable: 'test-manrope' }) }));
const textOf = (html: string) => html.replace(/<[^>]*>/g, '');

const render = (locale: 'fr' | 'en') => renderToStaticMarkup(<LocaleProvider initialLocale={locale}><LandingPage /></LocaleProvider>);
const NBSP = ' ';

describe('public page', () => {
  const fr = render('fr');
  const en = render('en');

  it('says what OnzScore does in one sentence, without "IA" or "AI" in the title', () => {
    const h1 = (html: string) => /<h1[^>]*>(.*?)<\/h1>/.exec(html)![1];
    expect(textOf(h1(fr))).toBe('Les matchs du jour,les chiffres à l’appui');
    expect(h1(en)).not.toMatch(/\bAI\b/);
    expect(h1(fr)).not.toMatch(/\bIA\b/);
  });

  it('has one main button in the first block, "Créer un compte gratuit"', () => {
    const hero = fr.slice(fr.indexOf('<h1'), fr.indexOf('reading-heading'));
    expect(hero.match(/Créer un compte gratuit/g)).toHaveLength(1);
    expect(hero).toContain('href="/register"');
  });

  it('explains how to read a probability and that nothing is guaranteed', () => {
    expect(fr).toContain('Comment lire une probabilité');
    expect(fr).toContain('Rien n’est garanti');
  });

  it('uses a no-break space before % in French and none in English', () => {
    expect(fr).toContain(`100${NBSP}%`);
    expect(en).toContain('100%');
    expect(en).not.toContain(`100${NBSP}%`);
  });

  it('keeps gold for VIP only and shows the real monthly price', () => {
    expect(textOf(fr)).toContain('Voir les formules VIP');
    expect(fr).toMatch(/5,99/);
    expect(en).toContain('$5.99');
  });

  it('carries the 18+ notice and never presents itself as a betting service', () => {
    expect(fr).toContain('Réservé aux personnes de 18 ans et plus');
    expect(fr).toContain('n’est pas un service de paris');
    expect(fr).not.toMatch(/\b(cote|mise|parier|pronostic)s?\b/i);
  });

  it('shows real screenshots with a text alternative', () => {
    for (const shot of ['matches', 'match', 'streaks', 'vip']) {
      expect(fr).toContain(`%2Flanding%2F${shot}-eleven-fr.webp`);
      expect(en).toContain(`%2Flanding%2F${shot}-eleven-en.webp`);
    }
    expect(fr).toContain('aria-label="Ce que montre OnzScore"');
    expect(fr).toContain('Statistiques du match');
  });
});
