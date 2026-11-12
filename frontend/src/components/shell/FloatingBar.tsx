'use client';

import Link from 'next/link';
import { Star, Trophy } from 'lucide-react';
import { BallIcon } from '@/components/brand';
import { useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import { cn } from '@/lib/utils';
import { LiveIcon, PitchIcon } from './icons';
import type { BottomTab } from './screens';
import styles from './workspace.module.css';

export const BAR_TABS: { id: BottomTab; href: string; label: string }[] = [
  { id: 'matches', href: '/matches', label: tk('Matches') },
  { id: 'live', href: '/live', label: tk('Live') },
  { id: 'vip', href: '/vip', label: 'VIP' },
  { id: 'favorites', href: '/favorites', label: tk('Favorites') },
  { id: 'analyses', href: '/analyses', label: tk('Analyses') },
];

function TabIcon({ id }: { id: BottomTab }) {
  switch (id) {
    case 'matches': return <BallIcon size={28} fill="#FFFFFF" stroke="#10231C" patch="#10231C" />;
    case 'live': return <LiveIcon size={24} />;
    case 'vip': return <Trophy className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />;
    case 'favorites': return <Star className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />;
    default: return <PitchIcon size={24} />;
  }
}

/**
 * Floating bottom bar: white, 32px radius, 14px from the edges, soft green shadow.
 * Five 56px targets. The active one sits on a quiet green tile, in pitch and bold.
 * VIP is the only entry that may use gold.
 */
export function FloatingBar({ active, railVisible }: { active?: BottomTab; railVisible?: boolean }) {
  const t = useT();
  return (
    <nav
      aria-label={t('Main navigation')}
      className={cn(
        'pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3.5 pb-[max(14px,env(safe-area-inset-bottom))]',
        styles.bottomNav,
        railVisible && 'xl:left-[306px]',
      )}
    >
      <ul className="pointer-events-auto mx-auto grid h-[68px] w-full max-w-[532px] grid-cols-5 items-center gap-0.5 rounded-bar border border-chalk bg-surface px-1.5 shadow-bar">
        {BAR_TABS.map(({ id, href, label }) => {
          const isActive = id === active;
          return (
            <li key={id}>
              <Link
                href={href}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex h-14 flex-col items-center justify-center gap-0.5 rounded-[26px] text-[12.5px] leading-none transition-colors motion-reduce:transition-none',
                  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pitch',
                  isActive && 'bg-tint',
                  id === 'vip'
                    ? cn('text-gold-text', isActive ? 'font-bold' : 'font-medium')
                    : isActive ? 'font-bold text-pitch' : 'font-medium text-ink-muted',
                )}
              >
                <TabIcon id={id} />
                <span className="mt-1">{t(label)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
