'use client';

import Link from 'next/link';
import { Crown, Lock } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import { VipText } from '@/components/common/VipText';

/**
 * The markets a free account does not receive (see prediction-service
 * src/services/entitlements.py FREE_MARKET_FIELDS). Only their NAMES are shown:
 * the server never sends their probabilities to a free caller, so there is
 * nothing to hide here, only something to advertise.
 */
// The two markets the free pick of the day also shows; on that match they are
// served, so they are left out of the locked list (by their market id).
const FREE_PICK_EXTRAS: Record<string, string> = {
  [tk('Both teams score')]: 'both_teams_to_score',
  [tk('Total goals')]: 'total_goals_match',
};

export const VIP_ONLY_MARKETS = [
  tk('Both teams score'),
  tk('Total goals'),
  tk('Clean sheet'),
  tk('Corners'),
  tk('Half-time result'),
  tk('Half-time / full-time'),
  tk('Win both halves'),
  tk('Win either half'),
  tk('Both teams score + result'),
  tk('Both teams score + total goals'),
  tk('Goals per team'),
  tk('Handicap'),
  tk('Draw no bet'),
  tk('Correct score'),
  tk('Win from behind'),
  tk('Leads at any time'),
] as const;

export function LockedMarkets({ shownMarketIds = [] }: { shownMarketIds?: string[] }) {
  const { t } = useLocale();
  const locked = VIP_ONLY_MARKETS.filter((name) => !shownMarketIds.includes(FREE_PICK_EXTRAS[name] ?? ''));
  const freePick = locked.length < VIP_ONLY_MARKETS.length;
  return (
    <div className="mt-6 rounded-xl border border-vip/30 bg-vip/[0.04] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Crown className="h-4 w-4 text-gold-text" />
          <h3 className="text-sm font-semibold"><VipText>{t('{n} more markets with VIP', { n: locked.length })}</VipText></h3>
        </div>
        <span className="rounded-full bg-vip/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-gold-text">VIP</span>
      </div>
      <p className="mt-1 text-xs text-white/50"><VipText>{t('OnzScore also analysed these {n} markets for this match. With VIP you see the model’s view on each one — its favourite and its probability — and the coupon advice uses them too.', { n: locked.length })}</VipText></p>
      {!freePick && <p className="mt-2 text-xs text-white/60">{t('Every day, the free pick also shows both teams score and total goals.')} <Link href="/" className="font-semibold text-gold-text hover:underline">{t('See today’s free pick')}</Link></p>}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {locked.map((name) => (
          <Link key={name} href="/vip" className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2.5 text-sm text-white/55 transition hover:border-vip/50 hover:text-white">
            <span className="min-w-0">
              <span className="block truncate">{t(name)}</span>
              <span className="block text-[10px] uppercase tracking-wide text-white/35">{t('Model view')} · ??%</span>
            </span>
            <Lock className="ml-3 h-3.5 w-3.5 shrink-0 text-gold-text" />
          </Link>
        ))}
      </div>
      <Link href="/vip" className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-vip px-4 py-3 text-sm font-semibold text-vip-foreground transition hover:brightness-110">
        <Crown className="h-4 w-4" /> {t('Go VIP to see the model’s view on every market')}
      </Link>
    </div>
  );
}
