'use client';

import { Suspense, useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { format, parseISO } from 'date-fns';
import { Search, SlidersHorizontal, Activity } from 'lucide-react';

import { matchApi, predictionApi } from '@/lib/api';
import { getTodayString, isMatchInProgress, cn } from '@/lib/utils';

import { logger } from '@/lib/logger';
import { ErrorState } from '@/components/common/StateMessage';
import { DatePicker }   from '@/components/matches/DatePicker';
import { MatchFilters } from '@/components/matches/MatchFilters';
import { MatchList }    from '@/components/matches/MatchList';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { FavoritesSection } from '@/components/common/FavoritesSection';
import { useFavoritesStore } from '@/stores/favoritesStore';

import type { ApiFixture, Prediction } from '@/types';
import type { StatusFilter } from '@/components/matches/MatchFilters';
import { useLocale } from '@/i18n/LocaleProvider';

// ── Skeleton shown while Suspense resolves ────────────────────────────────────

function MatchesPageSkeleton() {
  return (
    <div className="px-4 md:px-6 py-6 max-w-4xl mx-auto space-y-5">
      <div className="h-7 w-32 bg-muted rounded-md animate-live-pulse" />
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <LoadingSkeleton key={i} variant="match" />
        ))}
      </div>
    </div>
  );
}

// ── Inner component (uses useSearchParams) ────────────────────────────────────

