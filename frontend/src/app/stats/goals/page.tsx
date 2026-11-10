'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { TeamCrest } from '@/components/brand';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { Block } from '@/components/screens/Block';
import { CompetitionSelect, DEFAULT_STATS_COMPETITION, StatsGate, useLeagueStats } from '@/components/stats/useLeagueStats';
import { useLocale } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import { GOAL_COLUMNS, sortByGoals, type GoalColumn } from '@/lib/leagueStats';
import { cn } from '@/lib/utils';

const HEAD: Record<GoalColumn, string> = {
  avgTotal: tk('Goals per match'),
  over15: tk('Over 1.5'),
  over25: tk('Over 2.5'),
  over35: tk('Over 3.5'),
  btts: tk('Both score'),
};
const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';

/** Goal statistics: the average of goals in a team's matches and the share of its matches over 1.5, 2.5 and 3.5. */
export default function GoalStatsPage() {
  const { t, locale } = useLocale();
  const [league, setLeague] = useState(DEFAULT_STATS_COMPETITION);
  const [column, setColumn] = useState<GoalColumn>('over25');
  const { state, retry } = useLeagueStats(league);
  const gap = locale === 'fr' ? ' ' : '';
  const number = (n: number) => n.toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (share: number | null) => (share === null ? '–' : `${Math.round(share * 100)}${gap}%`);

  const teams = useMemo(() => (state.status === 'ready' ? sortByGoals(state.data.teams, column) : []), [state, column]);

  return (
    <>
      <CompetitionSelect value={league} onChange={setLeague} />
      <StatsGate state={state} retry={retry}>
        {(data) => (
          <>
            <p className="px-5 pt-3 text-[14.5px] leading-snug text-ink-muted">
              {t('{n} finished matches this season. Touch a column to sort.', { n: data.matches })}
            </p>
            <Block as="div" className="overflow-x-auto">
              <table className="w-full min-w-[480px] border-collapse text-[15px]">
                <thead>
                  <tr className="border-b border-chalk text-left">
                    <th scope="col" className="py-2.5 pl-3 pr-2 text-[13.5px] font-semibold text-ink-muted">{t('Team')}</th>
                    {GOAL_COLUMNS.map((c) => (
                      <th key={c} scope="col" aria-sort={c === column ? 'descending' : 'none'} className="px-0 py-0 text-right">
                        <button
                          type="button"
                          onClick={() => setColumn(c)}
                          className={cn('h-11 w-full px-2 text-right text-[13px] leading-tight', focusRing, c === column ? 'font-bold text-pitch' : 'font-semibold text-ink-muted')}
                        >
                          {t(HEAD[c])}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {teams.map((team) => (
                    <tr key={team.id} className="border-b border-chalk last:border-b-0">
                      <th scope="row" className="py-1 pl-3 pr-2 text-left font-normal">
                        <Link href={`/teams/${team.id}`} className={cn('flex min-h-11 items-center gap-2', focusRing)}>
                          <TeamCrest src={team.logo} name="" size={20} />
                          <span className="min-w-0 max-w-[132px] truncate font-semibold text-ink">{team.name}</span>
                        </Link>
                      </th>
                      {GOAL_COLUMNS.map((c) => (
                        <td key={c} className={cn('px-2 py-1 text-right tabular-nums', c === column ? 'font-bold text-pitch' : 'text-ink')}>
                          {c === 'avgTotal' ? (team.goals.avgTotal === null ? '–' : number(team.goals.avgTotal)) : pct(team.goals[c])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Block>
            <p className="px-5 pt-3 text-[13.5px] leading-snug text-ink-muted">
              {t('Teams with fewer than 3 finished matches are left out. Goals after 90 minutes, both teams’ goals counted.')}
            </p>
          </>
        )}
      </StatsGate>
      <HomeLegal />
    </>
  );
}
