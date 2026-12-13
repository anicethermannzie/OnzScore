'use client';

import { useCallback, useEffect, useState } from 'react';
import { matchApi, predictionApi } from '@/lib/api';
import { logger } from '@/lib/logger';
import { useFreePick } from '@/components/freepick/useFreePick';
import { fixturesFromResponse, predictionsFromResponse } from './homeModel';
import type { ApiFixture, FreePickResponse, Prediction } from '@/types';
import { useAuthStore } from '@/stores/authStore';

export interface HomeFeed {
  status: 'loading' | 'error' | 'ready';
  fixtures: ApiFixture[];
  predictions: Map<number, Prediction>;
  /** Today's free pick; null on any other day. */
  freePick: FreePickResponse | null;
  retry: () => void;
  predictionStatus: 'loading' | 'error' | 'ready';
  retryPredictions: () => void;
}

interface Loaded { key: string; fixtures: ApiFixture[]; failed: boolean }

/**
 * The same calls the old home page and /matches make: matchApi.byDate for the day, and today's
 * predictions (the model only publishes for the current day, so other days have none).
 * Fixtures failing is an error state; predictions failing alone is not: the list still renders.
 */
export function useHomeFeed(date: string, isToday: boolean): HomeFeed {
  const viewer = useAuthStore(s => !s.initialized ? 'restoring' : s.isAuthenticated ? `${s.user?.id}:${s.user?.plan}` : 'visitor');
  const [reloadToken, setReloadToken] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [predictionRetry, setPredictionRetry] = useState(0);
  const [predictionResult, setPredictionResult] = useState<{
    key: string; predictions: Map<number, Prediction>; failed: boolean;
  } | null>(null);
  const freePick = useFreePick(isToday);
  const key = `${date}:${reloadToken}`;
  const predictionKey = `${date}:${predictionRetry}:${viewer}`;

  useEffect(() => {
    let cancelled = false;
    void matchApi.byDate(date).then(({ data }) => {
      if (cancelled) return;
      setLoaded({ key, fixtures: fixturesFromResponse(data), failed: false });
    }).catch((error: unknown) => {
      if (cancelled) return;
      logger.error('Failed to load fixtures', error, { date });
      setLoaded({ key, fixtures: [], failed: true });
    });
    return () => { cancelled = true; };
  }, [date, isToday, key]);

  // Render the schedule as soon as it arrives, even if model generation is slow.
  useEffect(() => {
    if (!isToday) return;
    let cancelled = false;
    void useAuthStore.getState().initialize().then(() => predictionApi.today()).then(({ data }) => {
      if (cancelled) return;
      const predictions = new Map(predictionsFromResponse(data).map((p) => [p.fixture_id, p]));
      setPredictionResult({ key: predictionKey, predictions, failed: false });
    }).catch((error: unknown) => {
      if (cancelled) return;
      logger.error("Failed to load today's predictions", error);
      setPredictionResult({ key: predictionKey, predictions: new Map(), failed: true });
    });
    return () => { cancelled = true; };
  }, [isToday, predictionKey]);

  const retry = useCallback(() => setReloadToken((n) => n + 1), []);
  const current = loaded?.key === key ? loaded : null;
  const currentPredictions = isToday && predictionResult?.key === predictionKey ? predictionResult : null;
  return {
    status: !current ? 'loading' : current.failed ? 'error' : 'ready',
    fixtures: current?.fixtures ?? [],
    predictions: currentPredictions?.predictions ?? new Map(),
    predictionStatus: !isToday ? 'ready' : !currentPredictions ? 'loading' : currentPredictions.failed ? 'error' : 'ready',
    retryPredictions: useCallback(() => setPredictionRetry((n) => n + 1), []),
    freePick: isToday ? freePick : null,
    retry,
  };
}

/** Today's predictions by fixture id, for screens that list matches from another source (live, favourites). */
export function useTodayPredictions(): Map<number, Prediction> {
  const [predictions, setPredictions] = useState<Map<number, Prediction>>(() => new Map());
  useEffect(() => {
    let cancelled = false;
    predictionApi.today()
      .then((res) => { if (!cancelled) setPredictions(new Map(predictionsFromResponse(res.data).map((p) => [p.fixture_id, p]))); })
      .catch((err) => logger.error("Failed to load today's predictions", err));
    return () => { cancelled = true; };
  }, []);
  return predictions;
}
