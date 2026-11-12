import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { BAR_TABS, FloatingBar } from './FloatingBar';
import { hasShell, screenFor } from './screens';

const fr = (node: React.ReactElement) => renderToStaticMarkup(<LocaleProvider initialLocale="fr">{node}</LocaleProvider>);

describe('screens', () => {
  it('names each of the five bottom-bar screens and ties it to its tab', () => {
    expect(BAR_TABS.map((tab) => screenFor(tab.href).tab)).toEqual(['matches', 'live', 'vip', 'favorites', 'analyses']);
  });
  it('gives sub-pages a back target instead of a tab', () => {
    const match = screenFor('/predictions/1553900');
    expect(match.back).toBe('/');
    expect(match.tab).toBeUndefined();
    expect(screenFor('/leagues/39').back).toBe('/leagues');
  });
  it('explains every screen and falls back to the brand name', () => {
    for (const path of ['/', '/live', '/vip', '/favorites', '/analyses', '/profile', '/settings', '/nowhere']) {
      expect(screenFor(path).help.length).toBeGreaterThan(20);
    }
    expect(screenFor('/nowhere').title).toBe('OnzScore');
  });
  it('leaves the public landing and the welcome flow outside the shell', () => {
    expect(hasShell('/decouvrir')).toBe(false);
    expect(hasShell('/welcome')).toBe(false);
    expect(hasShell('/')).toBe(true);
    expect(hasShell('/predictions/12')).toBe(true);
  });
});

describe('FloatingBar', () => {
  const out = fr(<FloatingBar active="matches" />);
  const links = out.match(/<a [^>]*>/g) ?? [];

  it('has five 56px entries, in French', () => {
    expect(links).toHaveLength(5);
    for (const link of links) expect(link).toContain('h-14');
    for (const label of ['Matchs', 'En direct', 'VIP', 'Favoris', 'Analyses']) expect(out).toContain(`>${label}</span>`);
  });
  it('marks only the active entry: tint tile, pitch, bold', () => {
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(links[0]).toContain('bg-tint');
    expect(links[0]).toContain('font-bold text-pitch');
    expect(links[1]).not.toContain('bg-tint');
  });
  it('keeps gold for VIP alone', () => {
    expect(links.filter((link) => link.includes('text-gold-text'))).toHaveLength(1);
    expect(links[2]).toContain('href="/vip"');
  });
  it('floats: rounded bar with a shadow, inside a labelled nav', () => {
    expect(out).toContain('rounded-bar');
    expect(out).toContain('shadow-bar');
    expect(out).toContain('aria-label="Navigation principale"');
  });
});
