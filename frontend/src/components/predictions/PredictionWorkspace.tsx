'use client';
import { BrandText } from '@/components/common/BrandText';

import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Check, Lock, MessageCircle, Share2, Star } from 'lucide-react';
import { FormBall, GoldButton, TeamCrest, type FormResult } from '@/components/brand';
import { MatchChat } from '@/components/chat/MatchChat';
import { WinsInWords } from '@/components/common/PlainOdds';
import { FreePickBanner } from '@/components/freepick/FreePickCard';
import { AiInsightsPanel } from '@/components/match/AiInsightsPanel';
import { MarketAccordion } from '@/components/match/MarketAccordion';
import { MatchLineups } from '@/components/match/MatchLineups';
import { MatchTimeline } from '@/components/match/MatchTimeline';
import { MomentumChart } from '@/components/match/MomentumChart';
import { OddsButton } from '@/components/match/OddsButton';
import { MyPickPanel } from '@/components/mypicks/MyPickPanel';
import { AlgorithmBreakdown } from '@/components/predictions/AlgorithmBreakdown';
import { ConfidenceMeter } from '@/components/predictions/ConfidenceMeter';
import { LockedMarkets } from '@/components/predictions/LockedMarkets';
import { ShareImageButton } from '@/components/predictions/ShareImageButton';
import { WhyThisPick } from '@/components/predictions/WhyThisPick';
import { TeamSeasonPanels } from '@/components/predictions/TeamSeasonPanels';
import { headerButton } from '@/components/shell/AppHeader';
import { useShellHeader } from '@/components/shell/shellStore';
import { CalmGate } from '@/components/wellbeing/CalmGate';
import { useHydrated } from '@/hooks/useHydrated';
import { useLocale } from '@/i18n/LocaleProvider';
import { useMarketLabel } from '@/i18n/marketLabels';
import { tk } from '@/i18n/translate';
import { matchApi } from '@/lib/api';
import { modelPicks, mostLikely, type Market } from '@/lib/markets';
import { isTodayUtc } from '@/lib/shareCard';
import { cn, formatTime, isMatchFinished, isMatchHalftime, isMatchInProgress } from '@/lib/utils';
import { headToHead, recentForm } from '@/lib/whyThisPick';
import { useFavoritesStore } from '@/stores/favoritesStore';
import type { ApiFixture, H2HMatch, MatchOdds, Prediction } from '@/types';

type Tab = 'overview' | 'live' | 'insights' | 'chat' | 'lineups';
/** The page's own tabs: "model" holds what the old overview showed below its headline. */
type View = 'overview' | 'model' | 'season' | 'live' | 'insights' | 'chat' | 'lineups';

interface Props {
  fixture: ApiFixture;
  prediction: Prediction | null;
  /** True while the prediction is still loading: show a placeholder, not "unavailable". */
  predictionPending?: boolean;
  predictionFailed?: boolean;
  onRetryPrediction?: () => void;
  markets: Market[];
  /** True when the server withheld the VIP-only markets for this viewer. */
  marketsLocked?: boolean;
  /** True when the server applied the VIP plan to this viewer's response: the VIP block is hidden. */
  viewerIsVip?: boolean;
  h2h: H2HMatch[];
  /** Bookmaker prices are no longer displayed (v3: statistics only). Kept so the page compiles unchanged. */
  odds?: MatchOdds | null;
  bookmaker?: string | null;
  fixtureId: number;
  copied: boolean;
  decimalMode?: boolean;
  tab: Tab;
  onShare: () => void;
  onDecimalMode?: (value: boolean) => void;
  onTab: (value: Tab) => void;
  isSelected: (market: string, selection: string) => boolean;
  onSelect: (market: string, selection: string, odds: number) => void;
}

const VIEWS: { id: View; label: string }[] = [
  { id: 'overview', label: tk('Overview') },
  { id: 'model', label: tk('Model read') },
  { id: 'season', label: tk('Team statistics') },
  { id: 'live', label: tk('Live context') },
  { id: 'insights', label: tk('Deep analysis') },
  { id: 'chat', label: tk('Ask AI') },
  { id: 'lineups', label: tk('Lineups') },
];

