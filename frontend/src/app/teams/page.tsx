'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { format } from 'date-fns';
import { ChevronRight } from 'lucide-react';
import { TeamCrest } from '@/components/brand';
import { MatchSearch } from '@/components/home-screen/HomeControls';
import { Block, StateBlock } from '@/components/screens/Block';
import { useLocale } from '@/i18n/LocaleProvider';
import { matchApi } from '@/lib/api';
import { isSearchable, searchCompetitions, todayState, type TeamSearchHit } from '@/lib/search';

type Status = 'idle' | 'loading' | 'done' | 'error';
const rowLink = 'flex min-h-[52px] items-center gap-3 border-t border-chalk px-4 text-[15px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pitch';

function TeamSearch() {
  const { t, dateLocale } = useLocale();
  const params = useSearchParams();
  const [query, setQuery] = useState(() => params?.get('q') ?? '');
  const [teams, setTeams] = useState<TeamSearchHit[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [indexing, setIndexing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const searchable = isSearchable(query);
  const competitions = useMemo(() => searchCompetitions(query, t), [query, t]);

  // Debounced; a newer query cancels the older one's answer.
  useEffect(() => {
    if (!isSearchable(query)) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setStatus('loading');
      try {
        const { data } = await matchApi.searchTeams(query.trim());
        if (cancelled) return;
        setTeams(data.teams ?? []);
        setIndexing(!data.ready);
        setStatus('done');
      } catch {
        if (!cancelled) { setTeams([]); setStatus('error'); }
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, attempt]);

  const nothing = searchable && status === 'done' && teams.length === 0 && competitions.length === 0;

  return (
    <>
      <div className="pt-2"><MatchSearch value={query} onChange={setQuery} /></div>

      {!searchable && (
        <p className="px-5 pt-4 text-[15px] leading-relaxed text-ink-muted">{t('Type at least 2 letters. Accents and small typos are fine.')}</p>
      )}

      {searchable && competitions.length > 0 && (
        <Block aria-label={t('Competitions')}>
          <h2 className="px-4 py-3 text-[13.5px] font-semibold text-ink-muted">{t('Competitions')}</h2>
          {competitions.map((c) => (
            <Link key={c.id} href={`/leagues/${c.id}`} className={rowLink}>
              <span className="min-w-0 flex-1 truncate font-semibold">{t(c.name)}</span>
              <span className="shrink-0 text-[13.5px] text-ink-muted">{t(c.country)}</span>
              <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
            </Link>
          ))}
        </Block>
      )}

      {searchable && teams.map((team) => (
        <Block key={team.id} aria-label={team.name}>
          <div className="flex items-center gap-3 px-4 py-3">
            <TeamCrest src={team.logo} name="" size={28} />
            <Link href={`/teams/${team.id}`} className="min-w-0 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch">
              <h2 className="truncate text-[17px] font-bold text-ink">{team.name}</h2>
              <p className="truncate text-[13.5px] text-ink-muted">{team.leagues.join(', ')}</p>
            </Link>
          </div>
          {team.today && (() => {
            const f = team.today;
            const state = todayState(f.status);
            const hasScore = (state === 'live' || state === 'finished') && f.goals.home !== null && f.goals.away !== null;
            return (
              <Link href={`/predictions/${f.id}`} className={rowLink}>
                {state === 'live' && <span className="shrink-0 rounded-md bg-down px-1.5 py-1 text-[12.5px] font-bold leading-none text-white">{t('Live')}</span>}
                <span className="min-w-0 flex-1 truncate font-semibold">{f.home.name} – {f.away.name}</span>
                <span className="shrink-0 font-bold tabular-nums">
                  {hasScore ? `${f.goals.home} – ${f.goals.away}` : state === 'off' ? t('Postponed or cancelled') : format(new Date(f.date), 'HH:mm')}
                </span>
              </Link>
            );
          })()}
          {team.next.map((f) => (
            <Link key={f.id} href={`/predictions/${f.id}`} className={rowLink}>
              <span className="min-w-0 flex-1 truncate">{f.home.name} – {f.away.name}</span>
              <span className="shrink-0 text-[13.5px] tabular-nums text-ink-muted">{format(new Date(f.date), t('EEE d MMM, HH:mm'), { locale: dateLocale })}</span>
            </Link>
          ))}
          {!team.today && team.next.length === 0 && (
            <p className="border-t border-chalk px-4 py-3 text-[15px] text-ink-muted">{t('No upcoming match scheduled.')}</p>
          )}
        </Block>
      ))}

      {searchable && status === 'loading' && teams.length === 0 && (
        <div aria-hidden="true" className="mx-3.5 mt-3 h-[120px] rounded-card bg-chalk motion-safe:animate-pulse" />
      )}
      {searchable && status === 'error' && (
        <StateBlock alert title={t('Team search is unavailable right now. Please try again in a moment.')} action={{ label: t('Try again'), onClick: () => setAttempt((n) => n + 1) }} />
      )}
      {nothing && !indexing && (
        <StateBlock title={t('No team or competition found. Check the spelling or try fewer letters.')} action={{ label: t('Clear the search'), onClick: () => setQuery('') }} />
      )}
      {searchable && indexing && status === 'done' && (
        <p className="px-5 pt-4 text-[13.5px] text-ink-muted">{t('The team list is still loading; some teams may be missing for a few minutes.')}</p>
      )}
    </>
  );
}

/** Find a team: by name, on any date, with today's match and the next ones. */
export default function TeamsPage() {
  return <Suspense fallback={null}><TeamSearch /></Suspense>;
}
