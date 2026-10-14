'use client';

import { useEffect } from 'react';

/**
 * Registers /sw.js (offline page, cached static assets, Web Push).
 * Production only: in development a service worker would serve stale bundles
 * between hot reloads.
 */
export function ServiceWorkerRegistrar(): null {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => { /* the app works without it */ });
  }, []);
  return null;
}
