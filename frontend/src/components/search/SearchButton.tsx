'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { format } from 'date-fns';
import { Search, X } from 'lucide-react';
import { matchApi } from '@/lib/api';
import { competitionLogo } from '@/lib/competitions';
import { isSearchable, searchCompetitions, todayState, type TeamSearchHit, type TodayFixture } from '@/lib/search';
import { useLocale } from '@/i18n/LocaleProvider';
import { cn } from '@/lib/utils';

type Status = 'idle' | 'loading' | 'done' | 'error';

/**
 * Magnifier in the header. Opens a full-screen search: competitions are matched
 * on the device, teams come from match-service with their next fixtures, so a
 * team is found whatever day it plays.
 */
export function SearchButton() {
  const { t, dateLocale } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [teams, setTeams] = useState<TeamSearchHit[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [indexing, setIndexing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const competitions = useMemo(() => searchCompetitions(query, t), [query, t]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open]);

  // Debounced team search; a newer query cancels the older one's result.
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
  }, [query]);

  const searchable = isSearchable(query);
  const nothing = searchable && status === 'done' && teams.length === 0 && competitions.length === 0;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t('Search a team or a competition')}
        className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
        <Search className="h-5 w-5" aria-hidden="true" />
      </button>

      {open && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-background" role="dialog" aria-modal="true" aria-label={t('Search')}>
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} type="search" inputMode="search"
              autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={60}
              placeholder={t('Team or competition, e.g. Juventus, Turquie')}
              className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground" />
            <button type="button" onClick={() => setOpen(false)} aria-label={t('Close')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
            {!searchable && <p className="mt-6 text-sm text-muted-foreground">{t('Type at least 2 letters. Accents and small typos are fine.')}</p>}

            {searchable && competitions.length > 0 && (
              <section className="mt-5">
                <h2 className="label text-muted-foreground">{t('Competitions')}</h2>
                <ul className="mt-2 divide-y divide-border rounded-lg border border-border bg-card">
                  {competitions.map((c) => (
                    <li key={c.id}>
                      <Link href={`/leagues/${c.id}`} onClick={() => setOpen(false)} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                        <Image src={competitionLogo(c.id)} alt="" width={28} height={28} className="h-7 w-7 object-contain" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{t(c.name)}</span>
                          <span className="block truncate text-xs text-muted-foreground">{c.flag} {t(c.country)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {searchable && teams.length > 0 && (
              <section className="mt-5">
                <h2 className="label text-muted-foreground">{t('Teams')}</h2>
                <ul className="mt-2 space-y-3">
                  {teams.map((team) => (
                    <li key={team.id} className="rounded-lg border border-border bg-card p-3">
                      <Link href={`/teams/${team.id}`} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                        {team.logo && <Image src={team.logo} alt="" width={28} height={28} className="h-7 w-7 object-contain" />}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{team.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{team.leagues.join(' · ')}</span>
                        </span>
                      </Link>
                      {team.today && <TodayRow fixture={team.today} onOpen={() => setOpen(false)} />}
                      {team.next.length > 0 ? (
                        <ul className="mt-2 space-y-1">
                          {team.next.map((f) => (
                            <li key={f.id}>
                              <Link href={`/predictions/${f.id}`} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted/60">
                                <span className="w-24 shrink-0 text-xs text-muted-foreground">{format(new Date(f.date), t('EEE d MMM, HH:mm'), { locale: dateLocale })}</span>
                                <span className="min-w-0 flex-1 truncate">{f.home.name} – {f.away.name}</span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : !team.today && (
                        <p className="mt-2 text-xs text-muted-foreground">{t('No upcoming match scheduled.')}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {searchable && status === 'loading' && teams.length === 0 && <p className="mt-6 text-sm text-muted-foreground">{t('Searching…')}</p>}
            {searchable && status === 'error' && <p className="mt-6 text-sm text-muted-foreground">{t('Team search is unavailable right now. Please try again in a moment.')}</p>}
            {searchable && indexing && status === 'done' && <p className="mt-6 text-xs text-muted-foreground">{t('The team list is still loading; some teams may be missing for a few minutes.')}</p>}
            {nothing && !indexing && <p className="mt-6 text-sm text-muted-foreground">{t('No team or competition found. Check the spelling or try fewer letters.')}</p>}
          </div>
        </div>
      )}
    </>
  );
}

/** Today's match at the top of a team: the score as soon as it has started. */
function TodayRow({ fixture, onOpen }: { fixture: TodayFixture; onOpen: () => void }) {
  const { t, dateLocale } = useLocale();
  const state = todayState(fixture.status);
  const hasScore = (state === 'live' || state === 'finished') && fixture.goals.home !== null && fixture.goals.away !== null;
  const badge =
    state === 'live' ? (fixture.status === 'HT' ? t('Half-time') : fixture.elapsed ? t('Live {min}′', { min: fixture.elapsed }) : t('Live'))
    : state === 'finished' ? t('Full time')
    : state === 'off' ? t('Postponed or cancelled')
    : t('Today {time}', { time: format(new Date(fixture.date), 'HH:mm', { locale: dateLocale }) });
  return (
    <Link href={`/predictions/${fixture.id}`} onClick={onOpen}
      className={cn('mt-3 block rounded-md border px-3 py-2.5 transition-colors hover:bg-muted/60',
        state === 'live' ? 'border-primary/50 bg-primary/[0.06]' : 'border-border bg-background/40')}>
      <span className={cn('flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide',
        state === 'live' ? 'text-primary' : 'text-muted-foreground')}>
        {state === 'live' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" aria-hidden="true" />}
        {badge}
        <span className="ml-auto truncate font-normal normal-case tracking-normal">{fixture.league.name}</span>
      </span>
      <span className="mt-1.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
        <span className="truncate font-medium">{fixture.home.name}</span>
        <span className="num min-w-[3rem] text-center text-base font-bold">
          {hasScore ? `${fixture.goals.home} – ${fixture.goals.away}` : '–'}
        </span>
        <span className="truncate text-right font-medium">{fixture.away.name}</span>
      </span>
    </Link>
  );
}
