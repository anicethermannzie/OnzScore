'use client';

import { useCallback, useEffect, useState } from 'react';
import { matchApi, predictionApi } from '@/lib/api';
import { logger } from '@/lib/logger';
import { useFreePick } from '@/components/freepick/useFreePick';
import { fixturesFromResponse, predictionsFromResponse } from './homeModel';
import type { ApiFixture, FreePickResponse, Prediction } from '@/types';

export interface HomeFeed {
  status: 'loading' | 'error' | 'ready';
  fixtures: ApiFixture[];
  predictions: Map<number, Prediction>;
  /** Today's free pick; null on any other day. */
  freePick: FreePickResponse | null;
  retry: () => void;
}

interface Loaded { key: string; fixtures: ApiFixture[]; predictions: Map<number, Prediction>; failed: boolean }

/**
 * The same calls the old home page and /matches make: matchApi.byDate for the day, and today's
 * predictions (the model only publishes for the current day, so other days have none).
 * Fixtures failing is an error state; predictions failing alone is not: the list still renders.
 */
export function useHomeFeed(date: string, isToday: boolean): HomeFeed {
  const [reloadToken, setReloadToken] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const freePick = useFreePick();
  const key = `${date}:${reloadToken}`;

  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([
      matchApi.byDate(date),
      isToday ? predictionApi.today() : Promise.resolve(null),
    ]).then(([matchRes, predRes]) => {
      if (cancelled) return;
      let fixtures: ApiFixture[] = [];
      let failed = false;
      if (matchRes.status === 'fulfilled') {
        fixtures = fixturesFromResponse(matchRes.value.data);
      } else {
        // No fabricated fallback: the user is told the feed is down instead of seeing a made-up day.
        logger.error('Failed to load fixtures', matchRes.reason, { date });
        failed = true;
      }
      let predictions: Prediction[] = [];
      if (predRes.status === 'fulfilled' && predRes.value !== null) {
        predictions = predictionsFromResponse(predRes.value.data);
      } else if (predRes.status === 'rejected') {
        logger.error("Failed to load today's predictions", predRes.reason);
      }
      setLoaded({ key, fixtures, predictions: new Map(predictions.map((p) => [p.fixture_id, p])), failed });
    });
    return () => { cancelled = true; };
  }, [date, isToday, key]);

  const retry = useCallback(() => setReloadToken((n) => n + 1), []);
  const current = loaded?.key === key ? loaded : null;
  return {
    status: !current ? 'loading' : current.failed ? 'error' : 'ready',
    fixtures: current?.fixtures ?? [],
    predictions: current?.predictions ?? new Map(),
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
