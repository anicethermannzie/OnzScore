'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { useLocale } from '@/i18n/LocaleProvider';
import workspace from '@/components/shell/workspace.module.css';

/** Onboarding shares the app's dark tokens without the workspace navigation. */
export function WelcomeLayout({ children }: { children: ReactNode }) {
  const { locale, setLocale, t } = useLocale();
  return (
    <div className={`${workspace.workspace} !pb-0`} data-workspace>
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex min-h-20 max-w-4xl items-center justify-between gap-3 px-4">
          <Link href="/" aria-label="OnzScore" className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"><BrandLogo /></Link>
          <div role="group" aria-label={t('Language')} className="flex shrink-0 rounded-lg bg-muted p-1">
            {(['fr', 'en'] as const).map(code => <button key={code} type="button" lang={code} aria-pressed={locale === code} onClick={() => setLocale(code)}
              className={`min-h-11 min-w-11 rounded-md text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${locale === code ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{code.toUpperCase()}</button>)}
          </div>
        </div>
      </header>
      <main id="main-content">{children}</main>
    </div>
  );
}
