import Link from 'next/link';
import { Trophy, User } from 'lucide-react';
import { BallIcon } from '@/components/brand';
import { cn } from '@/lib/utils';
import { useT } from '@/i18n/LocaleProvider';

export type BottomTab = 'matches' | 'analyses' | 'vip' | 'profile';

/** A pitch seen from above, drawn with the same stroke as the lucide icons next to it. */
function PitchIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M12 4v16" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M3 9.5h2.6v5H3M21 9.5h-2.6v5H21" />
    </svg>
  );
}

const ITEMS: { id: BottomTab; href: string; label: string }[] = [
  { id: 'matches', href: '/', label: 'Matches' },
  { id: 'analyses', href: '/analyses', label: 'Analyses' },
  { id: 'vip', href: '/vip', label: 'VIP' },
  { id: 'profile', href: '/profile', label: 'Profile' },
];

/** 56px bottom bar. Active tab: pitch and bold; the others are secondary text. */
export function BottomBar({ active, signedIn = true }: { active: BottomTab; signedIn?: boolean }) {
  const t = useT();
  return (
    <nav
      aria-label={t('Main navigation')}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-chalk bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid h-14 max-w-[560px] grid-cols-4">
        {ITEMS.map(({ id, href, label }) => {
          const isActive = id === active;
          const icon =
            id === 'matches' ? <BallIcon size={22} fill="none" stroke="currentColor" patch="currentColor" />
              : id === 'analyses' ? <PitchIcon />
                : id === 'vip' ? <Trophy className="h-[22px] w-[22px]" strokeWidth={1.8} aria-hidden="true" />
                  : <User className="h-[22px] w-[22px]" strokeWidth={1.8} aria-hidden="true" />;
          return (
            <li key={id}>
              <Link
                href={id === 'profile' && !signedIn ? '/login' : href}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex h-14 flex-col items-center justify-center gap-0.5 text-[12px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pitch',
                  isActive ? 'font-bold text-pitch' : 'font-medium text-ink-muted',
                )}
              >
                {icon}
                {t(label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
