'use client';

import { useGoBack } from '@/lib/navigation';
import { useT } from '@/i18n/LocaleProvider';
import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { useAuthStore } from '@/stores/authStore';
import { Trophy } from 'lucide-react';

import { matchApi, predictionApi }  from '@/lib/api';
import { peekSeedFixture } from '@/lib/apiCache';
import { useLiveScores }            from '@/hooks/useLiveScores';
import { getSocket }                from '@/lib/socket';
import { useBetSlipStore }          from '@/stores/betSlipStore';

import { type MatchDetailTab } from '@/components/match/MatchTabs';

import { Button }              from '@/components/ui/button';

import { buildMarkets, selectionInsight } from '@/lib/markets';
import { toH2HMatches } from '@/lib/matchDetail';
import { logger } from '@/lib/logger';
import { ErrorState } from '@/components/common/StateMessage';
import { PredictionWorkspace } from '@/components/predictions/PredictionWorkspace';
import type { ApiFixture, H2HMatch, Prediction, LiveScorePayload } from '@/types';

// ── Loading skeleton ──────────────────────────────────────────────────────────

function PageSkeleton() {
  const bone = 'mx-3.5 mt-3 rounded-card bg-chalk motion-safe:animate-pulse';
  return (
    <div aria-hidden="true">
      <div className={`${bone} h-[310px]`} />
      <div className={`${bone} h-11`} />
      <div className={`${bone} h-40`} />
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

// One instance per match: moving to another match starts from clean state, so
// the previous match's prediction can never sit under the new match's header.
export default function PredictionPage() {
  const { matchId } = useParams<{ matchId: string }>();
  return <PredictionPageInner key={matchId} />;
}

function PredictionPageInner() {
  const { matchId } = useParams<{ matchId: string }>();
  const goBack      = useGoBack('/');
  const t           = useT();
  const fixtureId   = parseInt(matchId, 10);

  // A match already seen in a list opens with its header at once.
  const [fixture,    setFixture]    = useState<ApiFixture | null>(() => peekSeedFixture(fixtureId));
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [h2h,        setH2h]        = useState<H2HMatch[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [loadedKey, setLoadedKey] = useState<number | null>(() => (peekSeedFixture(fixtureId) ? fixtureId : null));
  const [predLoadedKey, setPredLoadedKey] = useState<number | null>(null);
  const isLoading = loadedKey !== fixtureId;
  const [copied,     setCopied]     = useState(false);
  const [marketsLocked, setMarketsLocked] = useState(false);
  const [viewerIsVip, setViewerIsVip] = useState(false);
  const [predictionFailed, setPredictionFailed] = useState(false);
  // Top-level Details|Commentary|AI Insights|Lineups navigation — distinct
  // from `activeTab` above (the SGP/Totals/Corners/etc. market category tabs
  // nested inside the Details tab's own content).
  const [matchDetailTab, setMatchDetailTab] = useState<MatchDetailTab>('details');

  // Zustand Store
  const selections = useBetSlipStore((state) => state.selections);
  const addSelection = useBetSlipStore((state) => state.addSelection);
  const removeSelection = useBetSlipStore((state) => state.removeSelection);

  // ── Fetch fixture + prediction ────────────────────────────────────────────
  // Every section below is driven by a real response. Where a call fails the
  // section is hidden; nothing is substituted. The page previously fell back to
  // three hardcoded demo fixtures, which meant an outage looked like data.
  // Retry bumps this; the effect reacts to it. The loading transition lives in
  // the click handler because an effect must not set state synchronously.
  const retry = useCallback(() => {
    setLoadedKey(null);
    setPredLoadedKey(null);
    setPredictionFailed(false);
    setLoadFailed(false);
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const settle = <T,>(promise: Promise<T>) => Promise.allSettled([promise]).then(([result]) => result);

    // Everything the page needs is requested at once, and each part is drawn
    // as soon as it arrives instead of waiting for the slowest one.
    const fixtureReq = settle(matchApi.byId(fixtureId));
    // The server shapes this response by caller: a request sent before the session is
    // restored is anonymous and comes back "limited". initialize() is idempotent and
    // resolves once the session (or its absence) is known, so VIP viewers are not
    // shown the locked state after a full page load.
    const predictionReq = settle(
      useAuthStore.getState().initialize().then(() => predictionApi.markets(fixtureId)),
    );

    void fixtureReq.then((fixRes) => {
      if (cancelled) return;
      setLoadFailed(false);

      let loadedFixture: ApiFixture | null = null;

      if (fixRes.status === 'fulfilled') {
        const d = fixRes.value.data as { response?: ApiFixture[] };
        loadedFixture = d?.response?.[0] ?? null;
        setFixture(loadedFixture);
      } else {
        // A match seen in a list stays on screen; otherwise the retry panel shows.
        logger.error('Failed to load fixture', fixRes.reason, { fixtureId });
        setLoadFailed(true);
      }
      setLoadedKey(fixtureId);
      if (!loadedFixture) return;

      // Head-to-head needs the team ids, so it is the one call that waits.
      void settle(matchApi.h2h(loadedFixture.teams.home.id, loadedFixture.teams.away.id)).then((h2hRes) => {
        if (cancelled) return;
        setH2h(h2hRes.status === 'fulfilled'
          ? toH2HMatches((h2hRes.value.data as { response?: ApiFixture[] })?.response)
          : []);
      });
    });

    void predictionReq.then((predRes) => {
      if (cancelled) return;
      if (predRes.status === 'fulfilled') {
        setPredictionFailed(false);
        const d = predRes.value.data as { data?: Prediction } | Prediction;
        setPrediction(('data' in d ? d.data : (d as Prediction)) ?? null);
        // The server says when it withheld VIP markets; never guess it client-side.
        setMarketsLocked(Boolean((predRes.value.data as { limited?: boolean })?.limited));
        setViewerIsVip((predRes.value.data as { plan?: string })?.plan === 'vip');
      } else {
        // A missing prediction is not fatal: the fixture header and score still
        // render, the market grid simply stays empty.
        logger.error('Failed to load prediction', predRes.reason, { fixtureId });
        setPrediction(null);
        setMarketsLocked(false);
        setViewerIsVip(false);
        // Missing coverage is different from a temporary request failure.
        setPredictionFailed((predRes.reason as { response?: { status?: number } })?.response?.status !== 404);
      }
      setPredLoadedKey(fixtureId);
    });

    return () => { cancelled = true; };
  }, [fixtureId, reloadToken]);

  // ── Live score updates ────────────────────────────────────────────────────
  useLiveScores(fixtureId);

  useEffect(() => {
    const socket = getSocket();
    const handler = (payload: LiveScorePayload) => {
      if (payload.matchId !== fixtureId) return;
      setFixture((prev) => prev ? {
        ...prev,
        goals: { home: payload.score.home, away: payload.score.away },
        fixture: {
          ...prev.fixture,
          status: { ...prev.fixture.status, elapsed: payload.minute, short: payload.status },
        },
      } : prev);
    };
    socket.on('live:score', handler);
    return () => { socket.off('live:score', handler); };
  }, [fixtureId]);

  // ── Share ─────────────────────────────────────────────────────────────────
  const handleShare = useCallback(() => {
    navigator.clipboard.writeText(window.location.href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, []);

  // ── Derived Markets ───────────────────────────────────────────────────────
  // Markets are built only from probabilities the algorithm returned. A market
  // the model did not price is absent, never invented.
  const markets = useMemo(() => {
    if (!fixture) return [];
    return buildMarkets(prediction?.markets, fixture.teams.home.name, fixture.teams.away.name);
  }, [fixture, prediction]);


  // ── Selection helper checks ────────────────────────────────────────────────
  const isSelected = useCallback((marketName: string, selectionName: string) => {
    return selections.some(
      (s) => s.matchId === fixtureId && s.market === marketName && s.selection === selectionName
    );
  }, [selections, fixtureId]);

  const handleSelectionClick = useCallback((marketName: string, selectionName: string, odds: number) => {
    if (!fixture) return;
    const matchName = `${fixture.teams.home.name} vs ${fixture.teams.away.name}`;
    const selectionId = `${fixtureId}:${marketName}`;
    const insight = selectionInsight(markets, marketName, selectionName);
    const alreadySelected = selections.find(
      (s) => s.matchId === fixtureId && s.market === marketName
    );

    if (alreadySelected) {
      if (alreadySelected.selection === selectionName) {
        removeSelection(selectionId);
      } else {
        addSelection(fixtureId, matchName, marketName, selectionName, odds, insight);
      }
    } else {
      addSelection(fixtureId, matchName, marketName, selectionName, odds, insight);
    }
  }, [fixture, fixtureId, selections, addSelection, removeSelection, markets]);

  if (isLoading) return <PageSkeleton />;

  // A failed request and a fixture that genuinely does not exist need different
  // messages: one asks the user to retry, the other to go back.
  if (!fixture && loadFailed) {
    return (
      <div className="px-4 md:px-6 py-10 max-w-3xl mx-auto">
        <ErrorState
          title={t("We couldn't load this match")}
          detail={t('The match feed is not responding. Please try again in a moment.')}
          onRetry={retry}
        />
        <div className="flex justify-center">
          <Button variant="outline" onClick={goBack}>{t('Back')}</Button>
        </div>
      </div>
    );
  }

  if (!fixture) {
    return (
      <div className="px-4 md:px-6 py-16 max-w-3xl mx-auto flex flex-col items-center gap-4 text-center">
        <Trophy className="h-12 w-12 text-muted-foreground/30" />
        <p className="text-muted-foreground text-sm">{t('Match not found.')}</p>
        <Button variant="outline" onClick={goBack}>{t('Back')}</Button>
      </div>
    );
  }

  return (
    <PredictionWorkspace
      fixture={fixture}
      prediction={prediction}
      predictionPending={predLoadedKey !== fixtureId}
      predictionFailed={predictionFailed}
      onRetryPrediction={retry}
      markets={markets}
      marketsLocked={marketsLocked}
      viewerIsVip={viewerIsVip}
      h2h={h2h}
      fixtureId={fixtureId}
      copied={copied}
      tab={matchDetailTab === 'details' ? 'overview' : matchDetailTab === 'commentary' ? 'live' : matchDetailTab === 'ai-insights' ? 'insights' : matchDetailTab === 'ai-chat' ? 'chat' : 'lineups'}
      onShare={handleShare}
      onTab={(tab) => setMatchDetailTab(tab === 'overview' ? 'details' : tab === 'live' ? 'commentary' : tab === 'insights' ? 'ai-insights' : tab === 'chat' ? 'ai-chat' : 'lineups')}
      isSelected={isSelected}
      onSelect={handleSelectionClick}
    />
  );

}


