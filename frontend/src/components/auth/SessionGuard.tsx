'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/authStore';
import { authTokens } from '@/lib/authTokens';
import { disconnectSocket } from '@/lib/socket';
import { resetUserState } from '@/stores/resetStores';
import { sessionNotice } from '@/lib/sessionNotice';

/**
 * After signing out, the browser's Back button must not show a signed-in page.
 *
 * Browsers can restore a page from their back/forward cache exactly as it was left, without asking
 * the server: the signed-in screen would reappear. When that happens (`pageshow` with `persisted`),
 * ask the server whether the session still exists; if it does not, drop everything and go to the
 * sign-in page. (The protected pages are also served with `Cache-Control: no-store`, see proxy.ts,
 * which already keeps most browsers from caching them this way.)
 */
export function SessionGuard(): null {
  const router = useRouter();

  useEffect(() => {
    const check = async () => {
      if (!useAuthStore.getState().isAuthenticated) return;
      try {
        const response = await fetch('/api/auth/session', { credentials: 'include', cache: 'no-store' });
        if (response.status !== 401) return;
        if (response.headers.get('x-session-end') === 'replaced') sessionNotice.set('replaced');
        disconnectSocket();
        authTokens.clear();
        useAuthStore.setState({ user: null, isAuthenticated: false });
        resetUserState();
        router.replace('/login');
      } catch { /* offline: leave the page as it is, the next request will tell */ }
    };
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) void check(); };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, [router]);

  return null;
}
