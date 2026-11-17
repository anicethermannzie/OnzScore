'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useHydrated } from '@/hooks/useHydrated';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';

import { useAuth } from '@/hooks/useAuth';
import { AuthForm, AuthInput, Field, OrDivider, ErrorAlert, SuccessAlert } from '@/components/auth/AuthForm';
import { sessionNotice } from '@/lib/sessionNotice';
import { PasswordInput } from '@/components/auth/PasswordInput';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n/LocaleProvider';

export default function LoginPage() {
  const t = useT();
  const { login, isLoading, error, clearError } = useAuth();

  const [email,        setEmail]        = useState('');
  const [password,     setPassword]     = useState('');
  const hydrated = useHydrated();
  // A third sign-in on another device ended the session: read on arrival (from the page that noticed,
  // or from the redirect's ?reason=), shown once the page has hydrated, and forgotten right after.
  const [replacedBefore] = useState(() => sessionNotice.peek() === 'replaced');
  useEffect(() => { sessionNotice.take(); }, []);
  const params = useSearchParams();
  const registered = params?.get('registered') === '1';
  const resetDone = params?.get('reset') === '1';
  const expired = params?.get('expired') === '1';
  const replaced = replacedBefore || params?.get('reason') === 'replaced';
  const [submitError,  setSubmitError]  = useState('');



  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    clearError();
    try {
      await login(email, password);
    } catch {
      // The store supplies the server error directly.
    }
  };

  return (
    <AuthForm
      title={t('Welcome Back')}
      subtitle={t('Sign in to continue to OnzScore intelligence.')}
    >
      {/* A third sign-in on another device ended this session */}
      {hydrated && replaced && <ErrorAlert message="Your account was opened on another device." />}
      {/* Registration success banner */}
      {expired && <SuccessAlert message={t('You were signed out after 30 minutes of inactivity. Please sign in again.')} />}
      {registered && (
        <SuccessAlert message={t('Account created! Sign in to get started.')} />
      )}
      {resetDone && (
        <SuccessAlert message={t('Password reset. Sign in with your new password.')} />
      )}

      <form onSubmit={handleSubmit} className="space-y-4 mt-2">
        {/* Email */}
        <Field label={t('Email')} htmlFor="email">
          <AuthInput
            id="email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>

        {/* Password */}
        <Field label={t('Password')} htmlFor="password">
          <PasswordInput
            id="password"
            placeholder={t('Enter your password')}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>

        <p className="text-right text-[14px]">
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-pitch underline underline-offset-2">
            {t('Forgot password?')}
          </Link>
        </p>

        {/* Error display */}
        {(submitError || error) && <ErrorAlert message={submitError || error || ''} />}

        {/* Submit */}
        <Button
          type="submit"
          className="h-12 w-full rounded-btn bg-pitch text-[16px] font-bold text-white hover:bg-pitch-2"
          disabled={isLoading}
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              {t('Signing in…')}
            </>
          ) : (
            t('Sign In')
          )}
        </Button>
      </form>

      <OrDivider />

      {/* Sign up link */}
      <p className="text-center text-[15px] text-ink-muted">
        {t("Don't have an account?")}{' '}
        <Link href="/register" className="text-primary hover:text-primary font-semibold hover:underline transition-colors">
          {t('Sign Up')}
        </Link>
      </p>

    </AuthForm>
  );
}


