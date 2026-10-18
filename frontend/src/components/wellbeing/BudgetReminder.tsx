'use client';

import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { useWellbeing } from '@/hooks/useWellbeing';
import { formatBudget } from '@/stores/wellbeingStore';
import { useLocale } from '@/i18n/LocaleProvider';

/**
 * Home-page reminder: shown once the user has noted 80 % of the monthly
 * budget they set for themselves; at 100 % it suggests a pause.
 */
export function BudgetReminder() {
  const { t, intlLocale } = useLocale();
  const { data, calm } = useWellbeing();
  if (calm || !data?.monthlyBudget || data.usedRatio === null || data.usedRatio < 0.8) return null;

  const money = (n: number) => formatBudget(n, data.currency, intlLocale);
  const reached = data.usedRatio >= 1;
  return (
    <div role="status" className="flex flex-wrap items-start gap-3 rounded-xl border border-hold/40 bg-hold/10 p-4 text-sm">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-hold" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {reached ? t('You have reached your budget for this month.') : t('You have used {pct}% of your budget for this month.', { pct: Math.round(data.usedRatio * 100) })}
        </p>
        <p className="mt-0.5 text-muted-foreground">
          {t('{spent} noted out of {budget}.', { spent: money(data.spentThisMonth), budget: money(data.monthlyBudget) })}{' '}
          {reached ? t('A few days of break can help.') : t('Take it slow until the end of the month.')}
        </p>
      </div>
      <Link href="/profile#wellbeing" className="shrink-0 rounded-lg border border-hold/50 px-3 py-2 font-semibold hover:bg-hold/10">
        {reached ? t('Take a break') : t('See my budget')}
      </Link>
    </div>
  );
}
