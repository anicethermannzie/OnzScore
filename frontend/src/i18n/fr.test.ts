import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fr } from './fr';
import { resolveLocale } from './config';
import { translate } from './translate';

const SRC = join(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== 'fr.ts' ? [path] : [];
  });
}

// t('…'), t("…"), tk('…'), and t(`…`) without interpolation.
const CALL = /\b(?:t|tk)\(\s*(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\$])*)`)/g;

function keysInSource(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of files(SRC)) {
    const text = readFileSync(file, 'utf8');
    for (const m of Array.from(text.matchAll(CALL))) {
      const raw = m[1] ?? m[2] ?? m[3] ?? '';
      const key = raw.replace(/\\(['"`\\])/g, '$1');
      if (!found.has(key)) found.set(key, file.slice(SRC.length + 1));
    }
  }
  return found;
}

describe('French translations', () => {
  const keys = keysInSource();

  it('cover every string passed to t() / tk()', () => {
    const missing = Array.from(keys).filter(([key]) => !(key in fr)).map(([key, file]) => `${file}: ${key}`);
    expect(missing).toEqual([]);
  });

  it('keep the same {placeholders} as the English source', () => {
    const vars = (s: string) => Array.from(s.matchAll(/\{(\w+)\}/g)).map((m) => m[1]).sort().join(',');
    const broken = Object.entries(fr).filter(([en, f]) => vars(en) !== vars(f)).map(([en]) => en);
    expect(broken).toEqual([]);
  });

  it('has no empty translations', () => {
    expect(Object.entries(fr).filter(([, f]) => !f.trim()).map(([en]) => en)).toEqual([]);
  });
});

describe('locale helpers', () => {
  it('prefers the cookie, then Accept-Language, then English', () => {
    expect(resolveLocale('fr', 'en-US')).toBe('fr');
    expect(resolveLocale(undefined, 'fr-CI,fr;q=0.9,en;q=0.8')).toBe('fr');
    expect(resolveLocale(undefined, 'de-DE,en;q=0.5')).toBe('en');
    expect(resolveLocale('xx', 'es')).toBe('en');
    expect(resolveLocale(undefined, null)).toBe('en');
  });

  it('interpolates and falls back to English', () => {
    expect(translate('en', 'Hello {name}', { name: 'Anicet' })).toBe('Hello Anicet');
    expect(translate('fr', 'Language')).toBe('Langue');
    expect(translate('fr', 'Not in the dictionary')).toBe('Not in the dictionary');
  });
});
