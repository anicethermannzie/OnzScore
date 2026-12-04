'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { format } from 'date-fns';
import { FormBall, TeamCrest } from '@/components/brand';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { ListSkeleton } from '@/components/home-screen/HomeStates';
import { Block, StateBlock } from '@/components/screens/Block';
import { useShellHeader } from '@/components/shell/shellStore';
import { useLocale } from '@/i18n/LocaleProvider';
import { matchApi } from '@/lib/api';
import { toFormResult, type TeamSummary } from '@/lib/leagueStats';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';

type State = { status: 'loading' } | { status: 'missing' } | { status: 'error' } | { status: 'ready'; data: TeamSummary };
const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pitch';

/** One team: its recent form, its next matches, and its season statistics in each competition. */
export default function TeamPage() {
  const { teamId } = useParams<{ teamId: string }>();
  const id = Number.parseInt(teamId, 10);
  const { t, locale, dateLocale } = useLocale();
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const [state, setState] = useState<State & { for: number }>({ status: 'loading', for: id });
  const [attempt, setAttempt] = useState(0);
  const gap = locale === 'fr' ? ' ' : '';

  useEffect(() => {
    let cancelled = false;
    matchApi.teamSummary(id)
      .then(({ data }) => { if (!cancelled) setState({ status: 'ready', data, for: id }); })
      .catch((err: { response?: { status?: number } }) => {
        if (cancelled) return;
        if (err?.response?.status === 404) setState({ status: 'missing', for: id });
        else { logger.error('Failed to load the team', err, { id }); setState({ status: 'error', for: id }); }
      });
    return () => { cancelled = true; };
  }, [id, attempt]);

  const current = useMemo<State>(() => state.for === id ? state : { status: 'loading' }, [state, id]);
  const name = current.status === 'ready' ? current.data.team.name : undefined;
  useShellHeader(name, undefined);

  const form = useMemo(() => {
    if (current.status !== 'ready') return [];
    const withForm = current.data.competitions.map((c) => c.stats).filter((s) => s && s.form.length > 0);
    return withForm.length ? withForm[0]!.form : [];
  }, [current]);

  if (current.status === 'loading') return <ListSkeleton groups={2} showProbabilities={false} />;
  if (current.status === 'missing' || Number.isNaN(id)) {
    return <StateBlock title={t('We could not find this team.')} text={t('Only the clubs of the competitions OnzScore follows are listed.')} action={{ label: t('Find a team'), href: '/teams' }} />;
  }
  if (current.status === 'error') {
    return <StateBlock alert title={t('We could not load this team.')} action={{ label: t('Try again'), onClick: () => { setState({ status: 'loading', for: id }); setAttempt((n) => n + 1); } }} />;
  }

  const { team, competitions, next } = current.data;
  const pct = (share: number | null) => (share === null ? '–' : `${Math.round(share * 100)}${gap}%`);
  const num = (n: number | null) => (n === null ? '–' : n.toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  return (
    <>
      <Block as="div" className="flex items-center gap-3 px-4 py-4">
        <TeamCrest src={team.logo} name="" size={48} />
        <div className="min-w-0">
          <h2 className="truncate text-[22px] font-bold leading-tight text-ink">{team.name}</h2>
          <p className="truncate text-[14px] text-ink-muted">{competitions.map((c) => t(c.league.name)).join(', ')}</p>
        </div>
      </Block>

      {form.length > 0 && (
        <Block aria-label={t('Recent form')} className="px-4 py-4">
          <h2 className="text-[18px] font-bold text-ink">{t('Recent form')}</h2>
          <div className="mt-3 flex flex-wrap gap-3">{form.map((r, i) => <FormBall key={i} result={toFormResult(r)} size={30} letter={locale === 'en' ? r : undefined} label={t(r === 'W' ? 'Win' : r === 'D' ? 'Draw' : 'Loss')} />)}</div>
        </Block>
      )}

      <Block aria-label={t('Next 7 days')} className="pt-4">
        <h2 className="px-4 text-[18px] font-bold text-ink">{t('Next 7 days')}</h2>
        {next.length === 0 ? (
          <p className="px-4 py-3 text-[15px] text-ink-muted">{t('No match scheduled in the next 7 days.')}</p>
        ) : (
          <ul className="mt-2">
            {next.map((m) => (
              <li key={m.id} className="border-t border-chalk">
                <h3 className="px-4 pt-3 text-sm font-semibold text-ink-muted">{format(new Date(m.date), 'EEEE d MMMM', { locale: dateLocale })}</h3>
                <Link href={signedIn ? `/predictions/${m.id}` : '/register'} className={cn('flex min-h-[60px] items-center gap-2 px-4 py-2', focusRing)}>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15.5px] font-semibold text-ink">{m.home.name} – {m.away.name}</span>
                    <span className="block truncate text-[13.5px] text-ink-muted">{t(m.league.name)}</span>
                  </span>
                  <span className="shrink-0 text-right text-[14px] tabular-nums text-ink">{format(new Date(m.date), 'HH:mm', { locale: dateLocale })}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Block>

      {competitions.map(({ league, stats }) => (
        <Block key={league.id} aria-label={t(league.name)} className="px-4 py-4">
          <h2 className="text-[18px] font-bold text-ink">{t(league.name)}</h2>
          {!stats || stats.played === 0 ? (
            <p className="mt-2 text-[15px] text-ink-muted">{t(!stats ? 'Season statistics are not available right now.' : 'No finished match yet this season.')}</p>
          ) : (
            <dl className="mt-2 grid grid-cols-2 gap-x-4">
              {([
                [t('Matches played'), String(stats.played)],
                [t('Goals per match'), num(stats.goals.avgTotal)],
                [t('Goals scored per match'), num(stats.goals.avgFor)],
                [t('Goals conceded per match'), num(stats.goals.avgAgainst)],
                [t('Over 2.5'), pct(stats.goals.over25)],
                [t('Both score'), pct(stats.goals.btts)],
                [t('Wins in a row'), String(stats.streaks.wins)],
                [t('Matches unbeaten'), String(stats.streaks.unbeaten)],
              ] as const).map(([label, value]) => (
                <div key={label} className="border-b border-chalk py-2.5">
                  <dt className="text-[13.5px] text-ink-muted">{label}</dt>
                  <dd className="text-[20px] font-bold tabular-nums text-pitch">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </Block>
      ))}

      <HomeLegal />
    </>
  );
}
