'use client';

import { useT } from '@/i18n/LocaleProvider';

const bar = 'rounded-full bg-chalk motion-safe:animate-pulse';

/** Same shape as the hero: label line, 178px pitch, names, competition, three figures. */
export function HeroSkeleton() {
  return (
    <div className="px-5 pt-4" aria-hidden="true" data-testid="hero-skeleton">
      <div className={`${bar} mb-2 h-3.5 w-28`} />
      <div className="h-[178px] rounded-hero bg-chalk motion-safe:animate-pulse" />
      <div className="mt-3 flex justify-between gap-6"><div className={`${bar} h-[18px] w-32`} /><div className={`${bar} h-[18px] w-32`} /></div>
      <div className={`${bar} mt-2 h-3.5 w-44`} />
      <div className="mt-4 grid grid-cols-3 justify-items-center gap-2">
        <div className={`${bar} h-9 w-16`} /><div className={`${bar} h-6 w-12 self-center`} /><div className={`${bar} h-6 w-12 self-center`} />
      </div>
    </div>
  );
}

/** Same shape as the list: a competition header, then 72px rows with time, two teams and a mini pitch. */
export function ListSkeleton({ groups = 2, rows = 3 }: { groups?: number; rows?: number }) {
  return (
    <div className="px-5 pb-6" aria-hidden="true" data-testid="list-skeleton">
      {Array.from({ length: groups }).map((_, g) => (
        <div key={g}>
          <div className="flex items-center gap-3 pb-2 pt-6">
            <div className="h-[22px] w-[22px] rounded-full bg-chalk motion-safe:animate-pulse" />
            <div className="space-y-1.5"><div className={`${bar} h-4 w-36`} /><div className={`${bar} h-3 w-20`} /></div>
          </div>
          <div className="border-t border-chalk">
            {Array.from({ length: rows }).map((__, r) => (
              <div key={r} className="flex min-h-[72px] items-center gap-3 border-b border-chalk py-3 last:border-b-0">
                <div className={`${bar} h-4 w-[46px]`} />
                <div className="flex-1 space-y-2"><div className={`${bar} h-4 w-3/4`} /><div className={`${bar} h-4 w-2/3`} /></div>
                <div className="h-[46px] w-[88px] rounded-btn bg-chalk motion-safe:animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const actionClass =
  'mt-4 inline-flex h-11 items-center justify-center rounded-btn border border-pitch px-5 text-[15px] font-bold text-pitch focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';

/** The day has no match at all. The action goes to tomorrow when that makes sense (see HomeScreen). */
export function EmptyDay({ onSeeTomorrow }: { onSeeTomorrow?: () => void }) {
  const t = useT();
  return (
    <div className="px-5 py-14 text-center">
      <p className="text-[16px] text-ink">{t('No matches that day.')}</p>
      {onSeeTomorrow && <button type="button" onClick={onSeeTomorrow} className={actionClass}>{t('See tomorrow')}</button>}
    </div>
  );
}

/** The day has matches, but none for the chosen filter. */
export function EmptyFilter({ onShowAll }: { onShowAll: () => void }) {
  const t = useT();
  return (
    <div className="px-5 py-14 text-center">
      <p className="text-[16px] text-ink">{t('No matches for this filter.')}</p>
      <button type="button" onClick={onShowAll} className={actionClass}>{t('Show all')}</button>
    </div>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="px-5 py-14 text-center">
      <p className="text-[16px] text-ink">{t('We could not load the matches.')}</p>
      <button type="button" onClick={onRetry} className={actionClass}>{t('Try again')}</button>
    </div>
  );
}
