import { fr } from './fr';
import type { Locale } from './config';

export type TranslateVars = Record<string, string | number>;

/**
 * Keys are the English source strings, so English needs no dictionary and an
 * untranslated string falls back to readable English rather than a key.
 * `{name}` placeholders are filled from vars in both languages.
 */
export function translate(locale: Locale, text: string, vars?: TranslateVars): string {
  const template = locale === 'fr' ? fr[text] ?? text : text;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

/**
 * Marks an English string defined outside a component (module-level arrays,
 * config) for translation. It returns the text unchanged; translate it where
 * it is rendered with t(value). The completeness test picks these up.
 */
export const tk = <T extends string>(text: T): T => text;
