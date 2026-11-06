'use client';

import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useLocale } from '@/i18n/LocaleProvider';
import type { DayTab } from './homeModel';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Yesterday / Today / Tomorrow / the next weekday. Active tab: pitch, bold, 3px mint underline. */
export function DayTabs({ tabs, selected, onSelect }: { tabs: DayTab[]; selected: DayTab['offset']; onSelect: (offset: DayTab['offset']) => void }) {
  const { t, dateLocale } = useLocale();
  const label = (tab: DayTab) =>
    tab.offset === -1 ? t('Yesterday')
      : tab.offset === 0 ? t('Today')
        : tab.offset === 1 ? t('Tomorrow')
          : capitalize(format(tab.day, 'EEEE', { locale: dateLocale }));

  return (
    <div role="group" aria-label={t('Choose a day')} className="scrollbar-none flex gap-6 overflow-x-auto border-b border-chalk px-5">
      {tabs.map((tab) => {
        const active = tab.offset === selected;
        return (
          <button
            key={tab.offset}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(tab.offset)}
            className={cn(
              'relative h-11 shrink-0 whitespace-nowrap text-[15px] transition-colors motion-reduce:transition-none',
              active ? 'font-bold text-pitch' : 'font-medium text-ink-muted',
            )}
          >
            {label(tab)}
            {active && <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-mint" />}
          </button>
        );
      })}
    </div>
  );
}
