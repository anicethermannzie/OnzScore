'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, BarChart3, ChevronRight, ShieldCheck, Target, Ticket as TicketIcon } from 'lucide-react';
import { GoldButton } from '@/components/brand';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MobileMoneyButton } from '@/components/billing/MobileMoneyButton';
import { ReferralCard } from '@/components/referral/ReferralCard';
import { WellbeingCard } from '@/components/wellbeing/WellbeingCard';
import { cn, formatFullDate, getInitials } from '@/lib/utils';
import type { SubscriptionDetail, User } from '@/types';
import { useLocale } from '@/i18n/LocaleProvider';
import { PushOptIn } from '@/components/pwa/PushOptIn';
import { VipText } from '@/components/common/VipText';

interface Props {
  user: User;
  plan: 'free' | 'vip';
  planLabel: string;
  planDetail: string;
  trialActive: boolean;
  subscription: SubscriptionDetail | null;
  billingError: string | null;
  paymentFailed: boolean;
  isRedirecting: boolean;
  onLogout: () => void;
  onUpgrade: () => void;
  onManage: () => void;
  onClearBillingError: () => void;
  onDeleteAccount: (password: string) => Promise<void>;
}

const outlineButton =
  'inline-flex h-11 items-center justify-center rounded-btn border-[1.5px] border-pitch px-5 text-[15px] font-bold text-pitch ' +
  'transition-colors hover:bg-pitch/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch disabled:opacity-60';
const quietButton =
  'inline-flex h-11 items-center justify-center rounded-btn border-[1.5px] border-chalk-strong px-5 text-[15px] font-bold text-ink ' +
  'transition-colors hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch disabled:opacity-60';
const dangerButton =
  'inline-flex h-11 items-center justify-center rounded-btn border-[1.5px] border-destructive/40 px-5 text-[15px] font-bold text-destructive ' +
  'transition-colors hover:bg-destructive/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive disabled:opacity-60';

/** A profile section: a chalk rule, a title, then plain content (no boxes). */
function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('border-t border-chalk py-6', className)}>
      <h2 className="text-[16px] font-bold leading-tight text-ink">{title}</h2>
      {children}
    </section>
  );
}

