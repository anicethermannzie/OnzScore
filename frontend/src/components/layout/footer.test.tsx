import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { Footer } from './Footer';
import { Input } from '@/components/ui/input';
import { formatBudget } from '@/stores/wellbeingStore';

const source = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8');
const fr = (node: React.ReactElement) => renderToStaticMarkup(<LocaleProvider initialLocale="fr">{node}</LocaleProvider>);

describe('compact footer', () => {
  const out = fr(<Footer />);
  it('keeps the legal links and the 18+ notice, with no old product links', () => {
    for (const href of ['/terms', '/privacy', '/responsible-gaming', '/contact']) expect(out).toContain(`href="${href}"`);
    expect(out).toContain('18+');
    expect(out).toContain('accepte aucun pari');
    for (const old of ['Aujourd’hui', 'Coupons', 'Compétitions', 'Tarifs']) expect(out).not.toContain(old);
  });
  it('has touch-size links and no tiny text, no cards, no spaced capitals', () => {
    expect(out).toContain('min-h-11');
    expect(source('components/layout/Footer.tsx')).not.toMatch(/text-\[(9|10|11|12)px\]|\buppercase\b|tracking-|rounded-lg border|bg-card/);
  });
});

describe('fields are 44px high and 16px (no zoom on iPhone)', () => {
  it('the shared Input', () => {
    const out = renderToStaticMarkup(<Input />);
    expect(out).toContain('h-11');
    expect(out).toContain('text-[16px]');
    expect(out.match(/class="([^"]*)"/)?.[1].split(' ')).not.toContain('text-sm');
  });
  it('the wellbeing fields have a visible label and no text-sm input', () => {
    const src = source('components/wellbeing/WellbeingCard.tsx');
    expect(src).toMatch(/<Field id="budget"/);
    expect(src).toMatch(/<Field id="spend"/);
    expect(src).toMatch(/<Field id="spend-note"/);
    expect(src).not.toMatch(/<input[^>]*text-sm/);
    expect(src).not.toMatch(/<input[^>]*placeholder=/);
    expect(src).not.toMatch(/\bpx-3 py-2\b/); // old 36px buttons
  });
});

describe('formatBudget writes the dollar as $ in French too', () => {
  it('uses the narrow symbol for USD only', () => {
    expect(formatBudget(100, 'USD', 'fr-FR')).toMatch(/^100\s\$$/);
    expect(formatBudget(100, 'USD', 'en-GB')).toBe('$100');
    expect(formatBudget(15000, 'XOF', 'fr-FR')).toMatch(/15\s?000\sF\s?CFA/);
  });
});
