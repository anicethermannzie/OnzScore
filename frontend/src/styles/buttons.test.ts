import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../../tailwind.config';

const srcDir = fileURLToPath(new URL('..', import.meta.url));
const css = readFileSync(join(srcDir, 'styles/globals.css'), 'utf8');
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

describe('solid buttons: the label is readable on its fill (WCAG AA, 4.5:1)', () => {
  const pairs: [string, string, string][] = [
    ['primary / primary-foreground', hslToHex(cssVar('primary')), hslToHex(cssVar('primary-foreground'))],
    ['destructive / destructive-foreground', hslToHex(cssVar('destructive')), hslToHex(cssVar('destructive-foreground'))],
    ['vip fill / vip-foreground', colors.vip.DEFAULT, colors.vip.foreground],
    ['gold button, top of gradient', '#E6C46A', '#271A04'],
    ['gold button, bottom of gradient', '#C08F27', '#271A04'],
    ['gold-text on gold-bg', colors.gold.text, colors.gold.bg],
    ['pitch outline button on white', colors.pitch.DEFAULT, '#FFFFFF'],
  ];
  it.each(pairs)('%s', (_name, fill, label) => {
    expect(contrast(fill, label)).toBeGreaterThanOrEqual(4.5);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [full] : [];
  });
}

describe('no dark label on a solid brand fill', () => {
  // The login button once kept `text-foreground` (written for the old bright green) on the new
  // deep-green primary: ink on pitch, unreadable. A solid fill takes its own foreground token.
  const SOLID_FILL = /\bbg-(primary|destructive|pitch|vip)(?![\w/-])/;
  const DARK_LABEL = /\btext-(foreground|ink|ink-muted|black|background|muted-foreground)(?![\w-])/;

  it('finds none in the source', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(srcDir)) {
      readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
        // One class string at a time: `on ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'` is fine.
        // Innermost literals only, so a template's `${a ? '…' : '…'}` branches are read separately too.
        const strings = line.match(/(['"])[^'"`$]*\1/g) ?? [];
        if (strings.some((s) => SOLID_FILL.test(s) && DARK_LABEL.test(s))) offenders.push(`${relative(srcDir, file)}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
