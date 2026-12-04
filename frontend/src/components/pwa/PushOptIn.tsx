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
export function PushOptIn({ className }: { className?: string }) {
  const { t, locale } = useLocale();
  const [state, setState] = useState<State>('hidden');

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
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
  }, [locale]);

  const enable = useCallback(async () => {
    setState('working');
    try {
      const reg = await registration();
      if (!reg) { setState('hidden'); return; }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setState(permission === 'denied' ? 'denied' : 'idle'); return; }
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

  if (state === 'hidden') return null;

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
