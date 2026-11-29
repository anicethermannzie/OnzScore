'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';

import { useAuth } from '@/hooks/useAuth';
import { AuthForm, AuthInput, Field, OrDivider, ErrorAlert } from '@/components/auth/AuthForm';
import { PasswordInput } from '@/components/auth/PasswordInput';
import { PasswordStrength } from '@/components/auth/PasswordStrength';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/i18n/LocaleProvider';
import { authApi } from '@/lib/api';
import { SignupChallenge } from '@/components/auth/SignupChallenge';
import { captureReferralFromUrl, clearStoredReferral, readStoredReferral } from '@/lib/referral';

const noSubscribe = () => () => {};
// The link's ?ref= is captured first so it wins over an older stored code.
function referralSnapshot(): string | null {
  captureReferralFromUrl(window.location.search);
  return readStoredReferral();
}

export default function RegisterPage() {
  const { t, locale } = useLocale();
  const [security, setSecurity] = useState<{ turnstileSiteKey: string | null } | null>(null);
  const [token, setToken] = useState('');
  const [challengeReset, setChallengeReset] = useState(0);
  const { register, isLoading, error, clearError } = useAuth();

  const [username,     setUsername]     = useState('');
  const [email,        setEmail]        = useState('');
  const [password,     setPassword]     = useState('');
  const [confirmPass,  setConfirmPass]  = useState('');
  const [agreedTerms,  setAgreedTerms]  = useState(false);
  const [isAdult,      setIsAdult]      = useState(false);
  const [submitError,  setSubmitError]  = useState('');
  const referralCode = useSyncExternalStore(noSubscribe, referralSnapshot, () => null);
  useEffect(() => {
    let active = true;
    authApi.registrationSecurity().then(({ data }) => { if (active) setSecurity(data); })
      .catch(() => { if (active) setSubmitError(t('Registration is temporarily unavailable. Please reload and try again.')); });
    return () => { active = false; };
  }, [t]);


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    clearError();

    // Client-side validation
    if (username.trim().length < 3) {
      setSubmitError(t('Username must be at least 3 characters.'));
      return;
    }
    if (password.length < 8) {
      setSubmitError(t('Password must be at least 8 characters.'));
      return;
    }
    if (password !== confirmPass) {
      setSubmitError(t('Passwords do not match.'));
      return;
    }
    if (!isAdult) {
      setSubmitError(t('You must be 18 or older to use OnzScore.'));
      return;
    }
    if (!agreedTerms) {
      setSubmitError(t('You must agree to the Terms of Service.'));
      return;
    }

    try {
      await register(username.trim(), email, password, isAdult, referralCode, { locale: locale === 'fr' ? 'fr' : 'en', turnstileToken: token });
      clearStoredReferral();
    } catch {
      setToken(''); setChallengeReset(value => value + 1);
      // The store supplies the server error directly.
    }
  };

  return (
    <AuthForm
      title={t('Create Account')}
      subtitle={t('Verify your email to start your eligible 3-day VIP trial. No card required.')}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {referralCode && (
          <p className="rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-[14px] text-pitch">
            {t('Invited by a friend (code {code}).', { code: referralCode })}
          </p>
        )}
        {/* Username */}
        <Field label={t('Username')} htmlFor="username">
          <AuthInput
            id="username"
            type="text"
            placeholder="johndoe"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            minLength={3}
            maxLength={30}
          />
        </Field>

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

        {/* Password + strength */}
        <Field label={t('Password')} htmlFor="password">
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

        {/* Confirm password */}
        <Field
          label={t('Confirm Password')}
          htmlFor="confirm-password"
          error={confirmPass && password !== confirmPass ? t('Passwords do not match') : undefined}
        >
          <PasswordInput
            id="confirm-password"
            placeholder={t('Repeat your password')}
            autoComplete="new-password"
            value={confirmPass}
            onChange={(e) => setConfirmPass(e.target.value)}
            required
            error={!!(confirmPass && password !== confirmPass)}
          />
        </Field>

        {/* Age — OnzScore covers betting markets, so it is 18+ only */}
        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isAdult}
            onChange={(e) => setIsAdult(e.target.checked)}
            className="mt-0.5 w-3.5 h-3.5 accent-emerald-500 shrink-0"
            required
          />
          <span className="text-[14px] leading-relaxed text-ink-muted">
            {t('I confirm I am 18 or older.')}{' '}
            <Link href="/responsible-gaming" className="text-primary hover:underline">{t('Play responsibly')}</Link>
          </span>
        </label>

        {/* Terms */}
        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={agreedTerms}
            onChange={(e) => setAgreedTerms(e.target.checked)}
            className="mt-0.5 w-3.5 h-3.5 accent-emerald-500 shrink-0"
            required
          />
          <span className="text-[14px] leading-relaxed text-ink-muted">
            {t('I agree to the')}{' '}
            <Link href="/terms" target="_blank" className="text-primary hover:underline">{t('Terms of Service')}</Link>{' '}
            {t('and the')}{' '}
            <Link href="/privacy" target="_blank" className="text-primary hover:underline">{t('Privacy Policy')}</Link>.
          </span>
        </label>

        {/* Error display */}
        {(submitError || error) && <ErrorAlert message={submitError || error || ''} />}

        {security?.turnstileSiteKey && <SignupChallenge siteKey={security.turnstileSiteKey} onToken={setToken} resetKey={challengeReset} />}
        {/* Submit */}
        <Button
          type="submit"
          className="h-12 w-full rounded-btn bg-pitch text-[16px] font-bold text-white hover:bg-pitch-2"
          disabled={isLoading || !agreedTerms || !isAdult || !security || Boolean(security.turnstileSiteKey && !token)}
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              {t('Creating account…')}
            </>
          ) : (
            t('Create Account')
          )}
        </Button>
      </form>

      <OrDivider />

      {/* Sign in link */}
      <p className="text-center text-[15px] text-ink-muted">
        {t('Already have an account?')}{' '}
        <Link href="/login" className="text-primary hover:text-primary font-semibold hover:underline transition-colors">
          {t('Sign In')}
        </Link>
      </p>
    </AuthForm>
  );
}


