'use client';
import { BrandText } from '@/components/common/BrandText';


import Link from 'next/link';

import { CouponResults } from '@/components/tickets/CouponResults';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { format } from 'date-fns';
import { Ticket as TicketIcon, RefreshCw, AlertCircle, Brain, SlidersHorizontal, FolderCheck } from 'lucide-react';
import { cn, getTodayString } from '@/lib/utils';
import { useTickets } from '@/hooks/useTickets';
import { TicketCard } from '@/components/tickets/TicketCard';
import { TierSelector, TIER_META } from '@/components/tickets/TierSelector';
import { VIPTeaser } from '@/components/tickets/VIPTeaser';
import { LockedTierPanel, VIP_TIERS } from '@/components/tickets/LockedTierPanel';
import { MatchMarketPreview } from '@/components/tickets/MatchMarketPreview';
import { CustomTicketBuilder } from '@/components/tickets/CustomTicketBuilder';
import { RecentCoupons } from '@/components/coupons/RecentCoupons';
import { CalmNotice } from '@/components/wellbeing/CalmGate';
import { useWellbeing } from '@/hooks/useWellbeing';
import { matchApi, predictionApi } from '@/lib/api';
import { logger } from '@/lib/logger';
import { EmptyState, ErrorState } from '@/components/common/StateMessage';
import type { TicketTierKey, ApiFixture, Prediction } from '@/types';
import { useLocale, useT } from '@/i18n/LocaleProvider';

// ── Page ──────────────────────────────────────────────────────────────────────

