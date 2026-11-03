'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, LogOut, Loader2, ShieldCheck } from 'lucide-react';
import { Button }    from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { useAuth }   from '@/hooks/useAuth';
import { cn, getInitials, formatFullDate } from '@/lib/utils';

import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { LoadingSkeleton }   from '@/components/common/LoadingSkeleton';
import { ProfileWorkspace }   from '@/components/profile/ProfileWorkspace';
import { useLocale } from '@/i18n/LocaleProvider';

// ── Avatar color (hash-based, deterministic) ──────────────────────────────────

const AVATAR_COLORS = [
  'bg-primary', 'bg-blue-600', 'bg-violet-600', 'bg-hold', 'bg-rose-600',
];

function getAvatarBg(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

// ── Prediction history ────────────────────────────────────────────────────────
//
// REMOVED: ACCURACY_DATA, MOCK_HISTORY and USER_LEAGUES — 20 invented
// predictions with outcomes, an accuracy chart claiming 55-72%, and a hardcoded
// 5-match "streak", all displayed under the headings "Your Prediction History"
// and "Prediction Accuracy Over Time" to paying customers.
//
// None of it could be real: no service records which predictions a user has
// seen or backed. There is no users_predictions table, no endpoint, and no
// client call. Restoring these sections requires that tracking to exist first;
// until then the page shows what is actually known about the account.
//
// The components themselves (StatsCard, AccuracyChart, PredictionHistory,
// FavoriteLeagues) are kept in src/components/profile/ for that work.

// ── Page ──────────────────────────────────────────────────────────────────────

// See trialActive below: the free trial is not advertised any more.
const SHOW_TRIAL = true as boolean;

export default function ProfilePage() {
  const { t, dateLocale } = useLocale();
  const { user, isAuthenticated, initialized, logout, deleteAccount, error } = useAuth();
  const router = useRouter();
  const {
    plan: livePlan, trialEndsAt: liveTrialEndsAt, vipPassUntil, subscription,
    loaded: billingLoaded, isRedirecting, error: billingError,
    fetchStatus, startCheckout, openPortal, clearError: clearBillingError,
  } = useSubscriptionStore();

  // Read the clock once, in a lazy initializer, rather than during render:
  // reading it on every render is impure and would risk a hydration mismatch.
  const [mountedAt] = useState(() => Date.now());

  // Client-side guard. The API is protected independently — GET
  // /api/auth/profile requires a valid access token — so this is a redirect for
  // the user's benefit, not the security boundary.
  useEffect(() => {
    if (initialized && !isAuthenticated) router.replace('/login');
  }, [initialized, isAuthenticated, router]);

  // GET /billing/status hits the database directly, so it reflects a just-
  // completed checkout or a just-failed payment sooner than user.plan (a JWT
  // claim, only as fresh as the last login/token refresh).
  // Re-read on every visit and whenever the app comes back to the foreground, not
  // only the first time: an installed (home-screen) app is never "reloaded", so
  // a cancellation or renewal done in the Stripe portal would otherwise stay
  // invisible until the app process is killed.
  useEffect(() => {
    if (!isAuthenticated) return;
    void fetchStatus();
    const refresh = () => { if (document.visibilityState === 'visible') void fetchStatus(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [isAuthenticated, fetchStatus]);

  // Auth state is still resolving: show the skeleton rather than a blank page.
  if (!initialized && !user) {
    return (
      <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-6">
        <LoadingSkeleton variant="card" />
        <LoadingSkeleton variant="card" />
      </div>
    );
  }

  if (!user) return null;

  const avatarBg = getAvatarBg(user.username);

  // Prefer the freshly-fetched billing status once it has loaded (it reads
  // the database directly); fall back to the JWT claim so the page shows its
  // best-known answer immediately instead of flashing "Free plan" while the
  // request is in flight.
  const plan = billingLoaded ? livePlan : (user.plan ?? 'free');
  const trialEndsAtRaw = billingLoaded ? liveTrialEndsAt : (user.trialEndsAt ?? null);

  // The trial window does NOT unlock VIP — see TRIAL_GRANTS_VIP in
  // auth-service/src/utils/entitlements.js. It only tracks how long the account
  // has been open; the free entitlements (1 combo, 3 picks, 2 markets) apply
  // whether or not the trial has expired. "Free trial" vs "Free plan" is purely
  // a label distinction for the user, not a difference in what they can see.
  const trialEndsAt = trialEndsAtRaw ? new Date(trialEndsAtRaw) : null;
  // Every new account gets a 3-day VIP trial (auth-service: users.trial_ends_at,
  // granted in sessionModel.activeForClaims). `plan` here is the PAID plan, so a
  // trial user still sees the checkout.
  // A paying (VIP) account never shows the free-trial wording, even if its trial window is still open.
  const trialActive = Boolean(SHOW_TRIAL && plan !== 'vip' && trialEndsAt && trialEndsAt.getTime() > mountedAt);
  const planLabel = plan === 'vip' ? 'VIP' : trialActive ? t('VIP trial') : t('Free plan');
  const restrictedDetail = t('One combo a day, three picks per combo, two markets per match (result and double chance).');

  const renewalNote = (() => {
    // VIP from a Mobile Money pass (no subscription, or one that is no longer live).
    if (plan === 'vip' && vipPassUntil && !(subscription && ['active', 'trialing', 'past_due'].includes(subscription.status))) {
      return t('VIP pass valid until {date}.', { date: formatFullDate(vipPassUntil, dateLocale) });
    }
    if (plan !== 'vip' || !subscription) return null;
    if (!subscription.currentPeriodEnd) return null;
    const date = formatFullDate(subscription.currentPeriodEnd, dateLocale);
    return subscription.cancelAtPeriodEnd
      ? t("Cancels on {date} — you'll keep VIP until then.", { date })
      : t('Renews {date}.', { date });
  })();

  const planDetail = plan === 'vip'
    ? `${t('Full access to every market, confidence level and analysis breakdown.')}${renewalNote ? ` ${renewalNote}` : ''}`
    : trialActive
      ? t('Every VIP feature until {date}. No card was asked, nothing is charged when it ends.', { date: formatFullDate(trialEndsAt!.toISOString(), dateLocale) })
      : restrictedDetail;

  // A Stripe customer exists (billing history of some kind) whenever the
  // status endpoint returned a subscription row at all — including a
  // canceled one, so a lapsed VIP can still reach their invoices/payment
  // methods in the portal.
  const hasBillingAccount = subscription !== null;
  const paymentFailed = subscription?.status === 'past_due';

  return (
    <ProfileWorkspace
      user={user}
      avatarBg={avatarBg}
      plan={plan}
      planLabel={planLabel}
      planDetail={planDetail}
      trialActive={trialActive}
      subscription={subscription}
      billingError={billingError}
      paymentFailed={paymentFailed}
      isRedirecting={isRedirecting}
      onLogout={logout}
      onDeleteAccount={deleteAccount}
      onUpgrade={() => void startCheckout()}
      onManage={() => void openPortal()}
      onClearBillingError={clearBillingError}
    />
  );

  /* Legacy JSX retained in git history; rendering uses ProfileWorkspace above. */
}


