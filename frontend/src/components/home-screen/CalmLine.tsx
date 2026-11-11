'use client';

import Link from 'next/link';
import { useWellbeing } from '@/hooks/useWellbeing';
import { useLocale } from '@/i18n/LocaleProvider';

/**
 * Calm mode: while the user's pause runs, the free pick and the coupons are hidden and this
 * notice takes their place (same rule as the previous home). Match analysis and results stay.
 * Renders `children` otherwise, so it can wrap whatever must be hidden during a pause.
 */
export function CalmNoticeGate({ children }: { children: React.ReactNode }) {
  const { t, intlLocale } = useLocale();
  const { calm, data } = useWellbeing();
  if (!calm || !data?.calmUntil) return <>{children}</>;

  const date = new Intl.DateTimeFormat(intlLocale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(data.calmUntil));
  return (
    <section className="mx-3.5 mt-3 rounded-card border border-chalk bg-surface px-4 pt-3" data-testid="calm-notice">
      <p className="text-[15px] font-bold text-ink">{t('Calm mode until {date}', { date })}</p>
      <p className="mt-1 text-[13.5px] leading-snug text-ink-muted">
        {t('You chose to take a break. Combos, prices and the free pick are hidden until then. Match analysis and results stay available.')}
      </p>
      <Link href="/profile#wellbeing" className="flex min-h-11 items-center text-[13.5px] font-bold text-pitch underline underline-offset-2">
        {t('My budget and pauses')}
      </Link>
    </section>
  );
}
