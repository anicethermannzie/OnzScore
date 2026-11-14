'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/authStore';
import { idleSession, IDLE_STORAGE_KEY, IDLE_WARNING_MS } from '@/lib/idleSession';
import { useT } from '@/i18n/LocaleProvider';

/** One clock across routes and tabs, based only on actual user interaction. */
export function IdleSessionGuard() {
  const authenticated = useAuthStore(s => s.isAuthenticated);
  const initialized = useAuthStore(s => s.initialized);
  const pathname = usePathname();
  const router = useRouter();
  const t = useT();
  const [warning, setWarning] = useState(false);

  // On reload after sleep/closing the tab, initialization clears the expired
  // session before the authenticated clock below can mount. Resume at sign-in
  // rather than letting the home screen fall back to the public landing page.
  useEffect(() => {
    if (!initialized || authenticated || idleSession.remaining() > 0) return;
    if (['/login', '/forgot-password', '/reset-password', '/register'].includes(pathname)) return;
    router.replace('/login?expired=1');
  }, [initialized, authenticated, pathname, router]);

  useEffect(() => {
    if (!authenticated) return;
    let finished = false;
    let lastWrite = 0;
    idleSession.ensureStarted();
    const expire = () => {
      if (finished) return;
      finished = true;
      void useAuthStore.getState().expireSession();
      setWarning(false);
      router.replace('/login?expired=1');
    };
    const check = () => {
      const remaining = idleSession.remaining();
      if (remaining <= 0) expire();
      else setWarning(remaining <= IDLE_WARNING_MS);
    };
    const interact = (event: Event) => {
      if (!event.isTrusted || document.visibilityState !== 'visible') return;
      if (event.target instanceof Element && event.target.closest('[data-idle-warning]')) return;
      if (idleSession.remaining() <= 0) { expire(); return; }
      if (Date.now() - lastWrite < 1000) return;
      lastWrite = Date.now();
      idleSession.touch();
      setWarning(false);
    };
    const sync = (event: StorageEvent) => { if (event.key === IDLE_STORAGE_KEY || event.key === null) check(); };
    const events = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart', 'wheel'];
    events.forEach(name => window.addEventListener(name, interact, { passive: true, capture: true }));
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(check, 1000);
    check();
    return () => {
      clearInterval(timer);
      events.forEach(name => window.removeEventListener(name, interact, true));
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [authenticated, router]);

  if (!authenticated || !warning) return null;
  return (
    <section data-idle-warning role="alert" aria-label={t('Session expiring soon')} className="fixed inset-x-3 bottom-24 z-[80] mx-auto max-w-md rounded-2xl border border-white/20 bg-[#202020] p-5 text-white shadow-xl">
      <h2 className="text-base font-semibold">{t('Still here?')}</h2>
      <p className="mt-2 text-sm text-[#c8c8c8]">{t('You will be signed out in one minute due to inactivity.')}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="min-h-11 rounded-xl bg-[#0a4f3a] px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" onClick={() => {
          if (idleSession.touch()) setWarning(false);
          else window.dispatchEvent(new Event('pageshow'));
        }}>{t('Stay signed in')}</button>
        <button type="button" className="min-h-11 rounded-xl border border-white/20 px-4 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" onClick={() => { idleSession.expire(); window.dispatchEvent(new Event('pageshow')); }}>{t('Sign out')}</button>
      </div>
    </section>
  );
}
