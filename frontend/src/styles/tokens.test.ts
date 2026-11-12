import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import config from '../../tailwind.config';

const css = readFileSync(fileURLToPath(new URL('./globals.css', import.meta.url)), 'utf8');
const extend = config.theme?.extend as Record<string, any>;
const colors = extend.colors as Record<string, any>;

const cssVar = (name: string) => {
  const m = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`--${name} missing from globals.css`);
  return m[1].trim();
};

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const hslToHex = (value: string) => {
  const [h, s, l] = value.replace(/%/g, '').split(/\s+/).map(Number);
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
};
const close = (a: string, b: string) => rgb(a).every((v, i) => Math.abs(v - rgb(b)[i]) <= 3);

describe('brand palette: Tailwind and CSS variables agree', () => {
  const pairs: [string, string, string][] = [
    ['ink', colors.ink.DEFAULT, '#10231C'],
    ['muted-text', colors.ink.muted, '#54645E'],
    ['chalk', colors.chalk, '#CFDCD4'],
    ['pitch', colors.pitch.DEFAULT, '#0A4F3A'],
    ['pitch-2', colors.pitch[2], '#0C5A43'],
    ['mint', colors.mint, '#12C892'],
    ['gold', colors.gold.DEFAULT, '#C99A2E'],
    ['gold-text', colors.gold.text, '#85601C'],
    ['gold-bg', colors.gold.bg, '#FBF4E2'],
    ['loss', colors.loss, '#E4A29C'],
  ];
  it.each(pairs)('--%s', (name, fromTailwind, expected) => {
    expect(fromTailwind).toBe(expected);
    expect(cssVar(name).split(/\s/)[0].toUpperCase()).toBe(expected);
  });

  it('the old VIP token is now the brand gold', () => {
    expect(colors.vip.DEFAULT).toBe(colors.gold.DEFAULT);
  });
});

describe('shadcn semantic tokens resolve to the brand palette', () => {
  it('app field is white and there is no dark theme', () => {
    expect(hslToHex(cssVar('background'))).toBe('#FFFFFF');
    expect(css).not.toMatch(/\.dark\s*\{/);
    expect(css).toContain('color-scheme: light');
  });
  it.each([
    ['foreground', '#10231C'],
    ['muted-foreground', '#54645E'],
    ['border', '#CFDCD4'],
    ['primary', '#0A4F3A'],
    ['muted', '#EEF4F1'],
  ])('--%s ~ %s', (name, hex) => {
    expect(close(hslToHex(cssVar(name)), hex)).toBe(true);
  });
});

describe('typography', () => {
  it('uses Manrope for text and titles, with system fallbacks', () => {
    const fam = extend.fontFamily;
    expect(fam.sans).toEqual(['var(--font-body)', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif']);
    expect(fam.display).toEqual(['var(--font-display)', 'Georgia', '"Times New Roman"', 'serif']);
    const layout = readFileSync(fileURLToPath(new URL('../app/layout.tsx', import.meta.url)), 'utf8');
    expect(layout).toMatch(/Manrope/);
    expect(layout).toMatch(/variable:\s*['"]--font-body['"]/);
    expect(css).toMatch(/--font-display:\s*var\(--font-body\)/);
    expect(layout).not.toMatch(/Plus_Jakarta_Sans|Fraunces/);
  });
  it('has no monospace face: font-mono resolves to the sans stack, figures use tabular-nums', () => {
    expect(extend.fontFamily.mono).toEqual(extend.fontFamily.sans);
    const layout = readFileSync(fileURLToPath(new URL('../app/layout.tsx', import.meta.url)), 'utf8');
    expect(layout).not.toMatch(/JetBrains|--font-mono/);
    expect(css).not.toMatch(/monospace|--font-mono/);
    expect(css).toMatch(/\.font-mono[\s\S]*?font-variant-numeric:\s*tabular-nums/);
  });
  it('caps weights at 700', () => {
    expect(extend.fontWeight).toEqual({ extrabold: '700', black: '700' });
  });
  it('turns font smoothing on', () => {
    expect(css).toMatch(/@apply[^;]*\bantialiased\b/);
  });
  it('respects reduced motion', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });
});

describe('radii and shadows', () => {
  it('matches the spec', () => {
    expect(extend.borderRadius).toMatchObject({ hero: '24px', block: '20px', btn: '14px' });
    expect(extend.boxShadow.hero).toBe('0 22px 44px -28px rgba(10,79,58,.6)');
    expect(extend.boxShadow.gold).toBe('0 20px 40px -26px rgba(133,96,28,.7)');
  });
});

describe('contrast (WCAG)', () => {
  it('secondary text reaches 4.5:1 on white and on the quiet fill', () => {
    expect(contrast('#54645E', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#54645E', '#EEF4F1')).toBeGreaterThanOrEqual(4.5);
  });
  it('primary text, links and key figures are readable', () => {
    expect(contrast('#10231C', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#0A4F3A', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', '#0A4F3A')).toBeGreaterThanOrEqual(4.5);
  });
  it('VIP text and button label are readable', () => {
    expect(contrast('#85601C', '#FBF4E2')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#271A04', '#E6C46A')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#271A04', '#C08F27')).toBeGreaterThanOrEqual(4.5);
  });
  it('ink on mint is readable; mint and gold alone are NOT text colours on white', () => {
    expect(contrast('#10231C', '#12C892')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#12C892', '#FFFFFF')).toBeLessThan(3);
    expect(contrast('#C99A2E', '#FFFFFF')).toBeLessThan(3);
  });
  it('the error colour is readable on white', () => {
    expect(contrast(hslToHex(cssVar('destructive')), '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
  });
});
