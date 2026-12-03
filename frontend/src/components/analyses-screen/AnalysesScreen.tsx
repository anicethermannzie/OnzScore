'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useLocale } from '@/i18n/LocaleProvider';
import { CalmNoticeGate } from '@/components/home-screen/CalmLine';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { ResultRows, TodayCoupons, WeekendRows } from './CouponRows';
import { CouponUpdates } from '@/components/tickets/CouponUpdates';

/**
 * The Analyses tab: the day's coupons, the weekend ticket and how past coupons ended, as plain rows.
 * Coupons are hidden during a pause (calm mode), like on the previous home; match analysis stays.
 */
export function AnalysesScreen() {
  const { t } = useLocale();
  const signedIn = useAuthStore((s) => s.isAuthenticated);

  return (
    <div className="mx-3.5 mt-3 overflow-hidden rounded-card border border-chalk bg-surface text-ink">
      <div className="mx-auto w-full max-w-[560px]">

        <CalmNoticeGate>
          <TodayCoupons signedIn={signedIn} />
          <WeekendRows signedIn={signedIn} />
          <CouponUpdates history />
          <div id="coupon-results" className="scroll-mt-24"><ResultRows days={7} /></div>
        </CalmNoticeGate>

        <div className="px-5 pt-4">
          <Link href="/predictions" className="flex min-h-[72px] items-center justify-between gap-3 border-y border-chalk py-3 text-[15px] font-bold text-pitch">
            {t("All of today's analyses")}
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
        <HomeLegal />
      </div>
    </div>
  );
}
