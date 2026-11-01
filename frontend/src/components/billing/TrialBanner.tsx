'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Crown } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useHydrated } from '@/hooks/useHydrated';
import { useLocale } from '@/i18n/LocaleProvider';
import { VipText } from '@/components/common/VipText';
import { formatDistance } from 'date-fns';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Shown while the 3-day VIP trial every new account gets is running: how long
 * is left (the real end date, never a made-up countdown) and how to keep VIP.
 * Hidden for paying VIPs and once the trial is over.
 */
export function TrialBanner() {
  const { t, dateLocale } = useLocale();
  const { user } = useAuth();
  const mounted = useHydrated();
  // Read once per visit: the banner shows the real end date, it does not tick.
  const [now] = useState(() => Date.now());
  if (!mounted || !user || user.plan === 'vip' || !user.trialEndsAt) return null;
  const ends = new Date(user.trialEndsAt);
  const left = ends.getTime() - now;
  if (!(left > 0)) return null;

  const remaining = formatDistance(ends, now, { locale: dateLocale });
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-vip/40 bg-vip/[0.06] px-4 py-3">
      <p className="text-sm">
        <VipText>{left < DAY_MS
          ? t('Your free VIP trial ends in {left}.', { left: remaining })
          : t('Free VIP trial: {left} left, every feature included.', { left: remaining })}</VipText>
      </p>
      <Link href="/vip" className="inline-flex items-center gap-1.5 rounded-lg bg-vip px-3 py-1.5 text-xs font-semibold text-vip-foreground hover:brightness-110">
        <Crown className="h-3.5 w-3.5" aria-hidden="true" /> {t('Keep VIP')}
      </Link>
    </div>
  );
}
