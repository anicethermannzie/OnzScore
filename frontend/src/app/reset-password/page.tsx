'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';

import { useHydrated } from '@/hooks/useHydrated';
import { useAuth } from '@/hooks/useAuth';
import { AuthForm, Field, OrDivider, ErrorAlert } from '@/components/auth/AuthForm';
import { PasswordInput } from '@/components/auth/PasswordInput';
import { PasswordStrength } from '@/components/auth/PasswordStrength';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n/LocaleProvider';

export default function ResetPasswordPage() {
  const t = useT();
  const { resetPassword, isLoading, error, clearError } = useAuth();
  const hydrated = useHydrated();
  const token = hydrated ? new URLSearchParams(window.location.search).get('token') : null;

  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [submitError, setSubmitError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    clearError();

    if (password.length < 8) {
      setSubmitError(t('Password must be at least 8 characters.'));
      return;
    }
    if (password !== confirmPass) {
      setSubmitError(t('Passwords do not match.'));
      return;
    }
    if (!token) {
      setSubmitError(t('This reset link is missing its token. Request a new one.'));
      return;
    }

    try {
      await resetPassword(token, password);
    } catch {
      // The store supplies the server error directly.
    }
  };

  return (
    <AuthForm
      title={t('Choose a new password')}
      subtitle={t('This also signs you out everywhere else, in case someone other than you had access.')}
    >
      {hydrated && !token ? (
        <ErrorAlert message={t('This reset link is missing its token. Request a new one from the forgot-password page.')} />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <Field label={t('New Password')} htmlFor="password">
            <PasswordInput
              id="password"
              placeholder={t('Min 8 characters')}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
            <PasswordStrength password={password} />
          </Field>

          <Field
            label={t('Confirm New Password')}
            htmlFor="confirm-password"
            error={confirmPass && password !== confirmPass ? t('Passwords do not match') : undefined}
          >
            <PasswordInput
              id="confirm-password"
              placeholder={t('Repeat your new password')}
              autoComplete="new-password"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              required
              error={!!(confirmPass && password !== confirmPass)}
            />
          </Field>

          {(submitError || error) && <ErrorAlert message={submitError || error || ''} />}

          <Button
            type="submit"
            className="h-12 w-full rounded-btn bg-pitch text-[16px] font-bold text-white hover:bg-pitch-2"
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                {t('Resetting…')}
              </>
            ) : (
              t('Reset password')
            )}
          </Button>
        </form>
      )}

      <OrDivider />

      <p className="text-center text-sm text-muted-foreground">
        {t('Remembered your password?')}{' '}
        <Link href="/login" className="text-primary hover:text-primary font-semibold hover:underline transition-colors">
          {t('Sign In')}
        </Link>
      </p>
    </AuthForm>
  );
}
