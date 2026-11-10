'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FolderCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { myCouponsApi } from '@/lib/api';
import { logger } from '@/lib/logger';
import { useAuthStore } from '@/stores/authStore';
import { useBetSlipStore } from '@/stores/betSlipStore';
import { useLocale } from '@/i18n/LocaleProvider';
import { RESULT } from '@/components/coupons/UserCouponCard';
import type { UserCoupon } from '@/types';

/**
 * "Mes coupons", short version, next to the builder: the last saved coupons
 * and how they did, so building and checking happen on the same page.
 */
export function RecentCoupons() {
  const { t, intlLocale } = useLocale();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const savedCount = useBetSlipStore((s) => s.savedCount);
  const [coupons, setCoupons] = useState<UserCoupon[] | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    let alive = true;
    myCouponsApi.list()
      .then(({ data }) => { if (alive) setCoupons(data.coupons.slice(0, 3)); })
      .catch((err) => { logger.error('Failed to load recent coupons', err); if (alive) setCoupons([]); });
    return () => { alive = false; };
  }, [isAuthenticated, savedCount]);

  const fmt = (iso: string) => new Intl.DateTimeFormat(intlLocale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold"><FolderCheck className="h-4 w-4 text-primary" aria-hidden="true" /> {t('My coupons')}</h3>
        {isAuthenticated && <Link href="/my-coupons" className="text-xs font-semibold text-primary hover:underline">{t('See all')}</Link>}
      </div>

      {!isAuthenticated ? (
        <p className="mt-3 text-xs text-muted-foreground">
          <Link href="/login" className="font-semibold text-primary hover:underline">{t('Log in')}</Link>{' '}{t('to save your coupons and see if they win.')}
        </p>
      ) : coupons === null ? (
        <div className="mt-3 space-y-2" aria-busy="true">{[1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded bg-muted/40" />)}</div>
      ) : coupons.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">{t('Your saved coupons will appear here, checked after the matches.')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {coupons.map((c) => {
            const r = RESULT[c.status];
            const Icon = r.icon;
            return (
              <li key={c.id}>
                <Link href="/my-coupons" className="flex items-center gap-3 py-2.5 hover:opacity-80">
                  <Icon className={cn('h-4 w-4 shrink-0', r.className)} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">{c.legs.map((l) => l.match).join(' · ')}</span>
                    <span className="block text-[13px] text-muted-foreground">{t('{n} picks', { n: c.legs.length })} · {fmt(c.first_kickoff)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={cn('block text-[13px] font-semibold', r.className)}>{t(r.label)}</span>
                    <span className="num block text-xs">{Math.round(c.combined_probability * 100)}{'\u00A0'}%</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
