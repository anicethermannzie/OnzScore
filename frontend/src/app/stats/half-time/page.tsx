'use client';

import { useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { GoldButton, TeamCrest } from '@/components/brand';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { ListSkeleton } from '@/components/home-screen/HomeStates';
import { buildDayTabs } from '@/components/home-screen/homeModel';
import { useHomeFeed } from '@/components/home-screen/useHomeFeed';
import { Block, StateBlock } from '@/components/screens/Block';
import { CompetitionSelect, DEFAULT_STATS_COMPETITION, StatsGate, useLeagueStats } from '@/components/stats/useLeagueStats';
import { useLocale } from '@/i18n/LocaleProvider';
import { predictionApi } from '@/lib/api';
import { HALF_FULL, halfFullShares, leagueHalfFull, type HalfFull } from '@/lib/leagueStats';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import type { ApiFixture, PredictionMarkets } from '@/types';

type Tab = 'season' | 'today';
const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';
const pill = (active: boolean) => cn(
  'h-11 whitespace-nowrap rounded-full px-4 text-[15px] transition-colors motion-reduce:transition-none', focusRing,
  active ? 'bg-pitch font-bold text-white' : 'bg-[#E4EAE7] font-medium text-ink-muted',
);
/** At most this many of today's matches are read for the model's nine outcomes (one call each, cached 30 minutes). */
const TODAY_LIMIT = 8;

type Words = { W: string; D: string; L: string };

/** One row = "Half-time: X. Full time: Y." The words depend on whose point of view the nine outcomes are in. */
function Bars({ rows, words, caption }: { rows: { key: HalfFull; share: number }[]; words: Words; caption?: string }) {
  const { t, locale } = useLocale();
  const gap = locale === 'fr' ? ' ' : '';
  const sorted = [...rows].sort((a, b) => b.share - a.share);
  const top = sorted[0]?.share ?? 0;
  return (
    <ul aria-label={caption}>
      {sorted.map((r) => {
        const [ht, ft] = r.key.split('/') as [keyof Words, keyof Words];
        return (
          <li key={r.key} className="border-b border-chalk py-2.5 last:border-b-0">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-[14.5px] leading-snug text-ink">{t('Half-time: {ht}. Full time: {ft}.', { ht: words[ht], ft: words[ft] })}</span>
              <span className={cn('shrink-0 text-[17px] tabular-nums', r.share === top ? 'font-bold text-pitch' : 'font-semibold text-ink')}>
                {Math.round(r.share * 100)}{gap}%
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#EEF4F1]" aria-hidden="true">
              <div className={cn('h-full rounded-full', r.share === top ? 'bg-pitch' : 'bg-pitch/45')} style={{ width: `${Math.round(r.share * 100)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The season so far: for a whole competition, or one team, how matches went from half-time to full time. */
function Season() {
  const { t } = useLocale();
  const [league, setLeague] = useState(DEFAULT_STATS_COMPETITION);
  const [teamId, setTeamId] = useState(0);
  const { state, retry } = useLeagueStats(league);

  return (
    <>
      <CompetitionSelect value={league} onChange={(id) => { setLeague(id); setTeamId(0); }} />
      <StatsGate state={state} retry={retry}>
        {(data) => {
          const team = data.teams.find((x) => x.id === teamId) ?? null;
          const subject = team ?? { halfTime: leagueHalfFull(data.teams), name: data.league.name };
          const total = subject.halfTime.matches;
          // A team's rows are from its own point of view; the competition's are from the home side's.
          const words: Words = team ? { W: t('Win'), D: t('Draw'), L: t('Loss') } : { W: t('Home win'), D: t('Draw'), L: t('Away win') };
          const rows = team ? halfFullShares(team) : total > 0 ? HALF_FULL.map((key) => ({ key, count: subject.halfTime.counts[key], share: subject.halfTime.counts[key] / total })) : null;
          return (
            <>
              <div className="px-3.5 pt-3">
                <label className="flex h-12 items-center rounded-full border border-chalk bg-white px-4 focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-pitch">
                  <span className="sr-only">{t('Team')}</span>
                  <select value={teamId} onChange={(e) => setTeamId(Number(e.target.value))} className="h-full w-full bg-transparent text-[16px] text-ink outline-none">
                    <option value={0}>{t('The whole competition')}</option>
                    {data.teams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </label>
              </div>
              {rows ? (
                <Block as="div" className="px-4 pt-3">
                  <h2 className="flex items-center gap-2 text-[18px] font-bold text-ink">
                    {team && <TeamCrest src={team.logo} name="" size={22} />}{team ? team.name : t(data.league.name)}
                  </h2>
                  <p className="mt-0.5 pb-1 text-[14px] text-ink-muted">{t('Over {n} matches with a half-time score.', { n: total })}</p>
                  <Bars rows={rows} words={words} caption={t('The nine half-time and full-time outcomes')} />
                </Block>
              ) : (
                <StateBlock title={t('No half-time score yet for this selection.')} />
              )}
            </>
          );
        }}
      </StatsGate>
    </>
  );
}

/** Today's matches: the model's nine outcomes for each one. These probabilities are VIP content. */
function Today({ vip }: { vip: boolean }) {
  const { t } = useLocale();
  const today = useMemo(() => buildDayTabs()[1].date, []);
  const feed = useHomeFeed(today, true);
  const analysed = useMemo(() => feed.fixtures.filter((f) => feed.predictions.has(f.fixture.id)).slice(0, TODAY_LIMIT), [feed.fixtures, feed.predictions]);
  const [markets, setMarkets] = useState<Map<number, PredictionMarkets | null>>(() => new Map());

  useEffect(() => {
    if (!vip || analysed.length === 0) return;
    let cancelled = false;
    (async () => {
      for (const f of analysed) {
        if (cancelled) return;
        try {
          const { data } = await predictionApi.markets(f.fixture.id);
          const m = (data as { data?: { markets?: PredictionMarkets } })?.data?.markets ?? null;
          if (!cancelled) setMarkets((prev) => new Map(prev).set(f.fixture.id, m));
        } catch (err) {
          logger.error('Failed to load the half-time markets', err, { fixtureId: f.fixture.id });
          if (!cancelled) setMarkets((prev) => new Map(prev).set(f.fixture.id, null));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [vip, analysed]);

  if (!vip) {
    return (
      <section className="mx-3.5 mt-3">
        <div className="flex items-center gap-4 rounded-card border border-dashed border-gold bg-gold-bg p-4">
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold text-gold-text"><Lock className="h-5 w-5" strokeWidth={2} /></span>
          <div>
            <h2 className="text-[17px] font-bold text-ink">{t('The model’s nine outcomes are for VIP members')}</h2>
            <p className="mt-0.5 text-[14.5px] leading-snug text-ink-muted">{t('For each match of the day: the chance of every half-time and full-time combination.')}</p>
          </div>
        </div>
        <GoldButton href="/vip" className="mt-3 w-full">{t('Go VIP')}</GoldButton>
      </section>
    );
  }
  if (feed.status === 'loading') return <ListSkeleton groups={2} showProbabilities={false} />;
  if (feed.status === 'error') return <StateBlock alert title={t('We could not load the matches.')} action={{ label: t('Try again'), onClick: feed.retry }} />;
  if (analysed.length === 0) return <StateBlock title={t('No match analysed yet today.')} text={t('Readings appear as soon as the day’s matches have been studied.')} />;

  const toRows = (m: PredictionMarkets | null) => {
    const h = m?.halftime_fulltime;
    if (!h) return null;
    return HALF_FULL.map((key) => {
      const [ht, ft] = key.split('/');
      const name = (l: string) => (l === 'W' ? 'home' : l === 'L' ? 'away' : 'draw');
      return { key, share: (h as unknown as Record<string, number>)[`${name(ht)}_${name(ft)}`] ?? 0 };
    });
  };

  return (
    <>
      {analysed.map((f: ApiFixture) => {
        const m = markets.get(f.fixture.id);
        const rows = m === undefined ? undefined : toRows(m);
        return (
          <Block key={f.fixture.id} aria-label={`${f.teams.home.name} – ${f.teams.away.name}`} className="px-4 pt-3">
            <h2 className="flex items-center gap-2 text-[16.5px] font-bold text-ink">
              <TeamCrest src={f.teams.home.logo} name="" size={20} /><span className="min-w-0 truncate">{f.teams.home.name} – {f.teams.away.name}</span><TeamCrest src={f.teams.away.logo} name="" size={20} />
            </h2>
            {rows === undefined ? <div aria-hidden="true" className="my-3 h-24 rounded-card bg-chalk motion-safe:animate-pulse" />
              : rows === null ? <p className="py-3 text-[15px] text-ink-muted">{t('The model has no reading for this match.')}</p>
                : <Bars rows={rows} words={{ W: t('{team} win', { team: f.teams.home.name }), D: t('Draw'), L: t('{team} win', { team: f.teams.away.name }) }} />}
          </Block>
        );
      })}
    </>
  );
}

/** Half-time and full time: the nine combinations, from the season so far and from the model for today. */
export default function HalfTimePage() {
  const { t } = useLocale();
  const [tab, setTab] = useState<Tab>('season');
  const vip = useAuthStore((s) => s.isAuthenticated && s.user?.plan === 'vip');
  return (
    <>
      <div role="group" aria-label={t('Half-time sections')} className="grid grid-cols-2 gap-2 px-3.5 pt-3">
        <button type="button" aria-pressed={tab === 'season'} onClick={() => setTab('season')} className={pill(tab === 'season')}>{t('This season')}</button>
        <button type="button" aria-pressed={tab === 'today'} onClick={() => setTab('today')} className={pill(tab === 'today')}>{t('Today’s matches')}</button>
      </div>
      {tab === 'season' ? <Season /> : <Today vip={vip} />}
      <HomeLegal />
    </>
  );
}
