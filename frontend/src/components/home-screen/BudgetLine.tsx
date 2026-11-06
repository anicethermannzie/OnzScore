'use client';

import Link from 'next/link';
import { useWellbeing } from '@/hooks/useWellbeing';
import { useLocale } from '@/i18n/LocaleProvider';

/**
 * The budget reminder, kept on the home for as long as the user has set a monthly budget
 * (responsible-play feature: it must not disappear). A sober line: a chalk rule, secondary text,
 * a link to the tracking. Hidden during a pause (calm mode shows its own notice instead).
 */
export function BudgetLine() {
  const { t } = useLocale();
  const { data, calm } = useWellbeing();
  if (calm || !data?.monthlyBudget || data.usedRatio === null) return null;

  const reached = data.usedRatio >= 1;
  const message = reached
    ? `${t('You have reached your budget for this month.')} ${t('A few days of break can help.')}`
    : t('You have used {pct}% of your budget for this month.', { pct: Math.round(data.usedRatio * 100) });

  return (
    <div role="status" className="mx-5 mt-4 flex items-center justify-between gap-3 border-t border-chalk pt-1 text-[13.5px] text-ink-muted">
      <p className="min-w-0 flex-1 leading-snug">{message}</p>
      <Link href="/profile#wellbeing" className="flex min-h-11 shrink-0 items-center font-bold text-pitch underline underline-offset-2">
        {t('See my tracking')}
      </Link>
    </div>
  );
}
