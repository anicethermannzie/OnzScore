'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { format } from 'date-fns';
import * as Dialog from '@radix-ui/react-dialog';
import { CalendarDays, Check, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLocale, useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import type { DayTab, HomeFilter } from './homeModel';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';

const FILTERS: { id: HomeFilter; label: string }[] = [
  { id: 'all', label: tk('All matches') },
  { id: 'live', label: tk('Live now') },
  { id: 'favorites', label: tk('My favorite competitions') },
  { id: 'vip', label: tk('Analysed by the model') },
];

/**
 * Yesterday / Today / Tomorrow as pills (the active one in pitch), and the filter button on the
 * right. The filter sheet holds what the pills have no room for: which matches to show, and the
 * day after tomorrow.
 */
export function DayPills({ tabs, selected, onSelect, filter, onFilter }: {
  tabs: DayTab[]; selected: DayTab['offset']; onSelect: (offset: DayTab['offset']) => void;
  filter: HomeFilter; onFilter: (filter: HomeFilter) => void;
}) {
  const { t, dateLocale } = useLocale();
  const [open, setOpen] = useState(false);
  const daysRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    daysRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [selected]);
  const label = (tab: DayTab) =>
    tab.offset === -1 ? t('Yesterday')
      : tab.offset === 0 ? t('Today')
        : tab.offset === 1 ? t('Tomorrow')
          : tab.offset === 2 ? t('Day after tomorrow') : capitalize(format(tab.day, 'EEEE d MMMM', { locale: dateLocale }));
  const pills = tabs.filter((tab) => (tab.offset >= 0 && tab.offset <= 2) || tab.offset === selected);
  const later = tabs.filter((tab) => tab.offset < 0 || tab.offset > 2);
  const changed = filter !== 'all' || selected < 0 || selected > 2;
  const option = 'flex min-h-[52px] w-full items-center justify-between gap-3 border-b border-chalk text-left text-[16px] text-ink last:border-b-0';

  return (
    <div className="flex items-center gap-2 px-3.5 pt-3">
      <div ref={daysRef} role="group" aria-label={t('Choose a day')} className="scrollbar-none flex min-w-0 flex-1 gap-2 overflow-x-auto">
        {pills.map((tab) => {
          const active = tab.offset === selected;
          return (
            <button
              key={tab.offset}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(tab.offset)}
              className={cn(
                'h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-[13px] transition-colors motion-reduce:transition-none sm:px-4 sm:text-[15px]',
                focusRing,
                active ? 'bg-pitch font-bold text-white' : 'bg-sage font-medium text-ink-muted',
              )}
            >
              {label(tab)}
            </button>
          );
        })}
      </div>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger
          aria-label={t('Calendar and match filters')}
          className={cn('relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-pitch', focusRing)}
        >
          <CalendarDays className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
          {changed && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-field bg-mint" />}
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[#10231C]/60 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[85dvh] w-full max-w-[560px] overflow-y-auto rounded-t-[24px] bg-surface px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4 text-ink outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=open]:duration-200 motion-reduce:animate-none"
          >
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-[17px] font-bold">{t('Calendar and match filters')}</Dialog.Title>
              <Dialog.Close aria-label={t('Close')} className={cn('-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-ink', focusRing)}>
                <X className="h-5 w-5" aria-hidden="true" />
              </Dialog.Close>
            </div>

            <label className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink">
              {t('Choose a date')}
              <input type="date" aria-label={t('Choose a date')} min={tabs[0]?.date} max={tabs[tabs.length - 1]?.date}
                value={tabs.find((tab) => tab.offset === selected)?.date ?? ''}
                onChange={(event) => { const tab = tabs.find((item) => item.date === event.target.value); if (tab) { onSelect(tab.offset); setOpen(false); } }}
                className="min-h-11 min-w-0 rounded-lg border border-chalk bg-surface px-3 text-ink [color-scheme:dark]" />
            </label>
            <div role="radiogroup" aria-label={t('Matches to show')} className="mt-1">
              {FILTERS.map(({ id, label: text }) => {
                const active = filter === id;
                return (
                  <button key={id} type="button" role="radio" aria-checked={active} onClick={() => { onFilter(id); setOpen(false); }} className={cn(option, focusRing, active && 'font-bold text-pitch')}>
                    {t(text)}
                    {active && <Check className="h-5 w-5 shrink-0 text-pitch" strokeWidth={2.2} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            {later.length > 0 && (
              <>
                <h3 className="mt-4 text-[13.5px] font-semibold text-ink-muted">{t('Another day')}</h3>
                {later.map((tab) => {
                  const active = tab.offset === selected;
                  return (
                    <button key={tab.offset} type="button" aria-pressed={active} onClick={() => { onSelect(tab.offset); setOpen(false); }} className={cn(option, focusRing, active && 'font-bold text-pitch')}>
                      {label(tab)}
                      {active && <Check className="h-5 w-5 shrink-0 text-pitch" strokeWidth={2.2} aria-hidden="true" />}
                    </button>
                  );
                })}
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

/** "Show probabilities": a real switch. Off hides the bar and the six figures under each match. */
export function ProbabilityToggle({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const t = useT();
  const id = useId();
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-4 pt-1">
      <span id={id} className="text-[15px] text-ink-muted">{t('Show probabilities')}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-[30px] w-[52px] shrink-0 rounded-full transition-colors motion-reduce:transition-none',
          // The 30px track sits in a 44px target.
          'before:absolute before:-inset-x-0 before:-inset-y-[7px] before:content-[""]',
          focusRing,
          checked ? 'bg-pitch' : 'bg-[#75867F]',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'absolute left-[3px] top-[3px] h-6 w-6 rounded-full bg-surface shadow-sm transition-transform motion-reduce:transition-none',
            checked && 'translate-x-[22px]',
          )}
        />
      </button>
    </div>
  );
}

/** Filters the day's list as you type (team or competition). */
export function MatchSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useT();
  return (
    <div className="px-3.5 pt-1">
      <label className="flex h-12 items-center gap-3 rounded-full border border-chalk bg-surface px-4 focus-within:border-pitch focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-pitch">
        <Search className="h-5 w-5 shrink-0 text-ink-muted" strokeWidth={2} aria-hidden="true" />
        <span className="sr-only">{t('Find a team')}</span>
        <input
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t('Find a team')}
          autoComplete="off"
          enterKeyHint="search"
          className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-muted [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button type="button" onClick={() => onChange('')} aria-label={t('Clear the search')} className={cn('-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted', focusRing)}>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </label>
    </div>
  );
}
