'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, Loader2 } from 'lucide-react';
import { notificationApi } from '@/lib/api';
import { useLocale } from '@/i18n/LocaleProvider';
import { cn } from '@/lib/utils';

type State = 'hidden' | 'idle' | 'working' | 'subscribed' | 'denied' | 'unavailable';

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return null;
  // getRegistration, not .ready: without a registered worker (development)
  // .ready never resolves and the button would spin forever.
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

/**
 * Opt-in to the daily "free pick of the day" notification. Renders nothing
 * where Web Push is not supported (or the service worker is not registered).
 */
export function PushOptIn({ className, welcome = false, compact = false }: { className?: string; welcome?: boolean; compact?: boolean }) {
  const { t, locale } = useLocale();
  const [state, setState] = useState<State>('hidden');
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      if (welcome) {
        try {
          const until = Number(localStorage.getItem('onzscore-push-invite:v1'));
          if (until > Date.now()) { setDismissed(true); return; }
        } catch { /* Storage can be unavailable in private browsing. */ }
      }
      const reg = await registration();
      if (!alive) return;
      if (!reg) { setState('hidden'); return; }
      if (Notification.permission === 'denied') { setState('denied'); return; }
      const existing = await reg.pushManager.getSubscription();
      if (!alive) return;
      setState(existing ? 'subscribed' : 'idle');
      // Keep the language of the daily message in step with the UI.
      if (existing) void notificationApi.subscribe(existing.toJSON(), locale).catch(() => {});
    };
    const check = () => { void refresh().catch(() => { if (alive) setState('unavailable'); }); };
    check();
    window.addEventListener('onzscore-worker-ready', check);
    return () => { alive = false; window.removeEventListener('onzscore-worker-ready', check); };
  }, [locale, welcome]);

  const enable = useCallback(async () => {
    setState('working');
    try {
      // Keep the permission request directly in the user's click gesture.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setState(permission === 'denied' ? 'denied' : 'idle'); return; }
      const reg = await registration();
      if (!reg) { setState('hidden'); return; }
      const { data } = await notificationApi.publicKey();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(data.publicKey) });
      await notificationApi.subscribe(sub.toJSON(), locale);
      setState('subscribed');
    } catch {
      setState('unavailable');
    }
  }, [locale]);

  const disable = useCallback(async () => {
    setState('working');
    try {
      const reg = await registration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await notificationApi.unsubscribe(sub.endpoint).catch(() => {});
        await sub.unsubscribe();
      }
      setState('idle');
    } catch {
      setState('subscribed');
    }
  }, []);

  if (state === 'hidden' || (welcome && (dismissed || state === 'subscribed' || state === 'denied'))) return null;

  if (welcome) {
    return (
      <section aria-label={t('OnzScore alerts')} className={cn(compact ? 'text-ink' : 'rounded-2xl border border-white/15 bg-[#171717] p-5 text-white sm:p-6', className)}>
        {!compact && <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-400/10 text-emerald-300"><Bell className="h-5 w-5" aria-hidden="true" /></span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">{t('OnzScore alerts')}</p>
            <h2 className="mt-1 text-lg font-semibold sm:text-xl">{t('Stay close to the next OnzScore picks')}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/70">{t('Receive the free daily analysis and confirmed combo successes, even when the app is closed. Free, no VIP needed.')}</p>
          </div>
        </div>
        }
        <div className={cn('flex flex-wrap items-center gap-2', !compact && 'mt-4 sm:ml-[60px]')}>
          <button type="button" onClick={() => void enable()} disabled={state === 'working'} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-400 px-5 text-sm font-semibold text-black hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300 disabled:opacity-60">
            {state === 'working' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {t('Enable alerts')}
          </button>
          <button type="button" disabled={state === 'working'} onClick={() => {
            try { localStorage.setItem('onzscore-push-invite:v1', String(Date.now() + 7 * 86400000)); } catch { /* Still dismiss for this visit. */ }
            setDismissed(true);
          }} className="min-h-11 rounded-xl px-4 text-sm text-white/70 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60">{t('Maybe later')}</button>
        </div>
        {compact && <p className="mt-1 text-xs text-ink-muted">{locale === 'fr' ? 'Analyses et résultats confirmés sur votre téléphone. Gratuit, sans VIP.' : 'Analysis and confirmed results on your phone. Free, no VIP needed.'}</p>}
        {state === 'unavailable' && <p role="status" className="mt-3 text-sm text-white/70">{t('Notifications are not available right now. Try again later.')}</p>}
      </section>
    );
  }

  const base = 'inline-flex items-center gap-2 rounded border px-3 py-2 text-xs font-medium transition-colors';
  if (state === 'subscribed') {
    return (
      <div className={cn('flex flex-wrap items-center gap-3 text-xs text-muted-foreground', className)}>
        <span className="inline-flex items-center gap-1.5 text-primary"><Bell className="h-3.5 w-3.5" aria-hidden="true" /> {t('Analysis and confirmed combo success alerts are enabled. No VIP required.')}</span>
        <button type="button" onClick={() => void disable()} className="underline hover:text-foreground">{t('Turn off')}</button>
      </div>
    );
  }
  if (state === 'denied') {
    return <p className={cn('flex items-center gap-1.5 text-xs text-muted-foreground', className)}><BellOff className="h-3.5 w-3.5" aria-hidden="true" /> {t('Notifications are blocked in your browser settings.')}</p>;
  }
  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      <button type="button" onClick={() => void enable()} disabled={state === 'working'} className={cn(base, 'border-primary/40 text-primary hover:bg-primary/10 disabled:opacity-60')}>
        {state === 'working' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Bell className="h-3.5 w-3.5" aria-hidden="true" />}
        {t('Receive analysis and combo result alerts')}
      </button>
      {state === 'unavailable' && <span className="text-xs text-muted-foreground">{t('Notifications are not available right now. Try again later.')}</span>}
    </div>
  );
}
