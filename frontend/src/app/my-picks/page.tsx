'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, CircleSlash, Clock3, Target, XCircle } from 'lucide-react';
import { myPicksApi } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/i18n/LocaleProvider';
import { formatRate, outcomeLabel } from '@/lib/trackRecord';
import { cn } from '@/lib/utils';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { EmptyState, ErrorState } from '@/components/common/StateMessage';
import type { MyPick, MyPicksResponse } from '@/types';
import { tk } from '@/i18n/translate';

const STATUS = {
  correct: { icon: CheckCircle2, label: tk('Correct'), className: 'text-up' },
  missed: { icon: XCircle, label: tk('Missed'), className: 'text-down' },
  void: { icon: CircleSlash, label: tk('Void'), className: 'text-muted-foreground' },
  pending: { icon: Clock3, label: tk('Pending'), className: 'text-muted-foreground' },
} as const;

function PickRow({ p }: { p: MyPick }) {
  const { t, intlLocale } = useLocale();
  const s = STATUS[p.status];
  const Icon = s.icon;
  const name = (o: MyPick['pick']) => t(outcomeLabel(o, p.home_team, p.away_team));
  const date = new Intl.DateTimeFormat(intlLocale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(p.kickoff));
  return (
    <Link href={`/predictions/${p.fixture_id}`} className="grid gap-2 border-b border-border px-4 py-3 last:border-0 hover:bg-muted/30 md:grid-cols-[110px_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_110px] md:items-center md:gap-4">
      <div className="label">{date}</div>
      <div className="min-w-0"><div className="truncate text-sm font-medium">{p.home_team} <span className="text-muted-foreground">{t('vs')}</span> {p.away_team}</div><div className="label mt-0.5 truncate">{p.league_name}</div></div>
      <div className="text-sm">{t('You')}: <span className="font-medium">{name(p.pick)}</span></div>
      <div className="text-sm text-muted-foreground">{t('Model')}: {name(p.model_pick)}{p.home_goals !== null && p.away_goals !== null ? <span className="num ml-2 text-foreground">{p.home_goals}–{p.away_goals}</span> : null}</div>
      <div className={cn('flex items-center gap-1.5 text-xs font-semibold uppercase tracking-label', s.className)}><Icon className="h-3.5 w-3.5" aria-hidden="true" />{t(s.label)}</div>
    </Link>
  );
}

export default function MyPicksPage() {
  const { t } = useLocale();
  const { isAuthenticated, initialized } = useAuth();
  const [data, setData] = useState<MyPicksResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const retry = useCallback(() => { setLoading(true); setFailed(false); setReload((n) => n + 1); }, []);

  useEffect(() => {
    if (!initialized || !isAuthenticated) return;
    let alive = true;
    void myPicksApi.list()
      .then(({ data: body }) => { if (alive) setData(body as MyPicksResponse); })
      .catch(() => { if (alive) setFailed(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [initialized, isAuthenticated, reload]);

  const s = data?.summary;
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-4 py-6 md:px-6 md:py-8">
        <div className="flex items-center gap-2 label text-primary"><Target className="h-3.5 w-3.5" aria-hidden="true" /> {t('Training mode')}</div>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight md:text-4xl">{t('Test yourself without risking a franc')}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground/80">{t('Make your picks, no money involved. 10 points when you are right, 5 more when you beat the model. After two weeks you will know whether you read matches well.')}</p>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{t('Make your own call on any match before kick-off. Your picks are graded with the same results as the model, so you can see who reads the game better.')}</p>
        <Link href="/my-coupons" className="mt-4 inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/[0.06] px-4 py-2.5 text-sm font-semibold text-primary hover:border-primary">
          {t('Your coupons earn points too: see My coupons')} →
        </Link>

        <div className="mt-8">
          {!initialized ? null : !isAuthenticated ? (
            <EmptyState icon={Target} title={t('Sign in to track your picks')} description={t('Your picks and your hit rate are saved to your account.')} action={<Link href="/login" className="text-sm font-semibold text-primary hover:underline">{t('Log in')}</Link>} />
          ) : loading ? (
            <div className="space-y-3">{[1, 2, 3].map((i) => <LoadingSkeleton key={i} variant="card" />)}</div>
          ) : failed || !data ? (
            <ErrorState title={t('My picks are temporarily unavailable.')} onRetry={retry} />
          ) : data.picks.length === 0 ? (
            <EmptyState icon={Target} title={t('No picks yet')} description={t('Open a match before kick-off and choose an outcome in “My pick”. Each correct pick earns 10 points.')} action={<Link href="/matches" className="text-sm font-semibold text-primary hover:underline">{t('Browse matches')}</Link>} />
          ) : (
            <div className="space-y-6">
              <div className="rounded-lg border border-primary/30 bg-primary/[0.06] p-5">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="label">{t('Your points')}</div>
                    <div className="num mt-1 text-4xl font-bold text-primary">{s!.points ?? 0}</div>
                    {(s!.beat_model ?? 0) > 0 && <div className="mt-1 text-xs text-muted-foreground">{t('You beat the model {n} time(s).', { n: s!.beat_model ?? 0 })}</div>}
                  </div>
                  {s!.last_14_days && s!.last_14_days.graded > 0 && (
                    <p className="max-w-md text-sm">
                      {t('Last 14 days: you were right {you} times out of {n}, the model {model} times out of {n}.', { you: s!.last_14_days.correct, model: s!.last_14_days.model_correct, n: s!.last_14_days.graded })}
                    </p>
                  )}
                </div>
                <p className="mt-3 text-xs text-muted-foreground">{t('Points have no money value: this mode is for learning, not betting.')}</p>
              </div>
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
                <div className="bg-card p-4"><div className="label">{t('Your hit rate')}</div><div className="num mt-2 text-2xl font-semibold">{formatRate(s!.accuracy)}</div><div className="mt-1 text-xs text-muted-foreground">{t('{correct} of {graded} graded picks', { correct: s!.correct, graded: s!.graded })}</div></div>
                <div className="bg-card p-4"><div className="label">{t('Model on the same matches')}</div><div className="num mt-2 text-2xl font-semibold">{formatRate(s!.model_accuracy)}</div><div className="mt-1 text-xs text-muted-foreground">{t('{correct} of {graded} graded picks', { correct: s!.model_correct, graded: s!.graded })}</div></div>
                <div className="bg-card p-4"><div className="label">{t('Awaiting result')}</div><div className="num mt-2 text-2xl font-semibold">{s!.pending}</div></div>
                <div className="bg-card p-4"><div className="label">{t('Total picks')}</div><div className="num mt-2 text-2xl font-semibold">{data.picks.length}</div></div>
              </div>
              <div className="overflow-hidden rounded-lg border border-border bg-card">{data.picks.map((p) => <PickRow key={p.fixture_id} p={p} />)}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
