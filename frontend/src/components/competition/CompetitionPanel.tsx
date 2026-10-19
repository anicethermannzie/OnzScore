'use client';

import { useState } from 'react';
import { GitBranch, Table2 } from 'lucide-react';
import { StandingsTables } from '@/components/competition/StandingsTables';
import { KnockoutBracket } from '@/components/competition/KnockoutBracket';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { EmptyState, ErrorState } from '@/components/common/StateMessage';
import { useLocale } from '@/i18n/LocaleProvider';
import { cn } from '@/lib/utils';
import type { Competition } from '@/types';

type View = 'table' | 'knockout';

/** Tables and, for cup formats, the knockout bracket of the current season. */
export function CompetitionPanel({ data, loading, failed, onRetry }: {
  data: Competition | null; loading: boolean; failed: boolean; onRetry: () => void;
}) {
  const { t } = useLocale();
  const hasKnockout = (data?.knockout?.length ?? 0) > 0;
  const hasTables = (data?.standings?.some((g) => g.length > 0)) ?? false;
  // Once the knockout phase has started, it is what people come to see.
  const [chosen, setChosen] = useState<View | null>(null);
  const view: View = chosen ?? (hasKnockout ? 'knockout' : 'table');

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          {view === 'table' ? <Table2 className="h-4 w-4 text-primary" /> : <GitBranch className="h-4 w-4 text-primary" />}
          <h2 className="font-display text-lg font-semibold">{view === 'table' ? t('Standings') : t('Knockout stage')}</h2>
        </div>
        {hasKnockout && hasTables && (
          <div className="flex rounded-md border border-border p-0.5 text-xs" role="tablist" aria-label={t('Competition view')}>
            {(['table', 'knockout'] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setChosen(v)}
                className={cn('rounded px-3 py-1.5 font-medium transition-colors', view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
                {v === 'table' ? t('Table') : t('Knockout')}
              </button>
            ))}
          </div>
        )}
      </div>
      {loading ? (
        <div className="space-y-2 p-4">{[1, 2, 3, 4, 5].map((i) => <LoadingSkeleton key={i} variant="card" />)}</div>
      ) : failed || !data ? (
        <div className="p-5"><ErrorState title={t('Standings unavailable')} detail={t('We could not reach the standings feed. Your other league data is unaffected.')} onRetry={onRetry} /></div>
      ) : view === 'knockout' && data.knockout ? (
        <KnockoutBracket rounds={data.knockout} />
      ) : hasTables && data.standings ? (
        <div className="py-2"><StandingsTables groups={data.standings.filter((g) => g.length > 0)} leagueId={data.league.id} /></div>
      ) : (
        <EmptyState title={t('No standings published')} description={t('The provider has not returned a table for this season yet.')} />
      )}
    </section>
  );
}
