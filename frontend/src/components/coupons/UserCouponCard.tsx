'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, CircleSlash, Clock3, Lock, Trash2, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLocale } from '@/i18n/LocaleProvider';
import { useMarketLabel } from '@/i18n/marketLabels';
import { tk } from '@/i18n/translate';
import type { CouponLegResult, UserCoupon } from '@/types';

export const RESULT = {
  won: { icon: CheckCircle2, label: tk('Won'), className: 'text-up', badge: 'border-up/40 bg-up/10 text-up' },
  lost: { icon: XCircle, label: tk('Lost'), className: 'text-down', badge: 'border-down/40 bg-down/10 text-down' },
  void: { icon: CircleSlash, label: tk('Void'), className: 'text-muted-foreground', badge: 'border-border bg-muted text-muted-foreground' },
  pending: { icon: Clock3, label: tk('Pending'), className: 'text-muted-foreground', badge: 'border-border bg-muted/50 text-foreground/80' },
} as const satisfies Record<CouponLegResult, unknown>;

/** One saved coupon with the result of each pick. */
export function UserCouponCard({ coupon, onDelete }: { coupon: UserCoupon; onDelete: (id: number) => Promise<void> }) {
  const { t, intlLocale } = useLocale();
  const ml = useMarketLabel();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const r = RESULT[coupon.status];
  const StatusIcon = r.icon;
  const fmt = (iso: string) => new Intl.DateTimeFormat(intlLocale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

  const remove = async () => {
    setDeleting(true);
    try { await onDelete(coupon.id); } finally { setDeleting(false); setConfirming(false); }
  };

  return (
    <article className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-3">
          <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold', r.badge)}>
            <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" /> {t(r.label)}
          </span>
          <span className="label">{t('{n} picks', { n: coupon.legs.length })} · {t('saved {date}', { date: fmt(coupon.created_at) })}</span>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span>{t('Odds')} <span className="num font-semibold">{coupon.combined_odds.toFixed(2)}</span></span>
          <span className="text-muted-foreground">{t('Probability')} <span className="num font-semibold text-foreground">{Math.round(coupon.combined_probability * 100)}%</span></span>
        </div>
      </header>

      <ul className="divide-y divide-border">
        {coupon.legs.map((leg, i) => {
          const lr = RESULT[leg.result];
          const Icon = lr.icon;
          return (
            <li key={`${leg.fixture_id}-${i}`} className="flex items-center gap-3 px-4 py-2.5">
              <Icon className={cn('h-4 w-4 shrink-0', lr.className)} aria-label={t(lr.label)} />
              <div className="min-w-0 flex-1">
                <Link href={`/predictions/${leg.fixture_id}`} className="block truncate text-sm font-medium hover:text-primary">{leg.match}</Link>
                <p className="truncate text-xs text-muted-foreground">
                  {ml(leg.market)} · <span className="font-semibold text-foreground/90">{ml(leg.selection)}</span>
                  {!leg.market_key && <span className="ml-1 italic">({t('cannot be checked from the score')})</span>}
                </p>
              </div>
              <span className="num shrink-0 text-sm">{leg.odds.toFixed(2)}</span>
            </li>
          );
        })}
      </ul>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
        {coupon.status === 'won' && coupon.points > 0 ? (
          <span className="font-semibold text-up">{t('+{n} points', { n: coupon.points })}</span>
        ) : coupon.locked ? (
          <span className="inline-flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" aria-hidden="true" />{t('Locked since the first kick-off')}</span>
        ) : (
          <span>{t('First match: {date}', { date: fmt(coupon.first_kickoff) })}</span>
        )}
        {!coupon.locked && (
          confirming ? (
            <span className="flex items-center gap-2">
              <span>{t('Delete this coupon?')}</span>
              <button type="button" onClick={() => void remove()} disabled={deleting} className="rounded border border-down/50 px-2 py-1 font-semibold text-down hover:bg-down/10 disabled:opacity-60">{t('Delete')}</button>
              <button type="button" onClick={() => setConfirming(false)} className="rounded border border-border px-2 py-1 hover:bg-muted">{t('Cancel')}</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="inline-flex items-center gap-1.5 hover:text-down">
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> {t('Delete')}
            </button>
          )
        )}
      </footer>
    </article>
  );
}
