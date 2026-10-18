'use client';

import Link from 'next/link';
import { Moon } from 'lucide-react';
import { useWellbeing } from '@/hooks/useWellbeing';
import { useLocale } from '@/i18n/LocaleProvider';
import { cn } from '@/lib/utils';

/** The message shown in place of betting-related content during a pause. */
export function CalmNotice({ until, compact = false }: { until: string; compact?: boolean }) {
  const { t, intlLocale } = useLocale();
  const date = new Intl.DateTimeFormat(intlLocale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(until));
  return (
    <div className={cn('rounded-lg border border-border bg-card text-center', compact ? 'p-5' : 'px-6 py-12')}>
      <Moon className="mx-auto h-6 w-6 text-primary" aria-hidden="true" />
      <p className="mt-3 font-semibold">{t('Calm mode until {date}', { date })}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
        {t('You chose to take a break. Coupons, prices and the free pick are hidden until then. Match analysis and results stay available.')}
      </p>
      <Link href="/profile#wellbeing" className="mt-4 inline-block text-sm font-semibold text-primary hover:underline">{t('My budget and pauses')}</Link>
    </div>
  );
}

/**
 * Renders `children` normally, or the calm notice while the user's pause runs.
 * Signed-out visitors and users without a pause see the content unchanged.
 */
export function CalmGate({ children, compact = false }: { children: React.ReactNode; compact?: boolean }) {
  const { calm, data } = useWellbeing();
  if (calm && data?.calmUntil) return <CalmNotice until={data.calmUntil} compact={compact} />;
  return <>{children}</>;
}
