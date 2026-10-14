'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { predictionApi } from '@/lib/api';
import { formatRate, hasEnoughSample, parseTrackRecord } from '@/lib/trackRecord';
import type { TrackRecord } from '@/types';
import { useLocale } from '@/i18n/LocaleProvider';

// Replaces the old StatsBar, whose "10,000+ active users" and "85% peak
// accuracy" were typed in by hand. Every figure here is either read live from
// the graded ledger or a count of what the product actually covers.
const LEAGUES_COVERED = 25; // match-service/src/config/leagues.js: 11 club + 14 international
const MARKETS_MODELLED = 18;

export function TrackRecordStrip() {
  const { t, intlLocale } = useLocale();
  const [record, setRecord] = useState<TrackRecord | null>(null);

  useEffect(() => {
    let cancelled = false;
    void predictionApi.trackRecord()
      .then(({ data }) => { if (!cancelled) setRecord(parseTrackRecord(data)); })
      .catch(() => { /* The strip degrades to the static facts below. */ });
    return () => { cancelled = true; };
  }, []);

  const graded = record?.overall.graded ?? null;
  const enough = record ? hasEnoughSample(record.overall, record.min_sample) : false;

  const stats = [
    { value: graded === null ? '—' : graded.toLocaleString(intlLocale), label: t('Predictions graded') },
    { value: enough ? formatRate(record!.overall.accuracy) : t('Building'), label: enough ? t('Measured hit rate') : t('Hit rate · early sample') },
    { value: String(MARKETS_MODELLED), label: t('Markets modelled') },
    { value: String(LEAGUES_COVERED), label: t('Competitions covered') },
  ];

  return (
    <section className="border-b border-border bg-card select-none">
      <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0">
        {stats.map((stat) => (
          <div key={stat.label} className="px-6 py-10 text-center">
            <p className="num text-3xl font-bold tracking-tight text-foreground md:text-4xl">{stat.value}</p>
            <p className="label mt-2">{stat.label}</p>
          </div>
        ))}
      </div>
      <div className="border-t border-border py-3 text-center">
        <Link href="/track-record" className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-label text-primary hover:underline">{t('See every graded pick')} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
      </div>
    </section>
  );
}
