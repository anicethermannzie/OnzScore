'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useGoBack } from '@/lib/navigation';
import { ArrowLeft, BarChart3, Check, Clock3, Copy, BadgeCheck, ExternalLink, Lock, MessageCircle, Share2, Sparkles, Trophy } from 'lucide-react';
import { cn, formatMatchDate, formatTime, isMatchFinished, isMatchLive } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { PredictionChart } from '@/components/predictions/PredictionChart';
import { PredictionBadge } from '@/components/predictions/PredictionBadge';
import { ConfidenceMeter } from '@/components/predictions/ConfidenceMeter';
import { AlgorithmBreakdown } from '@/components/predictions/AlgorithmBreakdown';
import { H2HDisplay } from '@/components/predictions/H2HDisplay';
import { OddsComparison } from '@/components/predictions/OddsComparison';
import { MarketAccordion } from '@/components/match/MarketAccordion';
import { LiveOddsBar } from '@/components/match/LiveOddsBar';
import { MomentumChart } from '@/components/match/MomentumChart';
import { MatchTimeline } from '@/components/match/MatchTimeline';
import { AiInsightsPanel } from '@/components/match/AiInsightsPanel';
import { EmptyState, ErrorState } from '@/components/common/StateMessage';
import { LiveBadge } from '@/components/matches/LiveBadge';
import type { ApiFixture, H2HMatch, MatchOdds, Prediction } from '@/types';
import { modelPicks, mostLikely, type Market } from '@/lib/markets';
import { useLocale } from '@/i18n/LocaleProvider';
import { useMarketLabel } from '@/i18n/marketLabels';
import { FreePickBanner } from '@/components/freepick/FreePickCard';
import { MyPickPanel } from '@/components/mypicks/MyPickPanel';
import { MatchChat } from '@/components/chat/MatchChat';
import { WinsInWords } from '@/components/common/PlainOdds';
import { WhyThisPick } from '@/components/predictions/WhyThisPick';
import { tk } from '@/i18n/translate';
import { LockedMarkets } from '@/components/predictions/LockedMarkets';
import { MatchLineups } from '@/components/match/MatchLineups';
import { CalmGate } from '@/components/wellbeing/CalmGate';
import { VipText } from '@/components/common/VipText';
import { ShareImageButton } from '@/components/predictions/ShareImageButton';
import { isTodayUtc } from '@/lib/shareCard';

type Tab = 'overview' | 'live' | 'insights' | 'chat' | 'lineups';

interface Props {
  fixture: ApiFixture;
  prediction: Prediction | null;
  /** True while the prediction is still loading: show a placeholder, not "unavailable". */
  predictionPending?: boolean;
  markets: Market[];
  /** True when the server withheld the VIP-only markets for this viewer. */
  marketsLocked?: boolean;
  /** True when the server applied the VIP plan to this viewer's response: the upsell card is hidden. */
  viewerIsVip?: boolean;
  h2h: H2HMatch[];
  odds: MatchOdds | null;
  /** Bookmaker whose prices sit under the model prices; null when none quoted. */
  bookmaker?: string | null;
  fixtureId: number;
  copied: boolean;
  decimalMode: boolean;
  tab: Tab;
  onShare: () => void;
  onDecimalMode: (value: boolean) => void;
  onTab: (value: Tab) => void;
  isSelected: (market: string, selection: string) => boolean;
  onSelect: (market: string, selection: string, odds: number) => void;
}

const marketGroups = [
  { id: 'SGP', label: tk('Core signals'), hint: tk('Result, chance and scoring outlook') },
  { id: 'Totals', label: tk('Goals and corners'), hint: tk('Volume and team totals') },
  { id: 'Halftime', label: tk('Time splits'), hint: tk('First-half and full-time combinations') },
  { id: 'Spreads', label: tk('Handicap'), hint: tk('Margin-based model outputs') },
  { id: 'Correct Score', label: tk('Correct score'), hint: tk('Scoreline probability grid') },
  { id: 'All', label: tk('Additional signals'), hint: tk('Clean sheet, comeback and lead data') },
] as const;

