'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { enGB, fr as frDateLocale, type Locale as DateFnsLocale } from 'date-fns/locale';
import { LOCALE_COOKIE, type Locale } from './config';
import { translate, type TranslateVars } from './translate';

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (text: string, vars?: TranslateVars) => string;
  /** BCP-47 tag for Intl / toLocaleString. */
  intlLocale: string;
  /** Pass as { locale: dateLocale } to date-fns format(). */
  dateLocale: DateFnsLocale;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ initialLocale, children }: { initialLocale: Locale; children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      document.documentElement.lang = next;
    } catch { /* cookie is a convenience; the UI already switched */ }
  }, []);

  const value = useMemo<LocaleContextValue>(() => ({
    locale,
    setLocale,
    t: (text, vars) => translate(locale, text, vars),
    intlLocale: locale === 'fr' ? 'fr-FR' : 'en-GB',
    dateLocale: locale === 'fr' ? frDateLocale : enGB,
  }), [locale, setLocale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

const FALLBACK: LocaleContextValue = {
  locale: 'en',
  setLocale: () => {},
  t: (text, vars) => translate('en', text, vars),
  intlLocale: 'en-GB',
  dateLocale: enGB,
};

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext) ?? FALLBACK;
}

/** Shorthand: const t = useT(); t('Matches') */
export function useT() {
  return useLocale().t;
}
