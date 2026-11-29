'use client';
import { BrandText } from '@/components/common/BrandText';


import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowUpRight, BarChart3, Inbox, LogOut, Ticket as TicketIcon, ShieldCheck, Target, Trash2 } from 'lucide-react';
import { GoldButton } from '@/components/brand';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState } from '@/components/common/StateMessage';
import { MobileMoneyButton } from '@/components/billing/MobileMoneyButton';
import { ReferralCard } from '@/components/referral/ReferralCard';
import { WellbeingCard } from '@/components/wellbeing/WellbeingCard';
import { DevicesCard } from '@/components/profile/DevicesCard';
import { cn, formatFullDate, getInitials } from '@/lib/utils';
import type { SubscriptionDetail, User } from '@/types';
import { useLocale } from '@/i18n/LocaleProvider';
import { PushOptIn } from '@/components/pwa/PushOptIn';
import { VipText } from '@/components/common/VipText';
import styles from './profile.module.css';

interface Props {
  user: User;
  avatarBg: string;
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

export function ProfileWorkspace({ user, avatarBg, plan, planLabel, planDetail, trialActive, subscription, billingError, paymentFailed, isRedirecting, onLogout, onUpgrade, onManage, onClearBillingError, onDeleteAccount }: Props) {
  const { t, dateLocale } = useLocale();
  const renewal = subscription?.currentPeriodEnd ? formatFullDate(subscription.currentPeriodEnd, dateLocale) : null;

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

  return (
    <div className={styles.profile}>
      <div className={cn(styles.content, 'space-y-6')}>
        <header className="border-b border-chalk pb-6">
          <h2 className="font-semibold tracking-tight"><BrandText>{t('Your OnzScore workspace')}</BrandText></h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-muted">{t('Manage access and revisit the model signal sets you have saved on this device.')}</p>
        </header>

        <section className={styles.accountGrid}>
          <div className="rounded-2xl border border-chalk bg-surface p-5 sm:p-7">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <Avatar className="h-20 w-20 shrink-0 border border-chalk"><AvatarFallback className={cn('text-2xl font-bold text-white', avatarBg)}>{getInitials(user.username)}</AvatarFallback></Avatar>
              <div className="min-w-0 flex-1"><h2 className="truncate text-2xl font-semibold">{user.username}</h2><p className="truncate text-sm text-ink-muted">{user.email}</p>{user.createdAt && <p className="mt-2 text-xs text-ink-muted">{t('Member since {date}', { date: formatFullDate(user.createdAt, dateLocale) })}</p>}</div>
              <span className={cn('inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold', plan === 'vip' || trialActive ? 'border-gold bg-gold-bg text-gold-text' : 'border-pitch bg-tint text-pitch')}><ShieldCheck className="h-3.5 w-3.5" /> <VipText>{planLabel}</VipText></span>
            </div>
          </div>

          <section className={cn(styles.plan, (plan === 'vip' || trialActive) && styles.vipPlan)}>
            <h2 className="text-xl font-bold"><VipText>{planLabel}</VipText></h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted"><VipText>{planDetail}</VipText></p>
            {trialActive && <p className="mt-2 text-xs text-pitch">{t('Trial period active · Free access level')}</p>}
            {renewal && plan === 'vip' && <p className="mt-2 text-xs text-ink-muted">{subscription?.cancelAtPeriodEnd ? t('Access continues until {date}.', { date: renewal }) : t('Renews {date}.', { date: renewal })}</p>}
            {billingError && <p role="alert" className="mt-3 text-xs text-red-300">{t(billingError)}</p>}
            <PushOptIn className="mt-4" />
            {paymentFailed && <div className="mt-4 flex items-start gap-2 rounded-lg border border-chalk bg-field p-3 text-xs text-ink"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" /> <VipText>{t('Your last payment failed. Update your payment method to keep VIP access.')}</VipText></div>}
            <div className="mt-5 flex flex-wrap gap-2">{plan !== 'vip' && <GoldButton onClick={() => { onClearBillingError(); onUpgrade(); }} disabled={isRedirecting}>{isRedirecting ? t('Opening checkout…') : t('Upgrade to VIP')}</GoldButton>}{subscription && <Button variant="outline" size="sm" onClick={() => { onClearBillingError(); onManage(); }} disabled={isRedirecting}>{isRedirecting ? t('Opening portal…') : t('Manage subscription')}</Button>}</div>
            {plan !== 'vip' && <MobileMoneyButton className="mt-3 items-start" />}
          </section>
        </section>

        <ReferralCard />

        <WellbeingCard />

        <DevicesCard />

        {/* What used to be in the top menu: useful after the first visit. */}
        <nav aria-label={t('Your space')} className="grid gap-3 sm:grid-cols-3">
          <Link href="/my-coupons" className="flex min-h-11 items-start gap-3 rounded-card border border-chalk bg-surface p-4 hover:border-pitch focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch"><TicketIcon className="mt-0.5 h-5 w-5 shrink-0 text-pitch" aria-hidden="true" /><span><span className="block text-[16px] font-bold text-ink">{t('My combos')}</span><span className="mt-0.5 block text-[14px] leading-snug text-ink-muted">{t('Your saved combos, checked after the matches.')}</span></span></Link>
          <Link href="/my-picks" className="flex min-h-11 items-start gap-3 rounded-card border border-chalk bg-surface p-4 hover:border-pitch focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch"><Target className="mt-0.5 h-5 w-5 shrink-0 text-pitch" aria-hidden="true" /><span><span className="block text-[16px] font-bold text-ink">{t('My picks')}</span><span className="mt-0.5 block text-[14px] leading-snug text-ink-muted">{t('Your own calls and your hit rate against the model.')}</span></span></Link>
          <Link href="/track-record" className="flex min-h-11 items-start gap-3 rounded-card border border-chalk bg-surface p-4 hover:border-pitch focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch"><BarChart3 className="mt-0.5 h-5 w-5 shrink-0 text-pitch" aria-hidden="true" /><span><span className="block text-[16px] font-bold text-ink">{t('Track record')}</span><span className="mt-0.5 block text-[14px] leading-snug text-ink-muted">{t('Every past prediction, graded.')}</span></span></Link>
        </nav>

        <section className={styles.settingsGrid}>
          <div className="rounded-2xl border border-chalk bg-surface p-5 sm:p-7"><h2 className="text-xl font-bold">{t('Analysis history')}</h2><p className="mt-1 text-sm text-ink-muted">{t('Personal prediction history is not available yet.')}</p><div className="mt-5 rounded-xl border border-chalk bg-field p-5"><EmptyState icon={Inbox} title={t('Analysis history is coming soon')} description={t('OnzScore does not currently record which predictions you have viewed or followed.')} /></div></div>
          <div className="rounded-2xl border border-chalk bg-surface p-5 sm:min-w-[250px] sm:p-7">
            <h2 className="text-lg font-bold">{t('Sign out')}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{t('End this session and clear local user state.')}</p>
            <Button variant="outline" size="sm" className="mt-5 border-red-400/30 text-red-300 hover:bg-red-400/10" onClick={onLogout}><LogOut className="mr-2 h-3.5 w-3.5" /> {t('Log out')}</Button>

            <div className="mt-8 border-t border-chalk pt-6">
              <h2 className="text-lg font-semibold text-red-300">{t('Delete account')}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{t('Permanently deletes your account and saved data, and cancels any active subscription. This cannot be undone.')}</p>
              {!deleteOpen ? (
                <Button variant="outline" size="sm" className="mt-5 border-red-400/30 text-red-300 hover:bg-red-400/10" onClick={() => setDeleteOpen(true)}>
                  <Trash2 className="mr-2 h-3.5 w-3.5" /> {t('Delete account')}
                </Button>
              ) : (
                <div className="mt-5 space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="delete-password" className="text-xs text-ink-muted">{t('Enter your password to confirm')}</Label>
                    <Input
                      id="delete-password"
                      type="password"
                      autoComplete="current-password"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      disabled={deleting}
                    />
                  </div>
                  {deleteError && <p role="alert" className="text-xs text-red-300">{t(deleteError)}</p>}
                  <div className={styles.deleteActions}>
                    <Button variant="destructive" size="sm" onClick={confirmDelete} disabled={deleting || !deletePassword}>
                      {deleting ? t('Deleting…') : t('Permanently delete')}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={cancelDelete} disabled={deleting}>{t('Cancel')}</Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