const marketGroups = [
  { id: 'SGP', label: tk('Core signals') },
  { id: 'Totals', label: tk('Goals and corners') },
  { id: 'Halftime', label: tk('Time splits') },
  { id: 'Spreads', label: tk('Handicap') },
  { id: 'Correct Score', label: tk('Correct score') },
  { id: 'All', label: tk('Additional signals') },
] as const;

const block = 'mx-3.5 mt-3 rounded-card border border-chalk bg-surface';
const h2 = 'text-[19px] font-bold leading-tight text-ink';
const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';

/** Star in the header: marks this match as a favourite (kept on this device). */
function FavoriteStar({ fixture }: { fixture: ApiFixture }) {
  const { t } = useLocale();
  const hydrated = useHydrated();
  const id = fixture.fixture.id;
  const active = useFavoritesStore((s) => s.matches.some((m) => m.id === id));
  const toggle = useFavoritesStore((s) => s.toggleMatch);
  const on = hydrated && active;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? t('Remove this match from favorites') : t('Add this match to favorites')}
      onClick={() => toggle({
        id,
        date: fixture.fixture.date,
        home: { name: fixture.teams.home.name, logo: fixture.teams.home.logo },
        away: { name: fixture.teams.away.name, logo: fixture.teams.away.logo },
        league: { id: fixture.league.id, name: fixture.league.name },
      })}
      className={headerButton}
    >
      <Star className={cn('h-[22px] w-[22px]', on && 'fill-current')} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}

/** A team's last five results, read from the season statistics match-service already caches ("WDLWW"). */
function useRecentForm(teamId: number, leagueId: number, season: number, enabled: boolean): FormResult[] | null {
  const key = `${teamId}:${leagueId}:${season}`;
  const [data, setData] = useState<{ key: string; form: FormResult[] } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    matchApi.teamStats(teamId, leagueId, season)
      .then(({ data }) => {
        if (cancelled) return;
        const raw: unknown = (data as { response?: { form?: unknown } })?.response?.form;
        if (typeof raw !== 'string' || !raw) return;
        setData({ key, form: recentForm(raw).results });
      })
      .catch(() => { /* no form: the section is left out, nothing is made up */ });
    return () => { cancelled = true; };
  }, [teamId, leagueId, season, enabled, key]);
  return enabled && data?.key === key && data.form.length ? data.form : null;
}

function FormRow({ team, form }: { team: ApiFixture['teams']['home']; form: FormResult[] }) {
  const { t, locale } = useLocale();
  const words: Record<FormResult, string> = { V: t('Win'), N: t('Draw'), D: t('Loss') };
  return (
    <div className="flex items-center gap-3 border-b border-chalk py-3.5 last:border-b-0">
      <TeamCrest src={team.logo} name="" size={22} />
      <span className="min-w-0 flex-1 truncate text-[15.5px] font-semibold text-ink">{team.name}</span>
      <span className="flex shrink-0 gap-2">
        {form.map((result, i) => <FormBall key={i} result={result} size={26} label={words[result]} letter={locale === 'en' ? ({ V: 'W', N: 'D', D: 'L' } as const)[result] : undefined} />)}
      </span>
    </div>
  );
}

