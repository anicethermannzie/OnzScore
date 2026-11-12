'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { TeamCrest } from '@/components/brand';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { ListSkeleton, LoadError } from '@/components/home-screen/HomeStates';
import { buildDayTabs } from '@/components/home-screen/homeModel';
import { useHomeFeed } from '@/components/home-screen/useHomeFeed';
import { Block, StateBlock } from '@/components/screens/Block';
import { useLocale } from '@/i18n/LocaleProvider';
import { matchApi } from '@/lib/api';
import { logger } from '@/lib/logger';
import { toH2HMatches } from '@/lib/matchDetail';
import { cn } from '@/lib/utils';
import { headToHead } from '@/lib/whyThisPick';
import { useAuthStore } from '@/stores/authStore';
import type { ApiFixture, H2HMatch } from '@/types';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pitch';
/**
 * Only matches the model already analysed are read: their head-to-head is already in match-service's
 * cache (the model fetched it), so this page adds no API-Football call for them.
 */
const LIMIT = 30;

interface Row { fixture: ApiFixture; played: number; homeWins: number; draws: number; awayWins: number }

function Tally({ row }: { row: Row }) {
  const { t, locale } = useLocale();
  const { played, homeWins, draws, awayWins } = row;
  const gap = locale === 'fr' ? ' ' : '';
  const pct = (n: number) => Math.round((n / played) * 100);
  return (
    <>
      <div
        role="img"
        aria-label={t('{home} {h} wins, {d} draws, {away} {a} wins', { home: row.fixture.teams.home.name, away: row.fixture.teams.away.name, h: homeWins, d: draws, a: awayWins })}
        className="mt-2 flex h-6 overflow-hidden rounded-[7px] border border-pitch text-[12.5px] font-bold tabular-nums"
      >
        {homeWins > 0 && <span style={{ flexGrow: homeWins }} className="basis-0 bg-pitch px-1.5 leading-[22px] text-white">{homeWins}</span>}
        {draws > 0 && <span style={{ flexGrow: draws }} className="basis-0 bg-[#EEF4F1] px-1.5 text-center leading-[22px] text-ink">{draws}</span>}
        {awayWins > 0 && <span style={{ flexGrow: awayWins }} className="basis-0 bg-mint px-1.5 text-right leading-[22px] text-ink">{awayWins}</span>}
      </div>
      <p className="mt-1 text-[13px] text-ink-muted">{pct(homeWins)}{gap}% · {pct(draws)}{gap}% · {pct(awayWins)}{gap}%</p>
    </>
  );
}

/** Head-to-head of today's matches: how many times the two teams met lately and who won, most meetings first. */
export default function HeadToHeadPage() {
  const { t } = useLocale();
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const today = useMemo(() => buildDayTabs()[1].date, []);
  const feed = useHomeFeed(today, true);
  const candidates = useMemo(() => feed.fixtures.filter((f) => feed.predictions.has(f.fixture.id)).slice(0, LIMIT), [feed.fixtures, feed.predictions]);
  const [rows, setRows] = useState<Row[]>([]);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(0);

  useEffect(() => {
    if (feed.status !== 'ready') return;
    let cancelled = false;
    const queue = [...candidates];
    const worker = async () => {
      while (queue.length && !cancelled) {
        const fixture = queue.shift()!;
        try {
          const { data } = await matchApi.h2h(fixture.teams.home.id, fixture.teams.away.id);
          const games: H2HMatch[] = toH2HMatches((data as { response?: ApiFixture[] })?.response);
          const tally = headToHead(games, fixture.teams.home.name, fixture.teams.away.name);
          if (!cancelled) setRows((prev) => [...prev, { fixture, played: tally?.played ?? 0, homeWins: tally?.homeWins ?? 0, draws: tally?.draws ?? 0, awayWins: tally?.awayWins ?? 0 }]);
        } catch (err) {
          logger.error('Failed to load head-to-head', err, { fixtureId: fixture.fixture.id });
          if (!cancelled) setFailed((n) => n + 1);
        }
      }
    };
    void Promise.all([worker(), worker(), worker()]).then(() => { if (!cancelled) setDone(true); });
    return () => { cancelled = true; };
  }, [feed.status, candidates]);

  const sorted = useMemo(() => [...rows].sort((a, b) => b.played - a.played || a.fixture.fixture.date.localeCompare(b.fixture.fixture.date)), [rows]);
  const met = sorted.filter((r) => r.played > 0);
  const firstMeeting = sorted.length - met.length;

  if (feed.status === 'loading') return <ListSkeleton groups={2} showProbabilities={false} />;
  if (feed.status === 'error') return <LoadError onRetry={feed.retry} />;

  return (
    <>
      {candidates.length === 0 ? (
        <StateBlock title={t('No match analysed yet today.')} text={t('Readings appear as soon as the day’s matches have been studied.')} action={{ label: t("See today's matches"), href: '/' }} />
      ) : (
        <>
          <p className="px-5 pt-3 text-[14.5px] leading-snug text-ink-muted">{t('The last meetings of the two teams in today’s matches, most meetings first.')}</p>
          {met.length > 0 && (
            <Block as="div">
              <ul>
                {met.map((row) => (
                  <li key={row.fixture.fixture.id} className="border-b border-chalk last:border-b-0">
                    <Link href={signedIn ? `/predictions/${row.fixture.fixture.id}` : '/register'} className={cn('block px-3 py-3', focusRing)}>
                      <span className="flex items-center gap-2">
                        <TeamCrest src={row.fixture.teams.home.logo} name="" size={22} />
                        <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-ink">{row.fixture.teams.home.name} – {row.fixture.teams.away.name}</span>
                        <TeamCrest src={row.fixture.teams.away.logo} name="" size={22} />
                        <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
                      </span>
                      <span className="mt-1 block text-[13.5px] text-ink-muted">{t('{n} meetings', { n: row.played })}</span>
                      <Tally row={row} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Block>
          )}
          {!done && <div aria-hidden="true" className="mx-3.5 mt-3 h-24 rounded-card bg-chalk motion-safe:animate-pulse" />}
          {done && met.length === 0 && <StateBlock title={t('None of today’s matches has a recent meeting on record.')} />}
          {done && firstMeeting > 0 && met.length > 0 && <p className="px-5 pt-3 text-[13.5px] text-ink-muted">{t('{n} other matches have no recent meeting on record.', { n: firstMeeting })}</p>}
          {done && failed > 0 && <p role="alert" className="px-5 pt-3 text-[13.5px] text-down">{t('{n} matches could not be read.', { n: failed })}</p>}
        </>
      )}
      <HomeLegal />
    </>
  );
}
