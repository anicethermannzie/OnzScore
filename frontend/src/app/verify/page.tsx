'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import { useAuth } from '@/hooks/useAuth';
import { useHydrated } from '@/hooks/useHydrated';
import { AuthForm, AuthInput, ErrorAlert, Field, SuccessAlert } from '@/components/auth/AuthForm';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n/LocaleProvider';
import { CodeError } from '@/lib/codeError';

const CODE_LENGTH = 6;

/**
 * The e-mailed code: shown after registering (to verify the address) and after a correct password
 * from a device the server does not know. One screen, because the person does the same thing in
 * both cases: read the code in their mailbox and type it here.
 */
export default function VerifyPage() {
  const t = useT();
  const router = useRouter();
  const hydrated = useHydrated();
  const { challenge, isAuthenticated, isLoading, verifyCode, resendCode, abandonVerification } = useAuth();

  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<CodeError | null>(null);
  const [resent, setResent] = useState(false);
  const [sending, setSending] = useState(false);
  // Seconds before "Resend the code" works again. 0 when the first e-mail could not be sent.
  const [wait, setWait] = useState(challenge?.resendAfterSeconds ?? 60);

  // Nothing to verify (reload after the tab was closed, or a direct visit): back to the sign-in.
  useEffect(() => {
    if (!hydrated) return;
    if (isAuthenticated) router.replace('/');
    else if (!challenge) router.replace('/login');
  }, [hydrated, isAuthenticated, challenge, router]);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = window.setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  if (!hydrated || !challenge) return null;

  const isDevice = challenge.purpose === 'new_device';

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (code.length !== CODE_LENGTH || isLoading) return;
    setError(null);
    setResent(false);
    try {
      await verifyCode(code, remember);
    } catch (err) {
      setCode('');
      setError(err instanceof CodeError ? err : new CodeError('unknown', 'Something went wrong. Please try again.'));
    }
  };

  const resend = async () => {
    if (wait > 0 || sending) return;
    setSending(true);
    setError(null);
    try {
      setWait(await resendCode());
      setResent(true);
      setCode('');
    } catch (err) {
      const failure = err instanceof CodeError ? err : new CodeError('unknown', 'Something went wrong. Please try again.');
      if (failure.kind === 'resend_too_soon' && failure.retryAfter) setWait(failure.retryAfter);
      setError(failure);
    } finally {
      setSending(false);
    }
  };

  /** What went wrong, in the visitor's language. The server's own text is only a fallback. */
  const messageFor = (failure: CodeError): string => {
    switch (failure.kind) {
      case 'invalid_code':
        if (failure.attemptsLeft === 0) return t('Incorrect code. No tries left: ask for a new code.');
        return failure.attemptsLeft === 1 ? t('Incorrect code. 1 try left.') : t('Incorrect code. {n} tries left.', { n: failure.attemptsLeft ?? 0 });
      case 'expired_code': return t('This code has expired. Ask for a new one.');
      case 'too_many_attempts': return t('Too many incorrect attempts. Ask for a new code, or try again later.');
      case 'invalid_challenge': return t('This request is no longer valid. Please sign in again.');
      case 'resend_too_soon': return t('Please wait before asking for another code.');
      case 'too_many_sends': return t('No more codes can be sent for this request. Please sign in again.');
      case 'too_many_codes': return t('Too many codes were requested. Please try again later.');
      case 'email_unavailable': return t('We could not send the code. Please try again in a few minutes.');
      default: return t('Something went wrong. Please try again.');
    }
  };
  const mustSignInAgain = error?.kind === 'invalid_challenge' || error?.kind === 'too_many_sends';

  return (
    <AuthForm
      title={isDevice ? t('Confirm this device') : t('Check your e-mail')}
      subtitle={isDevice
        ? t('We sent a 6-digit code to {email} to confirm it is you. It is valid for 15 minutes.', { email: challenge.emailHint })
        : t('We sent a 6-digit code to {email} to verify your address. It is valid for 15 minutes.', { email: challenge.emailHint })}
    >
      {!challenge.emailSent && !resent && (
        <ErrorAlert message={t('We could not send the code. Tap “Resend the code” to try again.')} />
      )}
      {resent && <SuccessAlert message={t('A new code was sent.')} />}

      <form onSubmit={submit} className="mt-2 space-y-4" noValidate>
        <Field label={t('6-digit code')} htmlFor="code">
          <AuthInput
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={CODE_LENGTH}
            placeholder="000000"
            autoFocus
            value={code}
            error={Boolean(error)}
            aria-describedby={error ? 'code-error' : undefined}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
            className="h-16 text-center text-[28px] font-bold tabular-nums tracking-[0.45em] placeholder:font-normal placeholder:text-ink-muted/50"
          />
        </Field>

        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px] leading-snug text-ink">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-pitch"
          />
          <span>{t('Remember this device for 30 days')}</span>
        </label>

        {error && (
          <div id="code-error">
            <ErrorAlert message={messageFor(error)} />
          </div>
        )}

        <Button
          type="submit"
          className="h-12 w-full rounded-btn bg-pitch text-[16px] font-bold text-white hover:bg-pitch-2"
          disabled={isLoading || code.length !== CODE_LENGTH}
        >
          {isLoading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              {t('Checking…')}
            </>
          ) : (
            t('Confirm')
          )}
        </Button>
      </form>

      <div className="mt-5 flex flex-col items-center gap-1 text-[15px]">
        <button
          type="button"
          onClick={resend}
          disabled={wait > 0 || sending}
          className="inline-flex min-h-11 items-center font-semibold text-pitch underline underline-offset-2 disabled:cursor-not-allowed disabled:text-ink-muted disabled:no-underline"
        >
          {wait > 0 ? t('Resend the code in {n} s', { n: wait }) : t('Resend the code')}
        </button>
        <Link
          href="/login"
          onClick={() => abandonVerification()}
          className={`inline-flex min-h-11 items-center text-ink-muted underline underline-offset-2 ${mustSignInAgain ? 'font-semibold text-pitch' : ''}`}
        >
          {t('Use another account')}
        </Link>
      </div>
    </AuthForm>
  );
}
