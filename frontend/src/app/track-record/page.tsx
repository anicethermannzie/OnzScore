'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { predictionApi } from '@/lib/api';
import { parseTrackRecord } from '@/lib/trackRecord';
import { logger } from '@/lib/logger';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { ErrorState } from '@/components/common/StateMessage';
import { TrackRecordView } from '@/components/predictions/TrackRecordView';
import type { TrackRecord } from '@/types';
import { useT } from '@/i18n/LocaleProvider';

export default function TrackRecordPage() {
  const t = useT();
  const [record, setRecord] = useState<TrackRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const retry = useCallback(() => { setLoading(true); setHasError(false); setReloadToken((n) => n + 1); }, []);

  useEffect(() => {
    let cancelled = false;
    void predictionApi.trackRecord()
      .then(({ data }) => {
        if (cancelled) return;
        const parsed = parseTrackRecord(data);
        setRecord(parsed);
        setHasError(parsed === null);
      })
      .catch((err) => {
        if (cancelled) return;
        logger.error('Failed to load track record', err);
        setRecord(null);
        setHasError(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadToken]);

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <div className="flex items-center gap-2 label text-primary"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> {t('Measured, not claimed')}</div>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight md:text-4xl">{t('Track record')}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{t('Every match-result prediction we show is locked at kick-off and graded against the final score. Wins, misses and voided matches all stay on the record.')}</p>
          </div>
          <Link href="/predictions" className="inline-flex h-10 items-center gap-2 self-start rounded border border-border px-4 font-mono text-xs uppercase tracking-label hover:border-primary hover:text-primary lg:self-auto">{t("Today's predictions")} <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        </div>

        <div className="mt-8">
          {loading ? (
            <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <LoadingSkeleton key={i} variant="card" />)}</div>
          ) : hasError || !record ? (
            <ErrorState title={t('The track record is unavailable')} detail={t("We couldn't reach the results ledger. Nothing is estimated in its place — try again shortly.")} onRetry={retry} />
          ) : (
            <TrackRecordView record={record} />
          )}
        </div>

        <p className="mt-8 label text-muted-foreground">{t("Past results don't predict future ones. Statistical analysis only — no prediction is guaranteed.")}</p>
      </div>
    </div>
  );
}
