'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { FolderCheck, Ticket as TicketIcon } from 'lucide-react';
import { myCouponsApi } from '@/lib/api';
import { logger } from '@/lib/logger';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/i18n/LocaleProvider';
import { formatRate } from '@/lib/trackRecord';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { EmptyState, ErrorState } from '@/components/common/StateMessage';
import { UserCouponCard } from '@/components/coupons/UserCouponCard';
import type { UserCouponsResponse } from '@/types';

/**
 * "Mes coupons": the coupons the user built and saved, kept on the account,
 * locked at their first kick-off and graded after the matches.
 */
export default function MyCouponsPage() {
  const { t } = useLocale();
  const { isAuthenticated, initialized } = useAuth();
  const [data, setData] = useState<UserCouponsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const retry = useCallback(() => { setLoading(true); setFailed(false); setReload((n) => n + 1); }, []);

  useEffect(() => {
    if (!initialized || !isAuthenticated) return;
    let alive = true;
    void myCouponsApi.list()
      .then(({ data: body }) => { if (alive) setData(body); })
      .catch((err) => { logger.error('Failed to load my coupons', err); if (alive) setFailed(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [initialized, isAuthenticated, reload]);

  const remove = async (id: number) => {
    try {
      await myCouponsApi.remove(id);
      retry();
    } catch (err) {
      logger.error('Failed to delete coupon', err);
      retry();
    }
  };

  const s = data?.summary;
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-4 py-6 md:px-6 md:py-8">
        <div className="flex items-center gap-2 label text-primary"><FolderCheck className="h-3.5 w-3.5" aria-hidden="true" /> {t('Coupons')}</div>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight md:text-4xl">{t('My coupons')}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground/80">
          {t('The coupons you build are saved on your account. Each one is locked at its first kick-off, then checked after the matches: won or lost, pick by pick.')}
        </p>
        <nav aria-label={t('Coupons')} className="mt-5 inline-flex rounded-lg border border-border p-1 text-sm">
          <Link href="/picks" className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground">
            <TicketIcon className="h-3.5 w-3.5" aria-hidden="true" /> {t("Today's coupons")}
          </Link>
          <span aria-current="page" className="rounded-md bg-primary px-3 py-1.5 font-semibold text-primary-foreground">{t('My coupons')}</span>
        </nav>

        <div className="mt-8">
          {!initialized ? null : !isAuthenticated ? (
            <EmptyState icon={FolderCheck} title={t('Sign in to see your coupons')} description={t('Your coupons are saved to your account and checked after the matches.')} action={<Link href="/login" className="text-sm font-semibold text-primary hover:underline">{t('Log in')}</Link>} />
          ) : loading ? (
            <div className="space-y-3">{[1, 2].map((i) => <LoadingSkeleton key={i} variant="card" />)}</div>
          ) : failed || !data ? (
            <ErrorState title={t('My coupons are temporarily unavailable.')} onRetry={retry} />
          ) : data.coupons.length === 0 ? (
            <EmptyState
              icon={FolderCheck}
              title={t('No coupon yet')}
              description={t('Open a match, tap the picks you like, then “Save my coupon”. We will tell you if it won.')}
              action={<Link href="/picks#signal-set-builder" className="text-sm font-semibold text-primary hover:underline">{t('Build my coupon')}</Link>}
            />
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
                <div className="bg-card p-4"><div className="label">{t('Your points')}</div><div className="num mt-2 text-2xl font-semibold text-primary">{s!.points}</div><div className="mt-1 text-xs text-muted-foreground">{t('10 per pick of a winning coupon')}</div></div>
                <div className="bg-card p-4"><div className="label">{t('Coupons won')}</div><div className="num mt-2 text-2xl font-semibold">{s!.won} <span className="text-base text-muted-foreground">/ {s!.won + s!.lost}</span></div><div className="mt-1 text-xs text-muted-foreground">{formatRate(s!.win_rate)}</div></div>
                <div className="bg-card p-4"><div className="label">{t('Awaiting result')}</div><div className="num mt-2 text-2xl font-semibold">{s!.pending}</div></div>
                <div className="bg-card p-4"><div className="label">{t('Total coupons')}</div><div className="num mt-2 text-2xl font-semibold">{s!.total}</div></div>
              </div>
              <div className="space-y-4">{data.coupons.map((c) => <UserCouponCard key={c.id} coupon={c} onDelete={remove} />)}</div>
              <p className="text-xs text-muted-foreground">{t('Points have no money value: this mode is for learning, not betting.')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
