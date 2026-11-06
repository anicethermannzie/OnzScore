'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useLocale } from '@/i18n/LocaleProvider';
import { BottomBar } from '@/components/home-screen/BottomBar';
import { CalmNoticeGate } from '@/components/home-screen/CalmLine';
import { HomeHeader } from '@/components/home-screen/HomeHeader';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { ResultRows, TodayCoupons, WeekendRows } from './CouponRows';

/**
 * The Analyses tab: the day's coupons, the weekend ticket and how past coupons ended, as plain rows.
 * Coupons are hidden during a pause (calm mode), like on the previous home; match analysis stays.
 */
export function AnalysesScreen() {
  const { t } = useLocale();
  const username = useAuthStore((s) => s.user?.username ?? null);
  const signedIn = useAuthStore((s) => s.isAuthenticated);

  return (
    <div className="bg-white text-ink">
      <div className="mx-auto w-full max-w-[560px]">
        <HomeHeader username={username} />
        <h1 className="border-b border-chalk px-5 pb-3 pt-1 font-display text-[22px] font-bold leading-tight text-ink">{t('Analyses')}</h1>

        <CalmNoticeGate>
          <TodayCoupons signedIn={signedIn} />
          <WeekendRows signedIn={signedIn} />
          <ResultRows days={3} />
        </CalmNoticeGate>

        <div className="px-5 pt-4">
          <Link href="/predictions" className="flex min-h-[72px] items-center justify-between gap-3 border-y border-chalk py-3 text-[15px] font-bold text-pitch">
            {t("All of today's analyses")}
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
        <HomeLegal />
      </div>
      <BottomBar active="analyses" signedIn={signedIn} />
    </div>
  );
}
