'use client';

import { useEffect } from 'react';
// Imported for its side effect: it starts listening for the browser's
// install prompt as early as possible (see lib/installPrompt.ts).
import '@/lib/installPrompt';

/**
 * Registers /sw.js (offline page, cached static assets, Web Push).
 * Production only: in development a service worker would serve stale bundles
 * between hot reloads.
 */
export function ServiceWorkerRegistrar(): null {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then(() => window.dispatchEvent(new Event('onzscore-worker-ready')))
      .catch(() => { /* the app works without it */ });
  }, []);
  return null;
}
