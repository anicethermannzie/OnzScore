'use client';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/LocaleProvider';

interface Turnstile {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
}
declare global { interface Window { turnstile?: Turnstile } }

export function SignupChallenge({ siteKey, onToken, resetKey }: { siteKey: string; onToken: (token: string) => void; resetKey: number }) {
  const t = useT();
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const api = window.turnstile;
    if (!ready || !api || !container.current) return;
    const id = api.render(container.current, {
      sitekey: siteKey, action: 'register', theme: 'auto',
      callback: (token: string) => { setFailed(false); onToken(token); }, 'expired-callback': () => onToken(''),
      'error-callback': () => { onToken(''); setFailed(true); },
    });
    return () => { api.remove(id); };
  }, [ready, siteKey, onToken, resetKey]);
  return <>
    <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={() => setReady(true)} onError={() => setFailed(true)} />
    <div ref={container} aria-label={t('Security check')} />
    {failed && <p role="alert">{t('Security check unavailable. Please reload and try again.')}</p>}
  </>;
}
