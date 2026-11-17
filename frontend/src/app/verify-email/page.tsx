'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { AuthForm, AuthInput, Field, ErrorAlert } from '@/components/auth/AuthForm';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/i18n/LocaleProvider';
import { authApi } from '@/lib/api';

const subscribe = () => () => {};
const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get('token') || '';

export default function VerifyEmailPage() {
  const { t, locale } = useLocale();
  const token = useSyncExternalStore(subscribe, readToken, () => '');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<'sent' | 'trial' | 'verified' | null>(null);
  const verify = async () => {
    setBusy(true); setError('');
    try {
      const { data } = await authApi.verifyEmail(token);
      window.history.replaceState(null, '', '/verify-email');
      setResult(data.trialGranted ? 'trial' : 'verified');
    } catch { setError(t('This verification link is invalid, expired or temporarily unavailable. Request a new link or try again.')); }
    finally { setBusy(false); }
  };
  const resend = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await authApi.resendVerification(email, locale); setResult('sent'); }
    catch { setError(t('Could not send the verification email. Please try again later.')); }
    finally { setBusy(false); }
  };
  const verified = result === 'trial' || result === 'verified';
  return <AuthForm title={t('Verify your email')} subtitle={t('Check your inbox and spam folder. Your trial starts after verification if you are eligible.')}>
    {error && <ErrorAlert message={error} />}
    <div role="status" aria-live="polite" className="space-y-4">
      {result === 'sent' && <p>{t('If verification is needed, an email will be sent.')}</p>}
      {result === 'trial' && <p>{t('Email verified. Your 3-day VIP trial has started.')}</p>}
      {result === 'verified' && <p>{t('Email verified. A new trial is not available for this registration. You can still use your free account or subscribe.')}</p>}
    </div>
    {token && !verified && <Button className="my-4 w-full" disabled={busy} onClick={verify}>{t('Confirm my email')}</Button>}
    {!verified && <form className="mt-4 space-y-4" onSubmit={resend}>
      <Field label={t('Email address')} htmlFor="verify-email-address"><AuthInput id="verify-email-address" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></Field>
      <Button className="w-full" type="submit" disabled={busy}>{t('Resend verification email')}</Button>
    </form>}
    <p className="mt-5 text-center"><Link href="/login" className="font-semibold text-pitch hover:underline">{t('Sign In')}</Link></p>
  </AuthForm>;
}