export function ProfileWorkspace({ user, plan, planLabel, planDetail, trialActive, subscription, billingError, paymentFailed, isRedirecting, onLogout, onUpgrade, onManage, onClearBillingError, onDeleteAccount }: Props) {
  const { t, dateLocale } = useLocale();

  // ── Delete account — confirm-with-password, local to this component since
  // nothing outside it needs to know the panel is open or what's been typed.
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const cancelDelete = () => { setDeleteOpen(false); setDeletePassword(''); setDeleteError(null); };

  const confirmDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteAccount(deletePassword);
      // No further cleanup here: onDeleteAccount (useAuth.deleteAccount) only
      // resolves after the redirect away from this page has been kicked off.
    } catch (err) {
      setDeleteError(err instanceof Error ? t(err.message) : t('Could not delete account. Please try again.'));
      setDeleting(false);
    }
  };

  const spaceLinks = [
    { href: '/my-coupons', icon: TicketIcon, title: t('My coupons'), hint: t('Your saved coupons, checked after the matches.') },
    { href: '/my-picks', icon: Target, title: t('My picks'), hint: t('Your own calls and your hit rate against the model.') },
    { href: '/track-record', icon: BarChart3, title: t('Track record'), hint: t('Every past prediction, graded.') },
  ];

  return (
    <main className="mx-auto w-full max-w-[560px] px-5 pb-10 pt-6">
      <header className="flex items-center gap-4">
        <span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-pitch text-[24px] font-bold text-white">
          {getInitials(user.username).slice(0, 2)}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[22px] font-bold leading-tight text-ink">{user.username}</h1>
          <p className="truncate text-[14px] text-ink-muted">{user.email}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-bold', plan === 'vip' ? 'bg-gold-bg text-gold-text' : 'bg-muted text-ink')}>
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> {planLabel}
            </span>
            {user.createdAt && <span className="text-[13px] text-ink-muted">{t('Member since {date}', { date: formatFullDate(user.createdAt, dateLocale) })}</span>}
          </p>
        </div>
      </header>

      <Section title={t('Plan & access')} className="mt-6">
        <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{planDetail}</p>
        {trialActive && <p className="mt-2 text-[13px] text-ink-muted">{t('Trial period active · Free access level')}</p>}
        {billingError && <p role="alert" className="mt-3 text-[13px] text-destructive">{t(billingError)}</p>}
        <PushOptIn className="mt-4" />
        {paymentFailed && (
          <div className="mt-4 flex items-start gap-2 rounded-block bg-gold-bg p-3 text-[13px] text-ink">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold-text" aria-hidden="true" />
            <VipText>{t('Your last payment failed. Update your payment method to keep VIP access.')}</VipText>
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          {plan !== 'vip' && (
            <GoldButton className="h-11 px-5 text-[15px]" onClick={() => { onClearBillingError(); onUpgrade(); }} disabled={isRedirecting}>
              {isRedirecting ? t('Opening checkout…') : t('Upgrade to VIP')}
            </GoldButton>
          )}
          {subscription && (
            <button type="button" className={outlineButton} onClick={() => { onClearBillingError(); onManage(); }} disabled={isRedirecting}>
              {isRedirecting ? t('Opening portal…') : t('Manage subscription')}
            </button>
          )}
        </div>
        {plan !== 'vip' && <MobileMoneyButton className="mt-4 items-start" />}
      </Section>

      <ReferralCard />

      <WellbeingCard />

      {/* What used to be in the top menu: useful after the first visit. */}
      <nav aria-label={t('Your space')} className="border-t border-chalk">
        <ul>
          {spaceLinks.map(({ href, icon: Icon, title, hint }) => (
            <li key={href} className="border-b border-chalk">
              <Link href={href} className="flex min-h-[64px] items-center gap-3 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pitch">
                <Icon className="h-5 w-5 shrink-0 text-pitch" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-bold leading-tight text-ink">{title}</span>
                  <span className="block text-[13.5px] leading-snug text-ink-muted">{hint}</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <Section title={t('Analysis history')} className="border-t-0">
        <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">
          {t('Personal prediction history is not available yet.')} {t('OnzScore does not currently record which predictions you have viewed or followed.')}
        </p>
      </Section>

      <Section title={t('Sign out')}>
        <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">{t('End this session and clear local user state.')}</p>
        <button type="button" className={cn(quietButton, 'mt-4')} onClick={onLogout}>{t('Log out')}</button>
      </Section>

      <Section title={t('Delete account')}>
        <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">{t('Permanently deletes your account and saved data, and cancels any active subscription. This cannot be undone.')}</p>
        {!deleteOpen ? (
          <button type="button" className={cn(dangerButton, 'mt-4')} onClick={() => setDeleteOpen(true)}>{t('Delete account')}</button>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="delete-password" className="text-[14px] text-ink-muted">{t('Enter your password to confirm')}</Label>
              <Input
                id="delete-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                disabled={deleting}
              />
            </div>
            {deleteError && <p role="alert" className="text-[13px] text-destructive">{t(deleteError)}</p>}
            <div className="flex flex-wrap gap-3">
              <button type="button" className="inline-flex h-11 items-center justify-center rounded-btn bg-destructive px-5 text-[15px] font-bold text-destructive-foreground disabled:opacity-60" onClick={confirmDelete} disabled={deleting || !deletePassword}>
                {deleting ? t('Deleting…') : t('Permanently delete')}
              </button>
              <button type="button" className={quietButton} onClick={cancelDelete} disabled={deleting}>{t('Cancel')}</button>
            </div>
          </div>
        )}
      </Section>
    </main>
  );
}
