'use client';
import { BrandText } from '@/components/common/BrandText';


import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { APP_VERSION, VERSION_CHECK_MS, isChunkLoadError, shouldReload } from '@/lib/appVersion';
import { useT } from '@/i18n/LocaleProvider';

const RELOAD_KEY = 'onz.lastAutoReload';

function readLastReload(): number | null {
  try {
    const raw = sessionStorage.getItem(RELOAD_KEY);
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

/** Reload the page, at most once a minute, so a real outage cannot loop. */
function reloadOnce(): void {
  const now = Date.now();
  if (!shouldReload(readLastReload(), now)) return;
  try { sessionStorage.setItem(RELOAD_KEY, String(now)); } catch { /* private mode */ }
  window.location.reload();
}

/**
 * Keeps an open tab on the live release.
 *
 * Phones keep the installed app in memory for days, so a tab can run an old
 * build long after a deploy. This asks /version when the user comes back to the
 * app and every 5 minutes. When a newer build is live:
 *   - the next page change reloads the page, so the user lands on the new
 *     version without noticing;
 *   - meanwhile a small banner offers to refresh now.
 * It also reloads once when the tab fails to load a file of its old build,
 * instead of leaving a broken screen.
 */
export function VersionWatcher() {
  const t = useT();
  const pathname = usePathname();
  const [stale, setStale] = useState(false);
  const staleRef = useRef(false);
  const firstPath = useRef(pathname);

  // Ask the server which build is live.
  useEffect(() => {
    if (APP_VERSION === 'dev') return;
    let stopped = false;
    const check = async () => {
      if (stopped || staleRef.current || document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/version', { cache: 'no-store' });
        if (!res.ok) return;
        const { version } = (await res.json()) as { version?: string };
        if (!stopped && version && version !== APP_VERSION) {
          staleRef.current = true;
          setStale(true);
        }
      } catch {
        /* offline or server restarting: try again later */
      }
    };
    const timer = setInterval(check, VERSION_CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  // A newer build is live and the user moved to another page: load it fresh.
  useEffect(() => {
    if (pathname !== firstPath.current && staleRef.current) reloadOnce();
    firstPath.current = pathname;
  }, [pathname]);

  // A file of the old build is gone from the server.
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (isChunkLoadError(event.message) || isChunkLoadError(event.error?.name)) reloadOnce();
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason as { name?: string; message?: string } | string | undefined;
      const text = typeof reason === 'string' ? reason : `${reason?.name ?? ''} ${reason?.message ?? ''}`;
      if (isChunkLoadError(text)) reloadOnce();
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  if (!stale) return null;
  return (
    <div role="status" className="fixed inset-x-4 bottom-24 z-[70] mx-auto flex max-w-sm items-center gap-3 rounded-lg border border-primary/40 bg-card px-4 py-3 text-sm shadow-xl md:bottom-6">
      <RefreshCw className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0 flex-1"><BrandText>{t('A new version of OnzScore is available.')}</BrandText></span>
      <button type="button" onClick={() => window.location.reload()}
        className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
        {t('Refresh')}
      </button>
    </div>
  );
}
