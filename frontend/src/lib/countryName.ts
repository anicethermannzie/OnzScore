import { tk } from '@/i18n/translate';

/**
 * API-Football sends country names in English, hyphenated ("Czech-Republic"), and the flag URL
 * carries the ISO code ("…/flags/at.svg"). The localised name comes from the browser's own region
 * names (Intl.DisplayNames) using that code; what has no ISO code (England, Scotland, "World"…)
 * goes through the i18n dictionary. The tk() calls below only register those keys for translation.
 */
export const NON_ISO_COUNTRIES = [
  tk('England'), tk('Scotland'), tk('Wales'), tk('Northern Ireland'),
  tk('World'), tk('Europe'), tk('Africa'), tk('Asia'), tk('South America'), tk('North America'), tk('Oceania'),
];

const FLAG_CODE = /\/([a-z]{2})\.(?:svg|png)(?:\?.*)?$/i;

export function countryName(
  country: string,
  flagUrl: string | null | undefined,
  intlLocale: string,
  t: (text: string) => string,
): string {
  const code = flagUrl?.match(FLAG_CODE)?.[1]?.toUpperCase();
  if (code && code !== 'ZZ') {
    try {
      const name = new Intl.DisplayNames([intlLocale], { type: 'region' }).of(code);
      if (name && name !== code) return name;
    } catch { /* unknown code: fall through to the dictionary */ }
  }
  return t(country.replace(/-/g, ' '));
}
