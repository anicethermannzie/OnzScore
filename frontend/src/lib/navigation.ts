'use client';

import { useCallback, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';

// True once the user has moved between pages inside the app in this tab.
// Module state survives client-side navigations and resets on a full reload,
// which is exactly when there is no in-app page to go back to.
let navigatedInApp = false;

export function hasInAppHistory(): boolean {
  return navigatedInApp;
}

/** Test hook. */
export function resetInAppHistory(value = false): void {
  navigatedInApp = value;
}

/** Mounted once in the root layout: records that an in-app navigation happened. */
export function NavigationTracker(): null {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    navigatedInApp = true;
  }, [pathname]);
  return null;
}

/**
 * The in-app "back" arrow. It must behave like the browser's Back button —
 * return to the page the user actually came from (another day's matches, a
 * league, Picks, Home...) — rather than link forward to a fixed page, which
 * added a new history entry and lost where the user was. Only when the page
 * was opened directly (shared link, new tab, reload) does it fall back.
 */
export function useGoBack(fallback: string): () => void {
  const router = useRouter();
  return useCallback(() => {
    if (hasInAppHistory()) router.back();
    else router.push(fallback);
  }, [router, fallback]);
}