function MatchesContent() {
  const { t, dateLocale } = useLocale();
  const favoriteLeagues = useFavoritesStore((state) => state.leagues);
  const favoriteLeagueIds = useMemo(() => favoriteLeagues.map((league) => league.id), [favoriteLeagues]);
  const router       = useRouter();
  const searchParams = useSearchParams();
  const todayStr     = getTodayString();

  // The URL is the single source of truth for the date and filters. Each
  // change is a history entry (router.push), so the browser/phone Back button
  // returns to the previous day or filter the user was looking at — and, once
  // those are exhausted, to the page before Matches. Reading the values from
  // the URL on every render (instead of copying them into state once) is what
  // makes Back actually update the list.
  const date     = searchParams.get('date') ?? todayStr;
  const league   = searchParams.get('league') ? Number(searchParams.get('league')) : null;
  const status   = (searchParams.get('status') ?? 'all') as StatusFilter;
  const compType = (searchParams.get('competition_type') ?? 'all') as 'all' | 'club' | 'international';
  const [query, setQuery] = useState('');

  const [fixtures,    setFixtures]    = useState<ApiFixture[]>([]);
  const [predictions, setPredictions] = useState<Map<number, Prediction>>(new Map());
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const isLoading = loadedKey !== date;

  // ── URL sync helper ──────────────────────────────────────────────────────────
  const updateParams = useCallback(
    (updates: { date?: string; league?: number | null; status?: StatusFilter; competition_type?: 'all' | 'club' | 'international' }) => {
      const params = new URLSearchParams(searchParams.toString());

      if (updates.date !== undefined) {
        updates.date === todayStr ? params.delete('date') : params.set('date', updates.date);
      }
      if (updates.league !== undefined) {
        updates.league === null ? params.delete('league') : params.set('league', String(updates.league));
      }
      if (updates.status !== undefined) {
        updates.status === 'all' ? params.delete('status') : params.set('status', updates.status);
      }
      if (updates.competition_type !== undefined) {
        updates.competition_type === 'all' ? params.delete('competition_type') : params.set('competition_type', updates.competition_type);
      }

      const qs = params.toString();
      const next = qs ? `/matches?${qs}` : '/matches';
      const current = searchParams.toString() ? `/matches?${searchParams.toString()}` : '/matches';
      // Re-selecting what is already shown must not add a duplicate entry —
      // that would make Back look like it did nothing.
      if (next !== current) router.push(next, { scroll: false });
    },
    [router, searchParams, todayStr]
  );

  // ── Handlers ─────────────────────────────────────────────────────────────────
  const handleDateChange = (d: string) => {
    updateParams({ date: d });
  };

  const handleLeagueChange = (id: number | null) => {
    updateParams({ league: id });
  };

  const handleStatusChange = (s: StatusFilter) => {
    updateParams({ status: s });
  };

  // ── Data fetch on date change ─────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    const isToday = date === todayStr;

    Promise.allSettled([
      matchApi.byDate(date),
      isToday ? predictionApi.today() : Promise.resolve(null),
    ]).then(([matchRes, predRes]) => {
      if (cancelled) return;
      setLoadError(false);
      if (matchRes.status === 'fulfilled') {
        const d = matchRes.value.data;
        let list = [];
        if (d) {
          if (Array.isArray(d.response)) {
            list = d.response;
          } else {
            const clubList = Array.isArray(d.club) ? d.club : [];
            const intList = Array.isArray(d.international) ? d.international : [];
            list = [...clubList, ...intList];
          }
        }
        setFixtures(list);
      } else {
        // Without this branch a failed request left fixtures empty and the page
        // said "No matches scheduled today" — telling the user the schedule is
        // empty when in fact the backend is down.
        logger.error('Failed to load fixtures', matchRes.reason, { date });
        setFixtures([]);
        setLoadError(true);
      }

      if (predRes.status === 'fulfilled' && predRes.value !== null) {
        const d = predRes.value.data;
        const list: Prediction[] = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
        setPredictions(new Map(list.map((p) => [p.fixture_id, p])));
      } else {
        setPredictions(new Map());
      }
    }).finally(() => { if (!cancelled) setLoadedKey(date); });
    return () => { cancelled = true; };
  }, [date, todayStr, reloadToken]);

  // ── Client-side filtering ──────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let list = fixtures;

    if (compType === 'club') {
      list = list.filter((f) => f.competition_type === 'club' || !f.competition_type);
    } else if (compType === 'international') {
      list = list.filter((f) => f.competition_type === 'international');
    }

    if (league !== null) {
      list = list.filter((f) => f.league.id === league);
    }

    if (status === 'live') {
      list = list.filter((f) => isMatchInProgress(f.fixture.status.short));
    } else if (status === 'upcoming') {
      list = list.filter((f) => f.fixture.status.short === 'NS');
    } else if (status === 'finished') {
      list = list.filter((f) => ['FT', 'AET', 'PEN'].includes(f.fixture.status.short));
    }

    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter((f) => [f.teams.home.name, f.teams.away.name, f.league.name].some((v) => v.toLowerCase().includes(q)));
    }
    return list;
  }, [fixtures, compType, league, status, query]);

  // Dynamically compute the leagues present in today's fixtures
  const leagueOptions = useMemo(() => {
    const leaguesMap = new Map<number, { id: number; name: string; flag: string }>();
    fixtures.forEach((f) => {
      const isClub = f.competition_type === 'club' || !f.competition_type;
      const isInt = f.competition_type === 'international';
      if (compType === 'club' && !isClub) return;
      if (compType === 'international' && !isInt) return;

      if (!leaguesMap.has(f.league.id)) {
        let flag = '⚽';
        if (f.league.id === 39) flag = '🏴󠁧󠁢󠁥󠁮󠁧󠁿';
        else if (f.league.id === 140) flag = '🇪🇸';
        else if (f.league.id === 135) flag = '🇮🇹';
        else if (f.league.id === 78) flag = '🇩🇪';
        else if (f.league.id === 61) flag = '🇫🇷';
        else if (f.league.id === 2) flag = '🏆';
        else if (f.league.id === 3) flag = '🇪🇺';
        else if (f.league.id === 253) flag = '🇺🇸';
        else if (f.league.id === 88) flag = '🇳🇱';
        else if (f.league.id === 94) flag = '🇵🇹';
        else if (f.league.id === 71) flag = '🇧🇷';
        else if (f.league.id === 1) flag = '🌍';
        else if (f.league.id === 4) flag = '🇪🇺';
        else if (f.league.id === 9) flag = '🌎';
        else if (f.league.id === 6) flag = '🌍';
        else if (f.league.id === 7) flag = '🌎';
        else if (f.league.id === 10) flag = '🤝';
        else if ([32, 33, 34, 35, 36, 481].includes(f.league.id)) flag = '🏳️';
        
        leaguesMap.set(f.league.id, {
          id: f.league.id,
          name: f.league.name,
          flag,
        });
      }
    });

    return [
      { id: null as number | null, name: t('All Leagues'), flag: '🌍' },
      ...Array.from(leaguesMap.values()),
    ];
  }, [fixtures, compType, t]);

  // ── Live count (for red dot in MatchFilters) ───────────────────────────────
  const liveCount = useMemo(
    () => fixtures.filter((f) => isMatchInProgress(f.fixture.status.short)).length,
    [fixtures]
  );

  // ── Context-aware empty message ────────────────────────────────────────────
  const emptyMessage = useMemo(() => {
    const dateLabel = date === todayStr ? t('today') : t('on {date}', { date: format(parseISO(date), t('MMMM d'), { locale: dateLocale }) });

    if (status === 'live') {
      return t('No live matches right now — check upcoming matches.');
    }
    if (league !== null) {
      const leagueName = filtered.length === 0 && fixtures.find((f) => f.league.id === league)?.league.name;
      return leagueName
        ? t('No {league} matches {when}.', { league: leagueName, when: dateLabel })
        : t('No matches from this league {when}.', { when: dateLabel });
    }
    return t('No matches scheduled {when}.', { when: dateLabel });
  }, [status, league, date, todayStr, filtered.length, fixtures, t, dateLocale]);

  // ── Header subtitle ────────────────────────────────────────────────────────
  const subtitle = useMemo(() => {
    const dateLabel =
      date === todayStr ? t('Today') : format(parseISO(date), t('EEE, MMM d'), { locale: dateLocale });
    if (loadError) return `${dateLabel} · ${t('feed unavailable')}`;
    const count = isLoading ? '' : ` · ${t(fixtures.length !== 1 ? '{n} matches' : '{n} match', { n: fixtures.length })}`;
    return `${dateLabel}${count}`;
  }, [date, todayStr, fixtures.length, isLoading, loadError, t, dateLocale]);

  return (
    <div className="min-h-screen bg-background"><div className="mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-8">
      {/* ── Page header ── */}
      <div className="mb-5">
        <div className="flex items-center gap-2 label text-primary"><Activity className="h-3.5 w-3.5" aria-hidden="true" /> {t('Match intelligence')}</div>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight md:text-4xl">{t('Matches')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{subtitle} · {t('Open a fixture to see the full model read.')}</p>
      </div>

      {/* ── Sticky filter bar ── */}
      <div className="sticky top-14 z-40 -mx-4 px-4 md:-mx-6 md:px-6 pb-4 pt-1 bg-background/95 border-b border-border/70 space-y-3 mb-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><DatePicker selectedDate={date} onChange={handleDateChange} /><label className="relative block w-full lg:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><span className="sr-only">{t('Search teams or leagues')}</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search teams or leagues')} className="h-10 w-full rounded border border-border bg-card pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-1 focus:ring-primary" /></label></div>
        
        {/* Competition Type Tabs */}
        <div className="flex items-center gap-2 border-b border-border pb-2"><SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {(['all', 'club', 'international'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => {
                updateParams({ league: null, competition_type: tab });
              }}
              className={cn(
                'px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider rounded-lg border transition-colors ',
                compType === tab
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              )}
            >
              {t(tab === 'all' ? 'All' : tab === 'club' ? 'Club' : 'International')}
            </button>
          ))}
        </div>

        <MatchFilters
          selectedLeague={league}
          selectedStatus={status}
          liveCount={liveCount}
          onLeagueChange={handleLeagueChange}
          onStatusChange={handleStatusChange}
          leagueOptions={leagueOptions}
        />
      </div>

      <FavoritesSection hideWhenEmpty className="mb-4" />

      {/* ── Match list ── */}
      {loadError && !isLoading ? (
        <ErrorState
          title={t('Matches are unavailable')}
          detail={t("We couldn't reach the match feed, so we can't show the schedule for this date.")}
          onRetry={() => { setLoadedKey(null); setReloadToken((n) => n + 1); }}
        />
      ) : (
        <MatchList
          fixtures={filtered}
          isLoading={isLoading}
          groupByLeague
          collapsible
          tiered
          favoriteLeagueIds={favoriteLeagueIds}
          emptyMessage={emptyMessage}
          predictions={predictions}
        />
      )}
    </div></div>
  );
}

// ── Page export (Suspense wrapper required for useSearchParams) ───────────────

export default function MatchesPage() {
  return (
    <Suspense fallback={<MatchesPageSkeleton />}>
      <MatchesContent />
    </Suspense>
  );
}

