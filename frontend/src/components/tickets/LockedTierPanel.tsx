'use client';

import Link from 'next/link';
import { Crown, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useT } from '@/i18n/LocaleProvider';
import { TIER_META } from '@/components/tickets/TierSelector';
import type { TicketTierKey } from '@/types';
import { VipText } from '@/components/common/VipText';

/** Tiers a free plan never receives (prediction-service entitlements.FREE_TIERS). */
export const VIP_TIERS: TicketTierKey[] = ['safe', 'moderate', 'risky'];

/**
 * Shown to a free viewer instead of a VIP coupon. `availableToday` comes from
 * the server's `locked_tiers`, so "a coupon is ready" is never a guess and the
 * coupon's legs are never sent.
 */
export function LockedTierPanel({ tier, availableToday, compact = false }: { tier: TicketTierKey; availableToday: boolean; compact?: boolean }) {
  const t = useT();
  const meta = TIER_META[tier];
  const name = t(meta.label);
  return (
    <div className={cn('rounded-lg border border-vip/30 bg-vip/[0.04] text-center', compact ? 'p-4' : 'px-6 py-12')}>
      <div className="flex items-center justify-center gap-2">
        <Lock className="h-4 w-4 text-gold-text" />
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-gold-text">VIP</span>
      </div>
      <p className="mt-3 text-sm font-semibold text-foreground">
        {availableToday ? t('The {name} coupon for today is ready.', { name }) : t('The {name} coupon is reserved for VIP.', { name })}
      </p>
      <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
        <VipText>{t('Your free account includes the Steady coupon. Switch to VIP to see the Balanced, Bold and Long Shot coupons.')}</VipText>
      </p>
      <Link href="/vip" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-vip px-4 py-2.5 text-sm font-semibold text-vip-foreground transition hover:brightness-110">
        <Crown className="h-4 w-4" /> {t('Go VIP to see this coupon')}
      </Link>
    </div>
  );
}
