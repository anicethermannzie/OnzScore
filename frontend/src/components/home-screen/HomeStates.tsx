'use client';

import Link from 'next/link';
import { useT } from '@/i18n/LocaleProvider';

const bar = 'rounded-full bg-chalk motion-safe:animate-pulse';

/** Same shape as the hero: a 112px block. */
export function HeroSkeleton() {
  return (
    <div className="px-3.5 pt-3" aria-hidden="true" data-testid="hero-skeleton">
      <div className="h-[112px] rounded-block bg-chalk motion-safe:animate-pulse" />
    </div>
  );
}

/** Same shape as the list: white blocks with a competition header, then a title line, a bar and six pills. */
export function ListSkeleton({ groups = 3, showProbabilities = true }: { groups?: number; showProbabilities?: boolean }) {
  return (
    <div className="space-y-3 px-3.5 pb-2 pt-3" aria-hidden="true" data-testid="list-skeleton">
      {Array.from({ length: groups }).map((_, g) => (
        <div key={g} className="overflow-hidden rounded-card border border-chalk bg-surface">
          <div className="flex min-h-[52px] items-center gap-3 border-b border-chalk px-3">
            <div className="h-[22px] w-[22px] rounded-full bg-chalk motion-safe:animate-pulse" />
            <div className={`${bar} h-4 w-36`} />
          </div>
          <div className="px-3 py-3">
            <div className="flex min-h-[32px] items-center justify-between"><div className={`${bar} h-4 w-3/5`} /><div className={`${bar} h-4 w-11`} /></div>
            {showProbabilities && (
              <>
                <div className="mt-2 h-[26px] rounded-[7px] bg-chalk motion-safe:animate-pulse" />
                <div className="mt-2 grid grid-cols-6 gap-1.5">
                  {Array.from({ length: 6 }).map((__, i) => <div key={i} className="h-11 rounded-[10px] bg-field" />)}
                </div>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

const actionClass =
  'mt-4 inline-flex h-11 items-center justify-center rounded-btn bg-pitch px-5 text-[15px] font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';

function Message({ children, alert = false }: { children: React.ReactNode; alert?: boolean }) {
  return (
    <div role={alert ? 'alert' : undefined} className="mx-3.5 mt-3 rounded-card border border-chalk bg-surface px-5 py-10 text-center">
      {children}
    </div>
  );
}

/** The day has no match at all. The action goes to tomorrow when that makes sense (see HomeScreen). */
export function EmptyDay({ onSeeTomorrow }: { onSeeTomorrow?: () => void }) {
  const t = useT();
  return (
    <Message>
      <p className="text-[16px] text-ink">{t('No matches that day.')}</p>
      {onSeeTomorrow && <button type="button" onClick={onSeeTomorrow} className={actionClass}>{t('See tomorrow')}</button>}
    </Message>
  );
}

/** The day has matches, but none for the chosen filter. */
export function EmptyFilter({ onShowAll }: { onShowAll: () => void }) {
  const t = useT();
  return (
    <Message>
      <p className="text-[16px] text-ink">{t('No matches for this filter.')}</p>
      <button type="button" onClick={onShowAll} className={actionClass}>{t('Show all')}</button>
    </Message>
  );
}

/** The search matches nothing that day. The team may play another day: the team search covers every date. */
export function EmptySearch({ query }: { query: string }) {
  const t = useT();
  return (
    <Message>
      <p className="text-[16px] text-ink">{t('No match that day for "{query}".', { query })}</p>
      <Link href={`/teams?q=${encodeURIComponent(query)}`} className={actionClass}>{t('Search every team')}</Link>
    </Message>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <Message alert>
      <p className="text-[16px] text-ink">{t('We could not load the matches.')}</p>
      <button type="button" onClick={onRetry} className={actionClass}>{t('Try again')}</button>
    </Message>
  );
}
