'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowLeftRight, BarChart3, Bookmark, Gift, LogIn, LogOut, Mail, Pencil, Search,
  Settings, Share2, Shield, Ticket, TrendingUp, Trophy, User, X,
} from 'lucide-react';
import { BallIcon } from '@/components/brand';
import { useAuth } from '@/hooks/useAuth';
import { useHydrated } from '@/hooks/useHydrated';
import { useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import { PRODUCT_VERSION } from '@/lib/appVersion';
import { CONTACT_EMAIL } from '@/lib/contact';
import { cn } from '@/lib/utils';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { useToastStore } from '@/stores/toastStore';
import { GoalNetIcon, HalfTimeIcon } from './icons';
import { useShellStore } from './shellStore';

type MenuIcon = React.ComponentType<{ className?: string; strokeWidth?: number }>;

interface Item {
  label: string;
  icon: MenuIcon;
  href?: string;
  /** Plain <a> (mailto) instead of an in-app link. */
  external?: boolean;
  action?: 'share' | 'logout';
  /** Only for signed-in members, or only for visitors. */
  when?: 'member' | 'visitor';
}

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: tk('My account'),
    items: [
      { label: tk('My profile'), icon: User, href: '/profile', when: 'member' },
      { label: tk('Sign In'), icon: LogIn, href: '/login', when: 'visitor' },
      { label: tk('VIP plans'), icon: Ticket, href: '/vip' },
      { label: tk('Referral'), icon: Gift, href: '/profile#referral' },
      { label: tk('My selections'), icon: Bookmark, href: '/my-picks' },
    ],
  },
  {
    title: tk('Statistics'),
    items: [
      { label: tk('Competitions'), icon: Trophy, href: '/leagues' },
      { label: tk('Team streaks'), icon: TrendingUp, href: '/stats/streaks' },
      { label: tk('Head-to-head'), icon: ArrowLeftRight, href: '/stats/head-to-head' },
      { label: tk('Goal stats'), icon: GoalNetIcon, href: '/stats/goals' },
      { label: tk('Half-time and full time'), icon: HalfTimeIcon, href: '/stats/half-time' },
      { label: tk('Model record'), icon: BarChart3, href: '/track-record' },
      { label: tk('Find a team'), icon: Search, href: '/teams' },
    ],
  },
  {
    title: 'OnzScore',
    items: [
      { label: tk('Responsible use'), icon: Shield, href: '/responsible-gaming' },
      { label: tk('Contact us'), icon: Mail, href: '/contact' },
      { label: tk('Give feedback'), icon: Pencil, href: `mailto:${CONTACT_EMAIL}?subject=OnzScore`, external: true },
      { label: tk('Share OnzScore'), icon: Share2, action: 'share' },
      { label: tk('Settings'), icon: Settings, href: '/settings' },
      { label: tk('Log out'), icon: LogOut, action: 'logout', when: 'member' },
    ],
  },
];

/** Statistics pages that arrive with phase C of the redesign: not linked until they exist. */
const PENDING = new Set(['/stats/streaks', '/stats/head-to-head', '/stats/goals', '/stats/half-time']);

const rowClass =
  'group flex min-h-[52px] w-full items-center gap-3.5 pl-3.5 text-left text-[16px] text-ink ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pitch';

/** The menu itself: green band, three groups, version. Used in the drawer and as the desktop rail. */
export function MenuContent({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT();
  const pathname = usePathname();
  const hydrated = useHydrated();
  const { isAuthenticated, logout, user } = useAuth();
  // Either source is enough: the billing status may not have been read yet on this screen.
  const isVip = useSubscriptionStore((s) => s.plan === 'vip') || user?.plan === 'vip';
  const showToast = useToastStore((s) => s.showToast);
  const member = hydrated && isAuthenticated;

  const share = async () => {
    const url = window.location.origin;
    const text = t('Football statistics and match probabilities.');
    try {
      if (navigator.share) await navigator.share({ title: 'OnzScore', text, url });
      else {
        await navigator.clipboard.writeText(url);
        showToast(t('Link copied.'));
      }
    } catch { /* the visitor closed the share sheet: nothing to report */ }
    onNavigate?.();
  };

  const render = (item: Item) => {
    const Icon = item.icon;
    const active = item.href !== undefined && pathname === item.href;
    const inner = (
      <>
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-tint text-pitch">
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </span>
        <span className={cn('mr-3.5 flex min-h-[52px] flex-1 items-center border-b border-chalk', active && 'font-semibold text-pitch')}>
          {t(item.label)}
        </span>
      </>
    );
    if (item.action === 'share') return <button type="button" onClick={() => void share()} className={rowClass}>{inner}</button>;
    if (item.action === 'logout') return <button type="button" onClick={() => { onNavigate?.(); void logout(); }} className={rowClass}>{inner}</button>;
    if (item.external) return <a href={item.href} onClick={onNavigate} className={rowClass}>{inner}</a>;
    return <Link href={item.href!} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={rowClass}>{inner}</Link>;
  };

  return (
    <div className="flex h-full flex-col bg-menu">
      <div className="flex h-16 shrink-0 items-center gap-3 bg-pitch pl-4 pr-3 text-white">
        <BallIcon size={30} fill="#FFFFFF" patch="var(--ink)" />
        <span className="text-[20px] font-bold">OnzScore</span>
        {member && isVip && (
          <span className="ml-auto rounded-full bg-gold-bg px-2.5 py-1 text-[13px] font-bold leading-none text-gold-text">VIP</span>
        )}
      </div>

      <nav aria-label={t('Menu')} className="flex-1 overflow-y-auto overscroll-contain pb-2">
        {GROUPS.map((group) => {
          const items = group.items.filter((item) => (!item.when || (item.when === 'member') === member) && !PENDING.has(item.href ?? ''));
          return (
            <section key={group.title}>
              <h2 className="px-3.5 pb-1.5 pt-4 text-[13.5px] font-semibold text-ink-muted">{t(group.title)}</h2>
              <ul>{items.map((item) => <li key={item.label}>{render(item)}</li>)}</ul>
            </section>
          );
        })}
      </nav>

      <div className="flex shrink-0 items-center justify-between gap-3 px-3.5 pb-[max(12px,env(safe-area-inset-bottom))] pt-2 text-[13px] text-ink-muted">
        <span className="flex gap-4">
          <Link href="/terms" onClick={onNavigate} className="flex min-h-11 items-center underline underline-offset-2">{t('Terms')}</Link>
          <Link href="/privacy" onClick={onNavigate} className="flex min-h-11 items-center underline underline-offset-2">{t('Privacy')}</Link>
        </span>
        <span className="tabular-nums">v {PRODUCT_VERSION}</span>
      </div>
    </div>
  );
}

/** Phone and tablet: the menu slides in over a dark veil. Radix traps focus and closes on Escape or a veil click. */
export function SideMenu() {
  const t = useT();
  const open = useShellStore((s) => s.menuOpen);
  const setOpen = useShellStore((s) => s.setMenuOpen);
  const close = () => setOpen(false);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#10231C]/75 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 left-0 z-50 w-[306px] max-w-[86vw] shadow-menu outline-none data-[state=closed]:duration-150 data-[state=open]:duration-200 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left motion-reduce:animate-none"
        >
          <Dialog.Title className="sr-only">{t('Menu')}</Dialog.Title>
          <MenuContent onNavigate={close} />
          {/* On the veil, top right, as in the mock-up. */}
          <Dialog.Close
            aria-label={t('Close the menu')}
            className="fixed right-3.5 top-2.5 flex h-11 w-11 items-center justify-center rounded-full border border-white/35 bg-black/30 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <X className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
