'use client';

import Link from 'next/link';
import { useWellbeing } from '@/hooks/useWellbeing';
import { useLocale } from '@/i18n/LocaleProvider';

/**
 * The budget reminder, kept on the home for as long as the user has set a monthly budget
 * (responsible-play feature: it must not disappear). Below 80% it is discreet: secondary text,
 * no link. From 80% the percentage is in bold ink and the link to the tracking appears.
 * Hidden during a pause (calm mode shows its own notice instead).
 */
const MARK = '\u0000';
const ALERT_RATIO = 0.8;

export function BudgetLine() {
  const { t } = useLocale();
  const { data, calm } = useWellbeing();
  if (calm || !data?.monthlyBudget || data.usedRatio === null) return null;

  const ratio = data.usedRatio;
  const alert = ratio >= ALERT_RATIO;
  const strong = 'font-bold text-ink';

  let message: React.ReactNode;
  if (ratio >= 1) {
    message = (
      <>
        <span className={strong}>{t('You have reached your budget for this month.')}</span>{' '}
        {t('A few days of break can help.')}
      </>
    );
  } else {
    // Translate with a marker so the percentage (and its % sign) can be emphasised in any language.
    const [before, after = ''] = t('You have used {pct}% of your budget for this month.', { pct: MARK }).split(MARK);
    const sign = (after.match(/^\s*%/)?.[0] ?? '').replace(/\s+/, '\u00A0');
    const rest = after.replace(/^\s*%/, '');
    const pct = `${Math.round(ratio * 100)}${sign}`;
    message = (
      <>
        {before}
        {alert ? <span className={strong}>{pct}</span> : pct}
        {rest}
      </>
    );
  }

  return (
    <div role="status" className="mx-3.5 mt-3 flex items-center justify-between gap-3 rounded-card border border-chalk bg-surface px-4 py-1 text-[13.5px] text-ink-muted">
      <p className={`min-w-0 flex-1 leading-snug ${alert ? 'py-2' : 'py-1'}`}>{message}</p>
      {alert && (
        <Link href="/profile#wellbeing" className="flex min-h-11 shrink-0 items-center font-bold text-pitch underline underline-offset-2">
          {t('See my tracking')}
        </Link>
      )}
    </div>
  );
}