export function PredictionWorkspace({ fixture, prediction, predictionPending = false, markets, marketsLocked = false, viewerIsVip = false, h2h, odds, bookmaker = null, fixtureId, copied, decimalMode, tab, onShare, onDecimalMode, onTab, isSelected, onSelect }: Props) {
  const goBack = useGoBack('/matches');
  const { t, dateLocale, intlLocale } = useLocale();
  const ml = useMarketLabel();
  const live = isMatchLive(fixture.fixture.status.short);
  const finished = isMatchFinished(fixture.fixture.status.short);
  const hasScore = fixture.goals.home !== null && fixture.goals.away !== null;
  const grouped = marketGroups.map((group) => ({ ...group, markets: markets.filter((market) => market.category === group.id || (group.id === 'All' && market.category === 'All')) })).filter((group) => group.markets.length > 0);
  const pct = prediction ? Math.round(Math.max(prediction.home_win, prediction.draw, prediction.away_win) * 100) : null;
  const callLabel = prediction?.prediction === 'HOME_WIN' ? t('{team} win', { team: fixture.teams.home.name }) : prediction?.prediction === 'AWAY_WIN' ? t('{team} win', { team: fixture.teams.away.name }) : prediction ? t('Draw') : null;
  // Pre-written WhatsApp message: the main way a pick travels in Côte d'Ivoire.
  const shareText = [
    `⚽ ${fixture.teams.home.name} – ${fixture.teams.away.name} (${fixture.league.name}, ${formatTime(fixture.fixture.date)})`,
    callLabel ? `${t('OnzScore pick')}: ${callLabel}${pct !== null ? ` (${pct} %)` : ''}` : null,
    t('Full analysis on OnzScore:'),
  ].filter(Boolean).join('\n');
  const modelLabel = prediction?.prediction === 'HOME_WIN' ? fixture.teams.home.name : prediction?.prediction === 'AWAY_WIN' ? fixture.teams.away.name : prediction ? t('Draw') : t('Awaiting model read');

  return (
    <div className="min-h-screen bg-[#07100e] text-[#edf5f0]">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07100e]/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-4 py-3 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={goBack} aria-label={t('Back')} className="rounded-md p-2 text-white/55 transition hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00d084]"><ArrowLeft className="h-4 w-4" /></button>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold uppercase tracking-[0.18em] text-[#00d084]">{fixture.league.country} / {fixture.league.name}</p>
              <p className="mt-0.5 truncate text-xs text-white/45">{formatMatchDate(fixture.fixture.date, t, dateLocale)} · {formatTime(fixture.fixture.date)}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
          {prediction && !finished && isTodayUtc(fixture.fixture.date) && <ShareImageButton fixtureId={fixtureId} text={shareText} />}
          <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer" onClick={(e) => { e.currentTarget.href = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${window.location.href}`)}`; }} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#25D366] px-3 text-xs font-semibold text-[#04110c] hover:opacity-90"><MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> WhatsApp</a>
          <Button variant="outline" size="sm" onClick={onShare} className="h-9 shrink-0 gap-2 border-white/15 bg-transparent text-xs text-white/75 hover:bg-white/10 hover:text-white">{copied ? <Check className="h-3.5 w-3.5 text-[#00d084]" /> : <Share2 className="h-3.5 w-3.5" />} {copied ? t('Link copied') : t('Share')}</Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-4 pb-24 pt-6 lg:px-8 lg:pt-8">
        <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b1714] shadow-2xl shadow-black/20">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3 text-xs text-white/50 lg:px-7">
            <span className="inline-flex items-center gap-2"><Trophy className="h-3.5 w-3.5 text-[#00d084]" /> {t('Match intelligence')}</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em]">{t('Fixture {id}', { id: fixtureId })}</span>
          </div>
          <div className="grid items-center gap-6 px-5 py-7 sm:grid-cols-[1fr_auto_1fr] lg:px-12 lg:py-9">
            <Team name={fixture.teams.home.name} logo={fixture.teams.home.logo} align="left" />
            <div className="text-center">
              {live ? <><LiveBadge elapsed={fixture.fixture.status.elapsed} />{hasScore && <p className="mt-2 font-mono text-3xl font-bold tracking-tight">{fixture.goals.home} <span className="text-white/30">:</span> {fixture.goals.away}</p>}</> : finished ? <><span className="rounded bg-white/10 px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-white/60">{t('Full time')}</span><p className="mt-2 font-mono text-2xl font-bold">{fixture.goals.home} <span className="text-white/30">:</span> {fixture.goals.away}</p></> : <><Clock3 className="mx-auto h-4 w-4 text-[#00d084]" /><p className="mt-1 font-mono text-lg font-semibold">{formatTime(fixture.fixture.date)}</p><p className="text-[11px] text-white/45">{formatMatchDate(fixture.fixture.date, t, dateLocale)}</p></>}
            </div>
            <Team name={fixture.teams.away.name} logo={fixture.teams.away.logo} align="right" />
          </div>
        </section>

        <FreePickBanner fixtureId={fixtureId} />

        <nav aria-label={t('Match analysis sections')} className="mt-5 flex gap-1 overflow-x-auto border-b border-white/10 pb-px">
          {([['overview', tk('Model read')], ['live', tk('Live context')], ['insights', tk('Deep analysis')], ['chat', tk('Ask AI')], ['lineups', tk('Lineups')]] as const).map(([key, label]) => <button key={key} onClick={() => onTab(key)} className={cn('whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition', tab === key ? 'border-[#00d084] text-white' : 'border-transparent text-white/45 hover:text-white')} aria-current={tab === key ? 'page' : undefined}>{t(label)}</button>)}
        </nav>

        {tab === 'overview' && <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.8fr)]">
          <div className="space-y-6">
            <section className="rounded-2xl border border-[#00d084]/30 bg-[#0c1d18] p-5 lg:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#00d084]">{t('Model read')}</p><h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{modelLabel}</h1><p className="mt-1 text-sm text-white/50">{t('Primary outcome from the OnzScore model')}</p>{prediction?.locked && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#00d084]/30 px-2.5 py-1 text-[11px] text-[#00d084]"><Lock className="h-3 w-3" aria-hidden="true" /> {t('Locked at kick-off: this is the prediction published before the match.')}</p>}{prediction?.after_kickoff && <p className="mt-2 text-[11px] text-amber-300/90">{t('Computed after kick-off, so it is not part of the track record.')}</p>}</div>{prediction && <PredictionBadge prediction={prediction.prediction} homeTeam={prediction.home_team} awayTeam={prediction.away_team} className="border border-[#00d084]/30 bg-[#00d084]/10 px-3 py-1.5 text-xs" />}</div>
              {prediction ? <><div className="mt-7 rounded-xl border border-white/10 bg-[#07100e]/70 p-4"><div className="mb-3 flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-[0.16em] text-white/50">{t('Model probabilities')}</span><span className="font-mono text-[10px] text-white/35">{prediction.generated_at ? new Date(prediction.generated_at).toLocaleDateString(intlLocale) : t('Latest model run')}</span></div><PredictionChart prediction={prediction} odds={odds} /></div><div className="mt-5 grid gap-4 sm:grid-cols-[1fr_1fr]"><div className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><ConfidenceMeter confidence={prediction.confidence} /></div><div className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><p className="text-[11px] uppercase tracking-[0.16em] text-white/45">{t('Signal')}</p><p className="mt-2 text-lg font-semibold text-[#00d084]">{t(`${prediction.confidence} confidence`)}</p><p className="mt-1 text-xs leading-relaxed text-white/50">{t('Probability is model output, not a guarantee or bookmaker quote.')}</p>{pct !== null && <WinsInWords p={pct / 100} className="mt-2 text-white/60" />}</div></div></> : predictionPending ? <div className="mt-7 space-y-4 animate-pulse" aria-busy="true"><div className="h-40 rounded-xl bg-white/5" /><div className="h-24 rounded-xl bg-white/5" /></div> : <EmptyState icon={BarChart3} title={t('Prediction unavailable')} description={t('The model does not have enough verified data to price this fixture yet.')} />}
            </section>

            {prediction && <WhyThisPick prediction={prediction} h2h={h2h} home={fixture.teams.home.name} away={fixture.teams.away.name} />}

            <MyPickPanel fixtureId={fixtureId} homeTeam={fixture.teams.home.name} awayTeam={fixture.teams.away.name} modelPick={prediction?.prediction ?? null} started={!['NS', 'TBD'].includes(fixture.fixture.status.short)} />

            {prediction && <section className="rounded-2xl border border-white/10 bg-[#0b1714] p-5 lg:p-7"><div className="mb-5"><p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#00d084]">{t('Why OnzScore thinks this')}</p><h2 className="mt-2 text-xl font-semibold">{t('Supporting evidence')}</h2></div><AlgorithmBreakdown prediction={prediction} /></section>}

            <CalmGate compact><section className="rounded-2xl border border-white/10 bg-[#0b1714] p-5 lg:p-7"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#00d084]">{t('Model intelligence')}</p><h2 className="mt-2 text-xl font-semibold">{t('Model fair-value prices')}</h2><p className="mt-1 text-sm text-white/45">{t("Estimated from the prediction model's own probabilities, not live bookmaker odds. Only markets with enough data are shown.")}</p>{bookmaker && <p className="mt-1 text-xs text-white/45">{t('"Market": the {bookmaker} price for the same option, next to the model price for comparison. A gap between the two is not a sign of value.', { bookmaker })}</p>}</div><div className="flex rounded-lg border border-white/10 p-1 text-xs"><button onClick={() => onDecimalMode(false)} className={cn('rounded-md px-3 py-1.5', !decimalMode ? 'bg-[#00d084] text-[#03100b]' : 'text-white/50')}>{t('American')}</button><button onClick={() => onDecimalMode(true)} className={cn('rounded-md px-3 py-1.5', decimalMode ? 'bg-[#00d084] text-[#03100b]' : 'text-white/50')}>{t('Decimal')}</button></div></div>{grouped.length > 0 && <div className="mt-6 space-y-3">{grouped.map((group) => <div key={group.id}><div className="mb-2 flex items-center justify-between"><div><h3 className="text-sm font-semibold">{t(group.label)}</h3><p className="text-xs text-white/40">{t(group.hint)}</p></div><span className="font-mono text-[10px] text-white/30">{t(group.markets.length === 1 ? '{n} market' : '{n} markets', { n: group.markets.length })}</span></div>{group.markets.map((market) => { const picks = modelPicks(market); const top = mostLikely(market); return <MarketAccordion key={market.id} title={ml(market.name)} sgpBadge={market.sgpBadge} summary={t('Model: {pick} · {pct}%', { pick: ml(top.name), pct: Math.round(top.probability * 100) })}><p className="mb-3 text-xs text-white/45">{t('The % is the model’s probability for each option. “Model pick” marks its favourite.')}</p><div className="grid gap-2 sm:grid-cols-2">{market.options.map((option) => { const rec = picks.has(option.name); return <button key={option.name} onClick={() => onSelect(market.name, option.name, option.decimalOdds)} className={cn('flex items-center justify-between gap-2 rounded-lg border px-3 py-3 text-left transition active:scale-[.99]', isSelected(market.name, option.name) ? 'border-[#00d084] bg-[#00d084]/10' : rec ? 'border-[#00d084]/40 bg-[#00d084]/[0.04] hover:border-[#00d084]/70' : 'border-white/10 bg-white/[0.03] hover:border-[#00d084]/50')}><span className="min-w-0"><span className="block truncate text-sm">{ml(option.name)}</span>{rec && <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[#00d084]"><BadgeCheck className="h-3 w-3" aria-hidden="true" />{t('Model pick')}</span>}</span><span className="flex shrink-0 items-center gap-2"><span className="font-mono text-xs text-white/50">{Math.round(option.probability * 100)}%</span><span className="font-mono text-sm text-[#00d084]">{decimalMode ? option.decimalOdds.toFixed(2) : option.odds}</span></span></button>; })}</div></MarketAccordion>; })}</div>)}</div>} {grouped.length === 0 && <div className="mt-6"><EmptyState icon={BarChart3} title={t('No markets available')} description={t('Markets appear when the model has enough verified data for both teams.')} /></div>}{marketsLocked && <LockedMarkets shownMarketIds={markets.map((market) => market.id)} />}</section></CalmGate>
          </div>
          <aside className="space-y-6 xl:sticky xl:top-24 xl:self-start">
            {h2h.length > 0 && <section className="rounded-2xl border border-white/10 bg-[#0b1714] p-5"><p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#00d084]">{t('Evidence')}</p><h2 className="mt-2 text-lg font-semibold">{t('Head to head')}</h2><div className="mt-4"><H2HDisplay homeTeam={fixture.teams.home.name} awayTeam={fixture.teams.away.name} h2h={h2h} /></div></section>}
            {odds && prediction && <section className="rounded-2xl border border-white/10 bg-[#0b1714] p-5"><p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#00d084]">{t('Context')}</p><h2 className="mt-2 text-lg font-semibold">{t('Bookmaker comparison')}</h2><p className="mt-1 text-xs text-white/40">{t('External market prices are shown separately from model probabilities.')}</p><div className="mt-4"><OddsComparison odds={odds} prediction={prediction} /></div></section>}
            {!viewerIsVip && <section className="rounded-2xl border border-vip/30 bg-vip/[0.04] p-5"><div className="flex items-center gap-2"><Lock className="h-4 w-4 text-gold-text" /><h2 className="text-lg font-semibold"><VipText>{t('VIP analysis')}</VipText></h2></div><p className="mt-2 text-sm leading-relaxed text-white/50">{t('Unlock the full factor breakdown, deeper reasoning and all model-returned markets when available.')}</p><Link href="/vip" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-vip px-4 py-2.5 text-sm font-semibold text-vip-foreground transition hover:brightness-110">{t('View access options')} <ExternalLink className="h-3.5 w-3.5" /></Link></section>}
          </aside>
        </div>}

        {tab === 'live' && <div className="mt-6 space-y-5"><LiveOddsBar fixtureId={fixtureId} isLive={live} homeTeam={fixture.teams.home.name} awayTeam={fixture.teams.away.name} onViewAllOdds={() => onTab('overview')} /><MomentumChart fixtureId={fixtureId} isLive={live} currentMinute={fixture.fixture.status.elapsed} homeTeam={fixture.teams.home.name} awayTeam={fixture.teams.away.name} /><MatchTimeline fixtureId={fixtureId} isLive={live} /></div>}
        {tab === 'insights' && <div className="mt-6"><AiInsightsPanel fixtureId={fixtureId} prediction={prediction} /></div>}
        {tab === 'chat' && <div className="mt-6"><MatchChat key={fixtureId} fixtureId={fixtureId} homeTeam={fixture.teams.home.name} awayTeam={fixture.teams.away.name} /></div>}
        {tab === 'lineups' && <MatchLineups key={fixtureId} fixtureId={fixtureId} started={!['NS', 'TBD'].includes(fixture.fixture.status.short)} />}
      </main>
    </div>
  );
}

function Team({ name, logo, align }: { name: string; logo?: string; align: 'left' | 'right' }) {
  return <div className={cn('flex min-w-0 items-center gap-3', align === 'right' && 'justify-end text-right')}>
    {align === 'left' && logo && <Image src={logo} alt="" width={48} height={48} className="h-12 w-12 shrink-0 object-contain" />}
    <span className="truncate text-lg font-semibold sm:text-xl">{name}</span>
    {align === 'right' && logo && <Image src={logo} alt="" width={48} height={48} className="h-12 w-12 shrink-0 object-contain" />}
  </div>;
}





