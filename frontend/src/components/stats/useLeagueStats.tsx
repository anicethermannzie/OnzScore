'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { ListSkeleton } from '@/components/home-screen/HomeStates';
import { StateBlock } from '@/components/screens/Block';
import { useLocale } from '@/i18n/LocaleProvider';
import { matchApi } from '@/lib/api';
import { CLUB_COMPETITIONS } from '@/lib/competitions';
import type { LeagueStats } from '@/lib/leagueStats';
import { logger } from '@/lib/logger';

/** Competitions the server computes statistics for: the clubs' leagues (not the cups or national teams). */
export const STATS_COMPETITIONS = CLUB_COMPETITIONS.filter((c) => c.id !== 2 && c.id !== 3 && c.id !== 848);
export const DEFAULT_STATS_COMPETITION = 39;

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'warming' }
  | { status: 'ready'; data: LeagueStats };

/** Season statistics of one league. `warming`: the server has not loaded that league yet (it does so in the background). */
export function useLeagueStats(leagueId: number) {
  const [state, setState] = useState<State & { for: number }>({ status: 'loading', for: leagueId });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    matchApi.leagueStats(leagueId)
      .then(({ data }) => {
        if (cancelled) return;
        setState(data.ready ? { status: 'ready', data, for: leagueId } : { status: 'warming', for: leagueId });
      })
      .catch((err) => {
        logger.error('Failed to load league statistics', err, { leagueId });
        if (!cancelled) setState({ status: 'error', for: leagueId });
      });
    return () => { cancelled = true; };
  }, [leagueId, attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading', for: leagueId });
    setAttempt((n) => n + 1);
  }, [leagueId]);
  // A different league than the one the answer belongs to is still loading.
  return { state: state.for === leagueId ? state : ({ status: 'loading' } as State), retry };
}

/** The competition chooser every statistics page starts with. A native select: reliable on phones, 44px or more. */
export function CompetitionSelect({ value, onChange }: { value: number; onChange: (id: number) => void }) {
  const { t } = useLocale();
  return (
    <div className="px-3.5 pt-3">
      <label className="relative flex h-11 items-center rounded-full border border-chalk bg-surface pl-4 pr-10 focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-pitch">
        <span className="sr-only">{t('Competition')}</span>
        <select
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-full w-full appearance-none bg-transparent text-[15px] font-semibold text-ink outline-none [color-scheme:dark]"
        >
          {STATS_COMPETITIONS.map((c) => <option key={c.id} value={c.id} style={{ backgroundColor: '#212121', color: '#F3F3F3' }}>{t(c.name)} · {t(c.country)}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-4 h-5 w-5 text-ink-muted" aria-hidden="true" />
      </label>
    </div>
  );
}

/** What to show instead of a table while the data is not there: skeleton, error, or the "loading the season" note. */
export function StatsGate({ state, retry, children }: { state: State; retry: () => void; children: (data: LeagueStats) => React.ReactNode }) {
  const { t } = useLocale();
  if (state.status === 'loading') return <ListSkeleton groups={1} showProbabilities={false} />;
  if (state.status === 'error') {
    return <StateBlock alert title={t('We could not load these statistics.')} action={{ label: t('Try again'), onClick: retry }} />;
  }
  if (state.status === 'warming') {
    return <StateBlock title={t('This competition is still loading.')} text={t('The season’s matches are read in the background. Try again in a minute.')} action={{ label: t('Try again'), onClick: retry }} />;
  }
  if (state.data.matches === 0) {
    return <StateBlock title={t('No finished match yet this season.')} text={t('Statistics appear once matches have been played.')} />;
  }
  return <>{children(state.data)}</>;
}