function GoalBar({ label, value, gap }: { label: string; value: number; gap: string }) {
  return (
    <div className="border-b border-chalk py-3.5 last:border-b-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15.5px] text-ink">{label}</span>
        <span className="text-[20px] font-bold tabular-nums text-pitch">{value}{gap}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EEF4F1]" aria-hidden="true">
        <div className="h-full rounded-full bg-pitch" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export function PredictionWorkspace({ fixture, prediction, predictionPending = false, predictionFailed = false, onRetryPrediction, markets, marketsLocked = false, viewerIsVip = false, h2h, fixtureId, copied, tab, onShare, onTab, isSelected, onSelect }: Props) {
  const { t, dateLocale, locale } = useLocale();
  const ml = useMarketLabel();
  const gap = locale === 'fr' ? ' ' : '';
  const unavailableMessage = predictionPending ? t('Reading the match…')
    : predictionFailed ? t('The analysis could not be loaded. Please try again.')
      : t('The model has no reading for this match.');
  const { home, away } = fixture.teams;
  const status = fixture.fixture.status;
  const live = isMatchInProgress(status.short);
  const finished = isMatchFinished(status.short);
  const started = !['NS', 'TBD'].includes(status.short);
  const hasScore = fixture.goals.home !== null && fixture.goals.away !== null;

  // "Model read" is this component's own tab; the five others are the page's.
  const [localView, setLocalView] = useState<'model' | 'season' | null>(null);
  const view: View = localView ?? tab;
  const select = (next: View) => {
    if (next === 'model' || next === 'season') { setLocalView(next); return; }
    setLocalView(null);
    onTab(next);
  };

  const star = useMemo(() => <FavoriteStar fixture={fixture} />, [fixture]);
  useShellHeader(`${home.name} – ${away.name}`, star);

  const evidence = prediction?.factors?.evidence;
  const currentHomeForm = useRecentForm(home.id, fixture.league.id, fixture.league.season, !evidence && !predictionPending);
  const currentAwayForm = useRecentForm(away.id, fixture.league.id, fixture.league.season, !evidence && !predictionPending);
  const homeForm = evidence ? recentForm(evidence.home.form).results : currentHomeForm;
  const awayForm = evidence ? recentForm(evidence.away.form).results : currentAwayForm;

  const p = prediction
    ? { home: Math.round(prediction.home_win * 100), draw: Math.round(prediction.draw * 100), away: Math.round(prediction.away_win * 100) }
    : null;
  const top = p ? Math.max(p.home, p.draw, p.away) : 0;
  const callLabel = prediction?.prediction === 'HOME_WIN' ? t('{team} win', { team: home.name })
    : prediction?.prediction === 'AWAY_WIN' ? t('{team} win', { team: away.name })
      : prediction ? t('Draw') : null;
  const shareText = [
    `${home.name} – ${away.name} (${fixture.league.name}, ${formatTime(fixture.fixture.date)})`,
    callLabel ? `${t('OnzScore reading')}: ${callLabel}${p ? ` (${top}${gap}%)` : ''}` : null,
    t('Full analysis on OnzScore:'),
  ].filter(Boolean).join('\n');

  // Goal figures: the full markets when the viewer has them (VIP, or the free pick of the day).
  const over = prediction?.markets?.over_under?.over_2_5 ?? prediction?.goals?.over_2_5;
  const btts = prediction?.markets?.btts?.btts_yes ?? prediction?.goals?.btts_yes;
  const lastFive = h2h.slice(0, 5);
  const tally = headToHead(lastFive, home.name, away.name, 5);
  const grouped = marketGroups
    .map((group) => ({ ...group, markets: markets.filter((market) => market.category === group.id) }))
    .filter((group) => group.markets.length > 0);

  const kickoffDay = (() => {
    const date = new Date(fixture.fixture.date);
    const today = new Date();
    if (date.toDateString() !== today.toDateString()) return format(date, 'EEE d MMM', { locale: dateLocale });
    return date.getHours() >= 18 ? t('tonight') : t('today');
  })();

  const side = (team: typeof home) => (
    <div className="flex min-w-0 flex-col items-center gap-2 px-1">
      <TeamCrest src={team.logo} name="" size={56} />
      <span className="max-w-full text-center text-[16px] font-semibold text-ink">{team.name}</span>
    </div>
  );

  const figure = (key: 'home' | 'draw' | 'away', label: string) => {
    const value = p![key];
    const isTop = value === top;
    return (
      <div className="flex min-w-0 flex-col items-center px-1 text-center">
        <span className={cn('leading-none tabular-nums', isTop ? 'text-[34px] font-bold text-pitch' : 'text-[24px] font-semibold text-ink-muted')}>
          {value}{gap}%
        </span>
        <span className="mt-1.5 max-w-full text-[13.5px] leading-tight text-ink-muted">{label}</span>
      </div>
    );
  };

  return (
    <div className="text-ink">
      {/* Pitch, then the three probabilities */}
      <section aria-label={`${home.name} – ${away.name}`} className={cn(block, 'overflow-hidden shadow-hero')}>
        <div className="h-[200px] bg-[#202020]">
          <div className="grid h-full grid-cols-[1fr_auto_1fr] items-center gap-1 px-3">
            {side(home)}
            <div className="flex h-[92px] w-[92px] flex-col items-center justify-center text-ink">
              {live || finished ? (
                <>
                  {hasScore && <span className="text-[24px] font-bold leading-none tabular-nums">{fixture.goals.home} – {fixture.goals.away}</span>}
                  <span className={cn('mt-1.5 text-[12.5px] leading-none', live && 'rounded bg-down px-1.5 py-1 font-bold')}>
                    {finished ? t('Full time') : isMatchHalftime(status.short) ? t('Half-time') : status.elapsed !== null ? `${status.elapsed}′` : t('Live')}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[24px] font-bold leading-none tabular-nums">{formatTime(fixture.fixture.date)}</span>
                  <span className="mt-1.5 text-[12.5px] leading-none">{kickoffDay}</span>
                </>
              )}
            </div>
            {side(away)}
          </div>
        </div>
        <p className="border-b border-chalk px-4 py-3 text-center text-sm text-ink-muted">{fixture.league.name} · {fixture.league.season}</p>
        {p ? (
          <div className="grid grid-cols-3 items-end px-2 pb-4 pt-4">
            {figure('home', t('{team} win', { team: home.name }))}
            {figure('draw', t('Draw'))}
            {figure('away', t('{team} win', { team: away.name }))}
          </div>
        ) : (
          <div className="px-4 py-4 text-center text-[15px] text-ink-muted" role="status">
            <p>{unavailableMessage}</p>
            {predictionFailed && !predictionPending && onRetryPrediction && <button type="button" onClick={onRetryPrediction} className="mt-2 min-h-11 rounded px-4 text-pitch underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-pitch">{t('Retry')}</button>}
          </div>
        )}
      </section>

      {/* Sharing: what the old header offered */}
      <div className="mx-3.5 mt-3 flex flex-wrap gap-2">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => { e.currentTarget.href = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${window.location.href}`)}`; }}
          className={cn('inline-flex h-11 items-center gap-2 rounded-full border border-chalk bg-surface px-4 text-[14px] font-semibold text-pitch', focusRing)}
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
        </a>
        <button type="button" onClick={onShare} className={cn('inline-flex h-11 items-center gap-2 rounded-full border border-chalk bg-surface px-4 text-[14px] font-semibold text-pitch', focusRing)}>
          {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
          {copied ? t('Link copied.') : t('Copy the link')}
        </button>
        {prediction && !finished && isTodayUtc(fixture.fixture.date) && <ShareImageButton fixtureId={fixtureId} text={shareText} />}
      </div>

      <div className="mx-3.5 empty:hidden"><FreePickBanner fixtureId={fixtureId} /></div>

      {/* Tabs */}
      <nav aria-label={t('Match analysis sections')} className="scrollbar-none mt-3 flex gap-2 overflow-x-auto px-3.5 pb-1">
        {VIEWS.map(({ id, label }) => {
          const active = view === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => select(id)}
              className={cn(
                'h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-[15px] transition-colors motion-reduce:transition-none',
                focusRing,
                active ? 'bg-pitch font-bold text-white' : 'bg-sage font-medium text-ink-muted',
              )}
            >
              {t(label)}
            </button>
          );
        })}
      </nav>

      {view === 'overview' && (
        <>
          {markets.filter(market => market.options.some(option => option.key === 'over_2_5' || option.key === 'btts_yes')).map(market => (
            <section key={market.id} className={cn(block, 'p-4')}>
              <h2 className="mb-3 text-sm font-semibold">{ml(market.name)}</h2>
              <div className="grid grid-cols-2 gap-2">
                {market.options.map(option => <OddsButton key={option.name} label={ml(option.name)} odds={option.decimalOdds} probability={option.probability} recommended={modelPicks(market).has(option.name)} isSelected={isSelected(market.name, option.name)} onClick={() => onSelect(market.name, option.name, option.decimalOdds)} />)}
              </div>
            </section>
          ))}
          {prediction && (
            <div className="mx-3.5 mt-3 [&>section]:rounded-card">
              <WhyThisPick prediction={prediction} h2h={h2h} home={home.name} away={away.name} competition={fixture.league.name} />
            </div>
          )}

          {(Boolean(homeForm?.length) || Boolean(awayForm?.length)) && (
            <section className={cn(block, 'px-4 pt-4')}>
              <h2 className={h2}>{t('Recent form')}</h2>
              <p className="mt-1 text-xs text-ink-muted">{t('{competition} ({season}), oldest to newest.', { competition: fixture.league.name, season: fixture.league.season })}</p>
              <div className="mt-1">
                {homeForm && homeForm.length > 0 && <FormRow team={home} form={homeForm} />}
                {awayForm && awayForm.length > 0 && <FormRow team={away} form={awayForm} />}
              </div>
            </section>
          )}

          {lastFive.length > 0 && (
            <section className={cn(block, 'px-4 pt-4')}>
              <h2 className={h2}>{lastFive.length === 5 ? t('The last five meetings') : t('Their last meetings')}</h2>
              <ul className="mt-1">
                {lastFive.map((m) => (
                  <li key={`${m.date}-${m.homeTeam}`} className="grid grid-cols-[62px_1fr_auto_1fr] items-center gap-2 border-b border-chalk py-3 text-[14.5px]">
                    <span className="text-[13px] text-ink-muted">{format(new Date(m.date), 'MMM yy', { locale: dateLocale })}</span>
                    <span className={cn('truncate text-right', m.homeGoals > m.awayGoals ? 'font-bold text-ink' : 'text-ink')}>{m.homeTeam}</span>
                    <span className="font-bold tabular-nums text-ink">{m.homeGoals} – {m.awayGoals}</span>
                    <span className={cn('truncate', m.awayGoals > m.homeGoals ? 'font-bold text-ink' : 'text-ink')}>{m.awayTeam}</span>
                  </li>
                ))}
              </ul>
              {tally && (
                <p className="py-3 text-[14px] leading-snug text-ink-muted">
                  {t('Last {n} meetings: {home} {w} wins, {d} draws, {away} {l} wins.', { n: tally.played, home: home.name, away: away.name, w: tally.homeWins, d: tally.draws, l: tally.awayWins })}
                </p>
              )}
            </section>
          )}

          {(over !== undefined || btts !== undefined) && (
            <section className={cn(block, 'px-4 pt-4')}>
              <h2 className={h2}>{t('Goals')}</h2>
              <div className="mt-1">
                {over !== undefined && <GoalBar label={t('Over 2.5 goals')} value={Math.round(over * 100)} gap={gap} />}
                {btts !== undefined && <GoalBar label={t('Both teams score')} value={Math.round(btts * 100)} gap={gap} />}
              </div>
            </section>
          )}

          {prediction && !predictionPending && !predictionFailed && marketsLocked && !viewerIsVip && (
            <section className="mx-3.5 mt-3">
              <div className="flex items-center gap-4 rounded-card border border-dashed border-gold bg-gold-bg p-4">
                <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold text-gold-text">
                  <Lock className="h-5 w-5" strokeWidth={2} />
                </span>
                <div>
                  <h2 className="text-[17px] font-bold text-ink">{t('Detailed analysis of the match')}</h2>
                  <p className="mt-0.5 text-[14.5px] leading-snug text-ink-muted">{t('The 18 markets and all the signals, for VIP members.')}</p>
                </div>
              </div>
              <GoldButton href="/vip" className="mt-3 w-full">{t('Go VIP')}</GoldButton>
            </section>
          )}
        </>
      )}

      {view === 'model' && (
        <>
          <section className={cn(block, 'p-4')}>
            <h2 className={h2}>{callLabel ?? (predictionPending ? t('Reading the match…') : t('Awaiting model read'))}</h2>
            <p className="mt-1 text-[14.5px] text-ink-muted"><BrandText>{t('Primary outcome from the OnzScore model')}</BrandText></p>
            {prediction?.locked && (
              <p className="mt-2 flex items-start gap-1.5 text-[13.5px] text-pitch"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {t('Locked at kick-off: this is the prediction published before the match.')}</p>
            )}
            {prediction?.after_kickoff && <p className="mt-2 text-[13.5px] text-ink-muted">{t('Computed after kick-off, so it is not part of the track record.')}</p>}
            {prediction && (
              <>
                <ConfidenceMeter confidence={prediction.confidence} className="mt-4" />
                <WinsInWords p={Math.max(prediction.home_win, prediction.draw, prediction.away_win)} className="mt-3 text-[14px]" />
              </>
            )}
          </section>

          <div className="mx-3.5 mt-3 [&>section]:rounded-card">
            <MyPickPanel fixtureId={fixtureId} homeTeam={home.name} awayTeam={away.name} modelPick={prediction?.prediction ?? null} started={started} />
          </div>

          {prediction?.factors && (
            <section className={cn(block, 'p-4')}>
              <h2 className={h2}><BrandText>{t('Why OnzScore thinks this')}</BrandText></h2>
              <AlgorithmBreakdown prediction={prediction} className="mt-3" />
            </section>
          )}

          <CalmGate compact>
            <section className={cn(block, 'p-4')}>
              <h2 className={h2}>{t('Every market, in probabilities')}</h2>
              <p className="mt-1 text-[14.5px] leading-snug text-ink-muted">
                {t('The % is the model’s probability for each option. “Model pick” marks its favourite.')}
              </p>
              {grouped.map((group) => (
                <div key={group.id} className="mt-4">
                  <h3 className="mb-2 text-[15px] font-semibold text-ink">{t(group.label)}</h3>
                  {group.markets.map((market) => {
                    const picks = modelPicks(market);
                    const best = mostLikely(market);
                    return (
                      <MarketAccordion key={market.id} title={ml(market.name)} sgpBadge={market.sgpBadge} summary={`${ml(best.name)} ${Math.round(best.probability * 100)}${gap}%`}>
                        <div className="grid gap-2">
                          {market.options.map((option) => (
                            <OddsButton
                              key={option.name}
                              label={ml(option.name)}
                              odds={option.decimalOdds}
                              probability={option.probability}
                              recommended={picks.has(option.name)}
                              isSelected={isSelected(market.name, option.name)}
                              onClick={() => onSelect(market.name, option.name, option.decimalOdds)}
                            />
                          ))}
                        </div>
                      </MarketAccordion>
                    );
                  })}
                </div>
              ))}
              {grouped.length === 0 && <p className="mt-3 text-[15px] text-ink-muted">{unavailableMessage}</p>}
              {marketsLocked && <LockedMarkets shownMarketIds={markets.map((m) => m.id)} />}
            </section>
          </CalmGate>
        </>
      )}

      {view === 'season' && <TeamSeasonPanels fixture={fixture} />}
      {view === 'live' && (
        <div className="mx-3.5 mt-3 space-y-3">
          <MomentumChart fixtureId={fixtureId} isLive={live} currentMinute={status.elapsed} homeTeam={home.name} awayTeam={away.name} />
          <MatchTimeline fixtureId={fixtureId} isLive={live} />
        </div>
      )}
      {view === 'insights' && <div className="mx-3.5 mt-3"><AiInsightsPanel fixtureId={fixtureId} prediction={prediction} /></div>}
      {view === 'chat' && <div className="mx-3.5 mt-3"><MatchChat key={fixtureId} fixtureId={fixtureId} homeTeam={home.name} awayTeam={away.name} /></div>}
      {view === 'lineups' && <div className="mx-3.5"><MatchLineups key={fixtureId} fixtureId={fixtureId} started={started} /></div>}

      <p className="px-5 pb-2 pt-5 text-[13.5px] leading-snug text-ink-muted">{t('Statistics for information only, with no guaranteed result.')} {t('18+ only')}.</p>
    </div>
  );
}
