'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { ArrowRight, CalendarDays, Target } from 'lucide-react';

import { matchApi, predictionApi } from '@/lib/api';
import { getTodayString, cn } from '@/lib/utils';
import { logger } from '@/lib/logger';
import { EmptyState, ErrorState } from '@/components/common/StateMessage';

import { TicketSummarySection }  from '@/components/tickets/TicketSummary';
import { MatchCard }             from '@/components/matches/MatchCard';
import { LoadingSkeleton }       from '@/components/common/LoadingSkeleton';
import { useLocale } from '@/i18n/LocaleProvider';
import { FreePickCard } from '@/components/freepick/FreePickCard';
import { TrackRecordStrip } from '@/components/landing/TrackRecordStrip';
import { InstallAppBanner } from '@/components/pwa/InstallAppBanner';
import { CouponResults } from '@/components/tickets/CouponResults';
import { BudgetReminder } from '@/components/wellbeing/BudgetReminder';
import { CalmGate } from '@/components/wellbeing/CalmGate';
import { WeekendTicketCard } from '@/components/tickets/WeekendTicketCard';
import { TrialBanner } from '@/components/billing/TrialBanner';
import { useFavoritesStore } from '@/stores/favoritesStore';

import type { ApiFixture, Prediction } from '@/types';
import { tk } from '@/i18n/translate';

// ── Today's Matches section ───────────────────────────────────────────────────

interface TodaySectionProps {
  fixtures:      ApiFixture[];
  predictionMap: Map<number, Prediction>;
  isLoading:     boolean;
  hasError:      boolean;
  onRetry:       () => void;
}

const LEAGUE_PILLS = [
  { id: 39, name: 'Premier League' },
  { id: 140, name: 'La Liga' },
  { id: 135, name: 'Serie A' },
  { id: 2, name: 'Champions League' },
  { id: 1, name: tk('World Cup') },
  { id: 4, name: 'UEFA Euro' },
  { id: 9, name: 'Copa America' },
  { id: 5, name: 'Nations League' },
  { id: 10, name: tk('Friendlies') },
];

