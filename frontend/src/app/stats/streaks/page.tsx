'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { FormBall, TeamCrest } from '@/components/brand';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { Block, StateBlock } from '@/components/screens/Block';
import { CompetitionSelect, DEFAULT_STATS_COMPETITION, StatsGate, useLeagueStats } from '@/components/stats/useLeagueStats';
import { useLocale } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import { MIN_STREAK, STREAK_KINDS, teamsOnStreak, toFormResult, type StreakKind } from '@/lib/leagueStats';
import { cn } from '@/lib/utils';

const LABELS: Record<StreakKind, { tab: string; unit: string }> = {
  wins: { tab: tk('Wins'), unit: tk('wins in a row') },
  unbeaten: { tab: tk('Unbeaten'), unit: tk('matches unbeaten') },
  over25: { tab: tk('Over 2.5 goals'), unit: tk('matches with over 2.5 goals') },
  btts: { tab: tk('Both teams score'), unit: tk('matches where both teams scored') },
};
const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';

/** Team streaks: who is on a run of wins, matches unbeaten, over 2.5 goals or both teams scoring. */
export default function StreaksPage() {
  const { t, locale } = useLocale();
  const [league, setLeague] = useState(DEFAULT_STATS_COMPETITION);
  const [kind, setKind] = useState<StreakKind>('wins');
  const { state, retry } = useLeagueStats(league);
  const words = LABELS[kind];

  const rows = useMemo(() => (state.status === 'ready' ? teamsOnStreak(state.data.teams, kind) : []), [state, kind]);

  return (
    <>
      <CompetitionSelect value={league} onChange={setLeague} />
      <div role="group" aria-label={t('Kind of streak')} className="scrollbar-none flex gap-1.5 overflow-x-auto px-3.5 pt-2">
        {STREAK_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === kind}
            onClick={() => setKind(k)}
            className={cn(
              'h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-[14px] transition-colors motion-reduce:transition-none', focusRing,
              k === kind ? 'bg-pitch font-bold text-white' : 'bg-sage font-medium text-ink-muted',
            )}
          >
            {t(LABELS[k].tab)}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 px-4 py-2 text-[12px] text-ink-muted">
        {(['W', 'D', 'L'] as const).map(result => <span key={result} className="inline-flex items-center gap-2"><FormBall result={toFormResult(result)} size={24} letter={locale === 'en' ? result : undefined} label={t(result === 'W' ? 'Win' : result === 'D' ? 'Draw' : 'Loss')} />{t(result === 'W' ? 'Win' : result === 'D' ? 'Draw' : 'Loss')}</span>)}
      </div>
      <StatsGate state={state} retry={retry}>
        {() => rows.length === 0 ? (
          <StateBlock title={t('No team is on a streak of {n} or more.', { n: MIN_STREAK })} text={t('Try another kind of streak or another competition.')} />
        ) : (
          <Block as="div" className="mt-2">
            <ul>
              {rows.map((team) => (
                <li key={team.id} className="border-b border-chalk last:border-b-0">
                  <Link href={`/teams/${team.id}`} className={cn('flex min-h-[60px] items-center gap-2.5 px-3 py-2', focusRing)}>
                    <TeamCrest src={team.logo} name="" size={26} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-ink">{team.name}</span>
                      <span className="flex flex-wrap gap-1 pt-1" aria-label={t('Last results')}>
                        {team.form.map((r, i) => <FormBall key={i} result={toFormResult(r)} size={24} letter={locale === 'en' ? r : undefined} label={t(r === 'W' ? 'Win' : r === 'D' ? 'Draw' : 'Loss')} />)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-[23px] font-bold leading-none tabular-nums text-pitch">{team.streaks[kind]}</span>
                      <span className="mt-1 block max-w-[110px] text-[12px] leading-tight text-ink-muted">{t(words.unit)}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </Block>
        )}
      </StatsGate>

      <p className="px-5 pt-3 text-[13.5px] leading-snug text-ink-muted">
        {t('Counted on finished matches of the current season, up to the latest one. A draw ends a run of wins.')}
      </p>
      <HomeLegal />
    </>
  );
}
