'use client';

import { useEffect, useState } from 'react';
import { matchApi } from '@/lib/api';
import { useLocale } from '@/i18n/LocaleProvider';
import type { ApiFixture } from '@/types';

interface TeamSeason {
  goals?: { for?: { minute?: Record<string, { total?: number | null }>; average?: Record<string, string | number | null> }; against?: { average?: Record<string, string | number | null> } };
  fixtures?: { played?: Record<string, number>; wins?: Record<string, number>; draws?: Record<string, number>; loses?: Record<string, number> };
  lineups?: { formation: string; played: number }[];
}
type Result = { id: number; status: 'ready'; stats: TeamSeason | null } | { id: number; status: 'error' };
const block = 'mx-3.5 mt-3 rounded-card border border-chalk bg-surface p-4';

function SeasonTeam({ team, league, season }: { team: ApiFixture['teams']['home']; league: number; season: number }) {
  const { t, intlLocale } = useLocale();
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void matchApi.teamStats(team.id, league, season).then(({ data }) => {
      if (!active) return;
      const raw = data?.response;
      setResult({ id: team.id, status: 'ready', stats: raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as TeamSeason : null });
    }).catch(() => { if (active) setResult({ id: team.id, status: 'error' }); });
    return () => { active = false; };
  }, [team.id, league, season, attempt]);
  const current = result?.id === team.id ? result : null;
  const stats = current?.status === 'ready' ? current.stats : null;
  const minutes = Object.entries(stats?.goals?.for?.minute ?? {}).filter(([,v]) => v && typeof v.total === 'number' && Number.isFinite(v.total) && v.total >= 0);
  const total = minutes.reduce((sum, [,value]) => sum + value.total!, 0);
  const formations = (Array.isArray(stats?.lineups) ? stats.lineups : []).filter(v => v && typeof v.formation === 'string' && Number.isFinite(v.played) && v.played > 0).toSorted((a,b) => b.played - a.played);
  const format = (value: unknown) => {
    if (value === null || value === undefined || value === '') return '—';
    const number = Number(value);
    return Number.isFinite(number) ? new Intl.NumberFormat(intlLocale, { maximumFractionDigits: 2 }).format(number) : '—';
  };
  return (
    <section className={block}>
      <h2 className="text-lg font-semibold">{team.name}</h2>
      <p className="mt-1 text-xs text-ink-muted">{t('Season {year}', { year: season })}</p>
      {!current && <p role="status" className="py-6 text-sm text-ink-muted">{t('Loading statistics…')}</p>}
      {current?.status === 'error' && <div className="mt-4"><p className="text-sm text-ink-muted">{t('Statistics could not be loaded.')}</p><button type="button" onClick={() => setAttempt(n => n + 1)} className="mt-2 min-h-11 text-sm font-semibold text-pitch underline">{t('Try again')}</button></div>}
      {current?.status === 'ready' && !stats && <p className="mt-4 text-sm text-ink-muted">{t('No season statistics available.')}</p>}
      {stats && <>
        <h3 className="mb-3 mt-6 text-sm font-semibold">{t('Home and away performance')}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead><tr className="border-b border-chalk text-xs text-ink-muted"><th scope="col" className="py-3 pr-4">{t('Statistics')}</th><th scope="col">{t('Home matches')}</th><th scope="col">{t('Away matches')}</th></tr></thead>
            <tbody>{[
              [t('Played'), stats.fixtures?.played], [t('Wins'), stats.fixtures?.wins], [t('Draws'), stats.fixtures?.draws], [t('Losses'), stats.fixtures?.loses],
              [t('Goals scored per match'), stats.goals?.for?.average], [t('Goals conceded per match'), stats.goals?.against?.average],
            ].map(([label, values]) => <tr key={String(label)} className="border-b border-chalk/60"><th scope="row" className="py-3 pr-4 font-normal">{String(label)}</th><td>{format((values as Record<string, unknown> | undefined)?.home)}</td><td>{format((values as Record<string, unknown> | undefined)?.away)}</td></tr>)}</tbody>
          </table>
        </div>
        <h3 className="mb-3 mt-6 text-sm font-semibold">{t('When goals are scored')}</h3>
        <p className="mb-4 text-xs leading-5 text-ink-muted">{t('All season matches combined. These are historical counts, not predictions.')}</p>
        {total > 0 ? <dl className="space-y-3">{minutes.map(([interval, bucket]) => {
          const share = bucket.total! / total * 100;
          return <div key={interval}><div className="flex justify-between text-sm"><dt>{interval} min</dt><dd className="tabular-nums">{format(share)}% · {bucket.total}</dd></div><div aria-hidden="true" className="mt-2 h-2 rounded-full bg-sage"><div className="h-full rounded-full bg-pitch" style={{ width: `${share}%` }} /></div></div>;
        })}</dl> : <p className="text-sm text-ink-muted">{t(minutes.length ? 'No goals recorded for this season.' : 'Goal timing data is unavailable.')}</p>}
        <h3 className="mb-3 mt-6 text-sm font-semibold">{t('Most used formations')}</h3>
        {formations.length ? <ul className="divide-y divide-chalk">{formations.map(v => <li key={v.formation} className="flex justify-between py-3 text-sm"><span>{v.formation}</span><span className="tabular-nums">{t('{n} matches', { n: v.played })}</span></li>)}</ul> : <p className="text-sm text-ink-muted">{t('Formation history is unavailable.')}</p>}
      </>}
    </section>
  );
}

export function TeamSeasonPanels({ fixture }: { fixture: ApiFixture }) {
  return <>{[fixture.teams.home, fixture.teams.away].map(team => <SeasonTeam key={`${team.id}:${fixture.league.id}:${fixture.league.season}`} team={team} league={fixture.league.id} season={fixture.league.season} />)}</>;
}