export default function PicksPage() {
  const t = useT();
  const {
    tickets,
    visibleTickets,
    selectedTier,
    isLoading,
    error,
    plan,
    lockedTiers,
    fetchTodayTickets,
    filterByTier,
  } = useTickets();


  // Mode calme: today's coupons and the builder are hidden; past results stay.
  const { calm, data: wellbeing } = useWellbeing();

  const [fixtures, setFixtures] = useState<ApiFixture[]>([]);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [isLoadingMatches, setIsLoadingMatches] = useState(true);
  const [matchesError, setMatchesError] = useState(false);
  // Retry bumps this; the effect reacts to it. Effects must not set state
  // synchronously, so the loading transition lives in the click handler.
  const [reloadToken, setReloadToken] = useState(0);

  const retryMatches = useCallback(() => {
    setIsLoadingMatches(true);
    setMatchesError(false);
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    void Promise.allSettled([
      matchApi.byDate(getTodayString()),
      predictionApi.today(),
    ]).then(([matchRes, predRes]) => {
      if (cancelled) return;

      // No mock fallback: a user building a ticket must be selecting real
      // fixtures at real model-implied prices.
      if (matchRes.status === 'fulfilled') {
        const d = matchRes.value.data;
        setFixtures(
          Array.isArray(d?.response)
            ? d.response
            : [
              ...(Array.isArray(d?.club) ? d.club : []),
              ...(Array.isArray(d?.international) ? d.international : []),
            ]
        );
      } else {
        logger.error('Failed to load fixtures for the signal set builder', matchRes.reason);
        setFixtures([]);
        setMatchesError(true);
      }

      if (predRes.status === 'fulfilled') {
        const d = predRes.value.data;
        setPredictions(Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : []);
      } else {
        logger.error('Failed to load predictions for the signal set builder', predRes.reason);
        setPredictions([]);
      }
    }).finally(() => { if (!cancelled) setIsLoadingMatches(false); });

    return () => { cancelled = true; };
  }, [reloadToken]);

  const predictionMap = useMemo(() => {
    return new Map(predictions.map((p) => [p.fixture_id, p]));
  }, [predictions]);

  // A free viewer only ever gets the Steady coupon; the other tiers are VIP.
  const isFree = plan !== 'vip';
  const vipLockedTiers: TicketTierKey[] = isFree ? VIP_TIERS : [];
  const selectedIsLocked = selectedTier !== 'all' && vipLockedTiers.includes(selectedTier);

  const { dateLocale, locale } = useLocale();
  const today = format(new Date(), locale === 'fr' ? 'EEEE d MMMM yyyy' : 'EEEE, MMMM d, yyyy', { locale: dateLocale });

  // Group visible tickets by tier for section headers
  const tierOrder: TicketTierKey[] = ['ultra_safe', 'safe', 'moderate', 'risky'];
  const groupedTickets = tierOrder.map((tier) => ({
    tier,
    meta: TIER_META[tier],
    items: visibleTickets.filter((t) => t.tier === tier),
  })).filter((g) => g.items.length > 0);

  return (
    <main className="min-h-screen">
      {/* ── Hero Banner ── */}
      <section className="relative overflow-hidden border-b border-border/50 bg-gradient-to-b from-background to-card/30">
        {/* Background decoration */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/4 w-96 h-96 rounded-full bg-primary/5 blur-3xl -translate-y-1/2" />
          <div className="absolute top-0 right-1/4 w-64 h-64 rounded-full bg-blue-500/5 blur-3xl -translate-y-1/2" />
        </div>

        <div className="relative max-w-5xl mx-auto px-4 py-10 sm:py-14">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              {/* Label chip */}
              <div className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-1 rounded-full bg-primary/15 text-primary border border-primary/30 mb-4">
                <TicketIcon className="h-3.5 w-3.5" />
                {t('Combos')}
              </div>

              <h1 className="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
                {t("Today's combos")}
              </h1>
              <p className="mt-2 text-base text-muted-foreground max-w-xl">
                {t('Ready-made combinations from today’s matches, from cautious to bold. Locked at the first kick-off.')}
              </p>
              <p className="mt-1 text-sm text-muted-foreground/60">{today}</p>
              {/* Two views of coupons: today's (ours) and the user's own. */}
              <nav aria-label={t('Combos')} className="mt-5 inline-flex rounded-lg border border-border p-1 text-sm">
                <span aria-current="page" className="rounded-md bg-primary px-3 py-1.5 font-semibold text-primary-foreground">{t("Today's combos")}</span>
                <Link href="/my-coupons" className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground">
                  <FolderCheck className="h-3.5 w-3.5" aria-hidden="true" /> {t('My combos')}
                </Link>
              </nav>
            </div>

            {/* Refresh button */}
            <button
              onClick={() => fetchTodayTickets()}
              disabled={isLoading}
              className={cn(
                'flex items-center gap-2 text-sm px-4 py-2 rounded-lg border border-border/60',
                'hover:border-border hover:bg-muted/50 text-muted-foreground hover:text-foreground',
                'transition-colors duration-150 shrink-0 self-start sm:self-auto',
                isLoading && 'opacity-50 cursor-not-allowed'
              )}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />
              {isLoading ? t('Refreshing…') : t('Refresh')}
            </button>
          </div>

          {/* Disclaimer */}
          <p className="mt-5 text-[13px] text-muted-foreground/50 italic max-w-2xl">
            <BrandText>{t('OnzScore is a statistical analysis tool. No prediction is guaranteed and past performance does not guarantee future results. All probabilities are model estimates.')}</BrandText>
          </p>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 py-8 space-y-12">

        {calm && wellbeing?.calmUntil ? <CalmNotice until={wellbeing.calmUntil} /> : (
          <>
        {/* ── SECTION 1: AI Predictions — Today's Picks ── */}
        <section className="space-y-6">
          <div className="space-y-1 border-b border-border pb-4">
            <h2 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
              <Brain className="h-4 w-4 text-primary" aria-hidden="true" /> {t('Pick a level')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t('Each combo shows its picks, the combined odds and the probability. Tap a match to see its analysis.')}
            </p>
          </div>

          {/* ── Tier Selector ── */}
          <TierSelector
            tickets={tickets}
            selectedTier={selectedTier}
            onSelect={filterByTier}
            lockedTiers={vipLockedTiers}
          />

          {/* ── Error state ── */}
          {error && (
            <div role="alert" className="flex items-center gap-3 p-4 rounded-lg bg-destructive/10 border border-destructive/30 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1">{t(error)}</span>
              <button
                type="button"
                onClick={() => fetchTodayTickets()}
                className="shrink-0 text-xs font-semibold underline underline-offset-2 hover:opacity-80"
              >
                {t('Retry')}
              </button>
            </div>
          )}

          {/* ── Loading skeletons ── */}
          {isLoading && (
            <div className="space-y-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-32 rounded-lg bg-muted/30 animate-live-pulse" />
              ))}
            </div>
          )}

          {/* ── Ticket sections ── */}
          {!isLoading && (
            selectedTier === 'all'
              ? (
                // Grouped by tier with section headers
                <div className="space-y-10">
                  {groupedTickets.map(({ tier, meta, items }) => (
                    <section key={tier}>
                      {/* Section header */}
                      <div className="flex items-center gap-3 mb-4">
                        <span className="text-xl">{meta.emoji}</span>
                        <div>
                          <h2 className={cn('text-base font-bold', meta.color)}>{t(meta.label)}</h2>
                          <p className="text-xs text-muted-foreground">{t(meta.range)}</p>
                        </div>
                        <span className={cn(
                          'ml-auto text-xs px-2 py-0.5 rounded-full font-medium',
                          meta.activeColor, meta.color,
                        )}>
                          {t(items.length !== 1 ? '{n} signal sets' : '{n} signal set', { n: items.length })}
                        </span>
                      </div>

                      <div className="space-y-4">
                        {items.map((ticket) => (
                          <TicketCard
                            key={ticket.id}
                            ticket={ticket}
                          />
                        ))}
                      </div>
                    </section>
                  ))}

                  {groupedTickets.length === 0 && (
                    <NoTicketsState />
                  )}

                  {isFree && lockedTiers.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {lockedTiers.filter((tier) => vipLockedTiers.includes(tier)).map((tier) => (
                        <LockedTierPanel key={tier} tier={tier} availableToday compact />
                      ))}
                    </div>
                  )}
                </div>
              )
              : (
                // Flat list for single-tier view
                <div className="space-y-4">
                  {selectedIsLocked
                    ? <LockedTierPanel tier={selectedTier} availableToday={lockedTiers.includes(selectedTier)} />
                    : visibleTickets.length > 0
                    ? visibleTickets.map((ticket) => (
                      <TicketCard
                        key={ticket.id}
                        ticket={ticket}
                        defaultExpanded={visibleTickets.length === 1}
                      />
                    ))
                    : <NoTicketsState />
                  }
                </div>
              )
          )}
        </section>

          </>
        )}

        {/* ── Past coupons and their results: the record behind today's ── */}
        <CouponResults days={7} />

        {!calm && (
          <>
        {/* ── SECTION 2: Build Your Own Analysis ── */}
        <section id="signal-set-builder" className="space-y-6 pt-8 border-t border-border scroll-mt-20">
          <div className="space-y-1 border-b border-border pb-4">
            <h2 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" /> {t('Build my combo')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t('Choose your matches and picks, and see the combined probability.')}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Matches list */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="text-xs font-bold  text-muted-foreground pl-2 border-l-2 border-primary mb-3">
                {t("Today's Matches")}
              </h3>
              {isLoadingMatches ? (
                <div className="space-y-3 animate-live-pulse">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-16 rounded-lg bg-card border border-border animate-live-pulse" />
                  ))}
                </div>
              ) : matchesError ? (
                <div className="border border-border rounded-lg bg-card">
                  <ErrorState
                    title={t('Match list unavailable')}
                    detail={t("We couldn't reach the match feed, so there is nothing to build a combo from yet.")}
                    onRetry={retryMatches}
                  />
                </div>
              ) : fixtures.length === 0 ? (
                <div className="border border-border rounded-lg bg-card">
                  <EmptyState
                    title={t('No matches scheduled for today')}
                    description={t('Come back tomorrow, or browse upcoming fixtures on the matches page.')}
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  {fixtures.map((match) => (
                    <MatchMarketPreview
                      key={match.fixture.id}
                      match={match}
                      prediction={predictionMap.get(match.fixture.id)}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Custom signal set builder block */}
            <div className="lg:col-span-1 lg:sticky lg:top-24 space-y-4">
              <CustomTicketBuilder />
              {/* Build and check on the same page: the last saved coupons. */}
              <RecentCoupons />
            </div>
          </div>
        </section>

          </>
        )}

        {/* ── SECTION 3: VIP Teaser ── */}
        <VIPTeaser />

      </div>
    </main>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────

function NoTicketsState() {
  const t = useT();
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <TicketIcon className="h-10 w-10 text-muted-foreground/40 mb-4" />
      <p className="text-sm font-medium text-muted-foreground">{t('No combo at this level today: not enough matches are reliable enough.')}</p>
      <p className="text-xs text-muted-foreground/60 mt-1">
        {t("A level only appears when enough of today's matches clear its confidence threshold.")}
      </p>
    </div>
  );
}





