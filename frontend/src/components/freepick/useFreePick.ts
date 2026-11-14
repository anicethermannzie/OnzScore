'use client';

import { useEffect, useState } from 'react';
import { predictionApi } from '@/lib/api';
import type { FreePickResponse } from '@/types';

// One request per page load is plenty: the pick is fixed for the whole day.
let cached: Promise<FreePickResponse | null> | null = null;

function load(): Promise<FreePickResponse | null> {
  if (!cached) {
    cached = predictionApi.freePick()
      .then(({ data }) => (data && typeof data === 'object' && 'pick' in data ? (data as FreePickResponse) : null))
      .catch(() => { cached = null; return null; });
  }
  return cached;
}

export function useFreePick(enabled = true): FreePickResponse | null {
  const [value, setValue] = useState<FreePickResponse | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void load().then((v) => { if (alive) setValue(v); });
    return () => { alive = false; };
  }, [enabled]);
  return enabled ? value : null;
}