function TodayMatchesSection({
  fixtures, predictionMap, isLoading, hasError, onRetry,
}: TodaySectionProps) {
  const { t, dateLocale } = useLocale();
  const dateLabel = format(new Date(), t('EEEE, MMMM d'), { locale: dateLocale });
  const [activeTab, setActiveTab] = useState<'all' | 'club' | 'international'>('all');
  const [selectedLeague, setSelectedLeague] = useState<number | null>(null);
  const favorites = useFavoritesStore((state) => state.leagues);
  const favoriteIds = useMemo(() => new Set(favorites.map((l) => l.id)), [favorites]);
  // The user's own leagues lead the pill row, then the default list.
  const pills = useMemo(() => [
    ...favorites.map((l) => ({ id: l.id, name: l.name })),
    ...LEAGUE_PILLS.filter((l) => !favoriteIds.has(l.id)),
  ], [favorites, favoriteIds]);

  // Filtering runs on every render otherwise — four passes over the fixture list
  // each time a pill is hovered.
  const filtered = useMemo(() => {
    let list = fixtures;

    if (activeTab === 'club') {
      list = list.filter(f => f.competition_type === 'club' || !f.competition_type);
    } else if (activeTab === 'international') {
      list = list.filter(f => f.competition_type === 'international');
    }

    if (selectedLeague !== null) {
      list = list.filter(f => f.league.id === selectedLeague);
    }

    return list;
  }, [fixtures, activeTab, selectedLeague]);

  // Matches of the user's favourite leagues come first; the other sections skip them.
  const { favoriteMatches, clubMatches, internationalMatches } = useMemo(() => {
    const others = filtered.filter(f => !favoriteIds.has(f.league.id));
    return {
      favoriteMatches: filtered.filter(f => favoriteIds.has(f.league.id)),
      clubMatches: others.filter(f => f.competition_type === 'club' || !f.competition_type),
      internationalMatches: others.filter(f => f.competition_type === 'international'),
    };
  }, [filtered, favoriteIds]);

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="section-title">{t("Today's Matches")}</h2>
          <span className="hidden sm:inline text-xs text-muted-foreground">
            — {dateLabel}
          </span>
        </div>
        <Link
          href="/matches"
          className="flex items-center gap-1 text-xs text-primary hover:underline shrink-0"
        >
          {t('View all')} <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      {/* Competition Type Tabs */}
      <div className="flex gap-1 border-b border-border pb-2">
        {(['all', 'club', 'international'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => {
              setActiveTab(tab);
              setSelectedLeague(null);
            }}
            className={cn(
              'shrink-0 whitespace-nowrap px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider rounded-lg border transition-colors ',
              activeTab === tab
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-card text-muted-foreground hover:text-foreground'
            )}
          >
            {t(tab === 'all' ? 'All' : tab === 'club' ? 'Club' : 'International')}
          </button>
        ))}
      </div>

      {/* League Pills */}
      <div
        className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4 scrollbar-none"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        <button
          onClick={() => setSelectedLeague(null)}
          className={cn(
            'shrink-0 px-3.5 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-colors border ',
            selectedLeague === null
              ? 'border-primary bg-primary/10 text-primary font-bold'
              : 'border-border bg-card text-muted-foreground hover:text-foreground'
          )}
        >
          {t('All Leagues')}
        </button>
        {pills.map((league) => (
          <button
            key={league.id}
            onClick={() => setSelectedLeague(league.id)}
            className={cn(
              'shrink-0 px-3.5 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-colors border ',
              selectedLeague === league.id
                ? 'border-primary bg-primary/10 text-primary font-bold'
                : 'border-border bg-card text-muted-foreground hover:text-foreground'
            )}
          >
            {t(league.name)}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <LoadingSkeleton key={i} variant="match" />
          ))}
        </div>
      ) : hasError ? (
        // Distinct from the empty state below: the schedule is unknown, not empty.
        <ErrorState
          title={t("Today's matches are unavailable")}
          detail={t("We couldn't reach the match feed. Your account is fine — please try again in a moment.")}
          onRetry={onRetry}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title={t('No matches scheduled matching the filters')}
          description={t('Try another competition or league, or check back closer to kick-off.')}
        />
      ) : activeTab === 'all' && selectedLeague === null ? (
        <div className="space-y-6">
          {/* Favourite leagues first */}
          {favoriteMatches.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground pl-2 border-l-2 border-primary">{t('Your favorites')}</h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {favoriteMatches.slice(0, 9).map((f) => (
                  <MatchCard
                    key={f.fixture.id}
                    fixture={f}
                    prediction={predictionMap.get(f.fixture.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Club Leagues Section */}
          {clubMatches.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground pl-2 border-l-2 border-primary">{t('Club Leagues')}</h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {clubMatches.slice(0, 6).map((f) => (
                  <MatchCard
                    key={f.fixture.id}
                    fixture={f}
                    prediction={predictionMap.get(f.fixture.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* International Section */}
          {internationalMatches.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground pl-2 border-l-2 border-hold">{t('International Competitions')}</h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {internationalMatches.slice(0, 6).map((f) => (
                  <MatchCard
                    key={f.fixture.id}
                    fixture={f}
                    prediction={predictionMap.get(f.fixture.id)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.slice(0, 9).map((f) => (
            <MatchCard
              key={f.fixture.id}
              fixture={f}
              prediction={predictionMap.get(f.fixture.id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

// ── Hero skeleton ─────────────────────────────────────────────────────────────

// ── Dashboard Component ───────────────────────────────────────────────────────

export function Dashboard() {
  const { t } = useLocale();
  const [fixtures,    setFixtures]    = useState<ApiFixture[]>([]);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [isLoading,   setIsLoading]   = useState(true);
  const [loadError,   setLoadError]   = useState(false);
  // Bumped by the retry button. Effects must not set state synchronously, so
  // the "start loading" transition belongs to the click handler and the effect
  // only reacts to the token changing.
  const [reloadToken, setReloadToken] = useState(0);

  const retry = useCallback(() => {
    setIsLoading(true);
    setLoadError(false);
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    void Promise.allSettled([
      matchApi.byDate(getTodayString()),
      predictionApi.today(),
    ]).then(([matchRes, predRes]) => {
      if (cancelled) return;

      // No mock fallback. If the feed is down the user is told, rather than
      // shown fabricated fixtures that are indistinguishable from real ones.
      if (matchRes.status === 'fulfilled') {
        const d = matchRes.value.data;
        const list = Array.isArray(d?.response)
          ? d.response
          : [
            ...(Array.isArray(d?.club) ? d.club : []),
            ...(Array.isArray(d?.international) ? d.international : []),
          ];
        setFixtures(list);
      } else {
        logger.error("Failed to load today's fixtures", matchRes.reason);
        setFixtures([]);
        setLoadError(true);
      }

      if (predRes.status === 'fulfilled') {
        const d = predRes.value.data;
        setPredictions(Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : []);
      } else {
        // Predictions failing alone is not fatal — fixtures still render, just
        // without prediction bars.
        logger.error("Failed to load today's predictions", predRes.reason);
        setPredictions([]);
      }
    }).finally(() => { if (!cancelled) setIsLoading(false); });

    return () => { cancelled = true; };
  }, [reloadToken]);

  // Prediction lookup map: fixture.id → Prediction
  const predictionMap = useMemo(
    () => new Map(predictions.map((p) => [p.fixture_id, p])),
    [predictions]
  );

  // One question drives this page: "what do I play today?" — so the free
  // pick comes first, then the day's coupons, then every match, then the
  // public record that says how much to trust all of it.
  return (
    <div className="px-4 md:px-6 py-5 md:py-6 max-w-7xl mx-auto space-y-8 md:space-y-10">
      <TrialBanner />
      <InstallAppBanner className="-mb-4" />
      <BudgetReminder />
      {/* Mode calme hides what invites a bet: the free pick and the coupons. */}
      <CalmGate>
        <div className="space-y-10">
          <FreePickCard />
          <WeekendTicketCard />
          <TicketSummarySection />
        </div>
      </CalmGate>

      <TodayMatchesSection
        fixtures={fixtures}
        predictionMap={predictionMap}
        isLoading={isLoading}
        hasError={loadError}
        onRetry={retry}
      />

      <CouponResults days={3} compact />

      <Link href="/my-picks" className="group flex items-center gap-4 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary md:p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary"><Target className="h-5 w-5" aria-hidden="true" /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{t('Test your read of the game.')}</span>
          <span className="block text-sm text-muted-foreground">{t('Make your picks without staking anything, earn points and compare yourself with the model.')}</span>
        </span>
        <ArrowRight className="h-4 w-4 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </Link>

      <div className="-mx-4 md:mx-0 overflow-hidden md:rounded-lg md:border md:border-border">
        <TrackRecordStrip />
      </div>
    </div>
  );
}

