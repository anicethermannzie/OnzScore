'use client';

import { cn } from '@/lib/utils';
import { LOCALES } from './config';
import { useLocale } from './LocaleProvider';

export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, t } = useLocale();
  return (
    <div role="group" aria-label={t('Language')} className={cn('flex items-center rounded border border-border font-mono text-[11px]', className)}>
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => setLocale(code)}
          aria-pressed={locale === code}
          className={cn(
            'px-2 py-1 uppercase tracking-wide transition-colors',
            locale === code ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
