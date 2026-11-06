'use client';

import { Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useT } from '@/i18n/LocaleProvider';
import type { HomeFilter } from './homeModel';

const FILTERS: { id: HomeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'vip', label: 'VIP' },
];

/** All / Live / Favorites / VIP. VIP is the only chip that may use gold. */
export function HomeFilters({ value, onChange }: { value: HomeFilter; onChange: (filter: HomeFilter) => void }) {
  const t = useT();
  return (
    <div role="group" aria-label={t('Filter matches')} className="scrollbar-none flex gap-2 overflow-x-auto px-5 pt-5">
      {FILTERS.map(({ id, label }) => {
        const active = value === id;
        const vip = id === 'vip';
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={cn(
              'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[15px] transition-colors motion-reduce:transition-none',
              vip
                ? active
                  ? 'border-gold bg-gold-bg font-bold text-gold-text'
                  : 'border-chalk bg-white font-medium text-gold-text'
                : active
                  ? 'border-pitch bg-pitch font-bold text-white'
                  : 'border-chalk bg-white font-medium text-ink',
            )}
          >
            {vip && <Trophy className="h-4 w-4" aria-hidden="true" />}
            {t(label)}
          </button>
        );
      })}
    </div>
  );
}
