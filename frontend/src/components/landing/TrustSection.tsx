'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, X } from 'lucide-react';
import { predictionApi } from '@/lib/api';
import { parseTrackRecord } from '@/lib/trackRecord';
import { useLocale } from '@/i18n/LocaleProvider';
import { ReliabilityChart } from '@/components/predictions/ReliabilityChart';
import type { TrackRecord } from '@/types';

/**
 * The promise for someone who has seen too many "100 % sure" coupons: what
 * MatchWise will never do, what it does instead, and the live proof.
 */
export function TrustSection() {
  const { t } = useLocale();
  const [record, setRecord] = useState<TrackRecord | null>(null);
  useEffect(() => {
    let alive = true;
    predictionApi.trackRecord().then(({ data }) => { if (alive) setRecord(parseTrackRecord(data)); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const never = [
    t('Promise you a win or sell a “100 % sure” coupon'),
    t('Sell fixed matches'),
    t('Ask you to pay in a WhatsApp or Telegram group'),
    t('Hide the predictions that lost'),
  ];
  const always = [
    t('Every prediction locked at kick-off: we cannot change it afterwards'),
    t('Every result published, wins and losses'),
    t('Honest probabilities: a 65 % pick still loses about 1 time in 3'),
  ];

  return (
    <section className="border-b border-border py-14 md:py-20">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <p className="section-title">{t('Why trust us')}</p>
        <h2 className="mt-3 max-w-3xl font-display text-3xl font-bold tracking-tight md:text-4xl">
          {t('No “100 % sure” coupons here. Honest probabilities, and every result published, even the bad ones.')}
        </h2>
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          <div className="rounded-lg border border-down/30 bg-card p-5">
            <h3 className="font-semibold">{t('What a serious prediction service never does')}</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {never.map((x) => <li key={x} className="flex gap-2"><X className="mt-0.5 h-4 w-4 shrink-0 text-down" aria-hidden="true" />{x}</li>)}
            </ul>
          </div>
          <div className="rounded-lg border border-primary/30 bg-card p-5">
            <h3 className="font-semibold">{t('What MatchWise does')}</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {always.map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />{x}</li>)}
            </ul>
          </div>
          <div className="rounded-lg border border-border bg-card p-5">
            <h3 className="font-semibold">{t('When we say 70 %, how often does it happen?')}</h3>
            <div className="mt-3">
              {record?.calibration && record.calibration.some((b) => b.graded > 0)
                ? <ReliabilityChart buckets={record.calibration} compact />
                : <p className="text-sm text-muted-foreground">{t('The measurement starts with our first graded predictions and is updated after every match.')}</p>}
            </div>
            <Link href="/track-record" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              {t('Check all our results')} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
