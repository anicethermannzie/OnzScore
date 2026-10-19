'use client';

import { ReliabilityChart } from '@/components/predictions/ReliabilityChart';
import { CheckCircle2, CircleSlash, Info, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  edgeOverBaseline,
  formatRate,
  hasEnoughSample,
  outcomeLabel,
  settledStatus,
} from '@/lib/trackRecord';
import type { ConfidenceRecord, LeagueRecord, SettledPrediction, TrackRecord } from '@/types';
import { useLocale, useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';

const CONFIDENCE_LABEL: Record<ConfidenceRecord['confidence'], string> = {
  high: tk('High confidence'),
  medium: tk('Medium confidence'),
  low: tk('Low confidence'),
};

const formatDay = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(new Date(iso));

function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: 'up' | 'down' }) {
  return (
    <div className="bg-card p-4 md:p-5">
      <div className="label">{label}</div>
      <div className={cn('num mt-2 text-2xl font-semibold md:text-3xl', tone === 'up' && 'text-up', tone === 'down' && 'text-down')}>{value}</div>
      {note && <div className="mt-1 text-xs leading-5 text-muted-foreground">{note}</div>}
    </div>
  );
}

/** Hit rate next to what the model claimed: a calibrated model keeps them close. */
function CalibrationRow({ row, minSample }: { row: ConfidenceRecord; minSample: number }) {
  const t = useT();
  const hit = row.accuracy ?? 0;
  const said = row.avg_predicted_prob ?? 0;
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 border-b border-border px-4 py-4 last:border-0 md:grid-cols-[180px_1fr_150px]">
      <div>
        <div className="text-sm font-semibold">{t(CONFIDENCE_LABEL[row.confidence])}</div>
        <div className="label mt-1">{t('{correct}/{graded} correct', { correct: row.correct, graded: row.graded })}{row.graded < minSample ? ` · ${t('early')}` : ''}</div>
      </div>
      <div className="col-span-2 space-y-1.5 md:col-span-1 md:row-start-1 md:col-start-2">
        <div className="relative h-2 overflow-hidden bg-muted" role="img" aria-label={t('Hit {hit}, model average {avg}', { hit: formatRate(row.accuracy), avg: formatRate(row.avg_predicted_prob) })}>
          <span className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${hit * 100}%` }} />
          <span className="absolute inset-y-[-2px] w-0.5 bg-foreground" style={{ left: `calc(${said * 100}% - 1px)` }} />
        </div>
        <div className="flex justify-between num text-[10px] text-muted-foreground"><span>{t('Hit')} {formatRate(row.accuracy)}</span><span>{t('Model said')} {formatRate(row.avg_predicted_prob)}</span></div>
      </div>
      <div className="num text-right text-lg font-semibold md:row-start-1 md:col-start-3">{formatRate(row.accuracy)}</div>
    </div>
  );
}

function LeagueRow({ row }: { row: LeagueRecord }) {
  const t = useT();
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 last:border-0">
      <div className="min-w-0"><div className="truncate text-sm font-medium">{row.league_name || `${t('League')} ${row.league_id}`}</div><div className="label mt-0.5">{t('{correct}/{graded} correct', { correct: row.correct, graded: row.graded })}</div></div>
      <div className="num text-base font-semibold">{formatRate(row.accuracy)}</div>
    </div>
  );
}

const STATUS_STYLE = {
  correct: { icon: CheckCircle2, text: tk('Correct'), className: 'text-up' },
  missed: { icon: XCircle, text: tk('Missed'), className: 'text-down' },
  void: { icon: CircleSlash, text: tk('Void'), className: 'text-muted-foreground' },
} as const;

function SettledRow({ row }: { row: SettledPrediction }) {
  const { t, intlLocale } = useLocale();
  const status = settledStatus(row);
  const { icon: Icon, text, className } = STATUS_STYLE[status];
  const score = row.home_goals !== null && row.away_goals !== null ? `${row.home_goals}–${row.away_goals}` : '—';
  return (
    <article className="grid gap-2 border-b border-border px-4 py-3 last:border-0 md:grid-cols-[70px_minmax(0,1.4fr)_minmax(0,1fr)_70px_110px] md:items-center md:gap-4">
      <div className="label">{formatDay(row.kickoff, intlLocale)}</div>
      <div className="min-w-0"><div className="truncate text-sm font-medium">{row.home_team} <span className="text-muted-foreground">v</span> {row.away_team}</div><div className="label mt-0.5 truncate">{row.league_name}</div></div>
      <div className="text-sm">{t('Pick')}: <span className="font-medium">{t(outcomeLabel(row.predicted, row.home_team, row.away_team))}</span> <span className="num text-xs text-muted-foreground">{formatRate(row.predicted_prob)}</span></div>
      <div className="num text-sm">{score}</div>
      <div className={cn('flex items-center gap-1.5 text-xs font-semibold uppercase tracking-label', className)}>
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />{t(text)}{status === 'void' && row.void_reason ? <span className="font-normal normal-case tracking-normal text-muted-foreground">· {t(row.void_reason)}</span> : null}
      </div>
    </article>
  );
}

export function TrackRecordView({ record }: { record: TrackRecord }) {
  const { t, intlLocale } = useLocale();
  const { overall, last_30_days: recent30, min_sample: minSample } = record;
  const enough = hasEnoughSample(overall, minSample);
  const edge = edgeOverBaseline(record);

  return (
    <div className="space-y-8">
      {!enough && (
        <div className="flex gap-3 rounded-lg border border-hold/40 bg-hold-soft p-4 text-sm leading-6">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-hold" aria-hidden="true" />
          <p><span className="font-semibold">{t('Early sample.')}</span> {t('{graded} of the {min} graded predictions needed before the hit rate means much. The numbers below are real, but too few to judge the model yet.', { graded: overall.graded, min: minSample })}</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
        <Stat label={t('Hit rate · all time')} value={formatRate(overall.accuracy)} note={t('{correct} of {graded} graded picks', { correct: overall.correct, graded: overall.graded })} />
        <Stat label={t('Hit rate · 30 days')} value={formatRate(recent30.accuracy)} note={t('{graded} graded picks', { graded: recent30.graded })} />
        <Stat
          label={t('Vs. always picking home')}
          value={edge === null ? '—' : `${edge > 0 ? '+' : ''}${edge.toFixed(1)} ${t('pts')}`}
          note={overall.home_baseline === null ? t('Needs graded picks') : t('Home sides won {rate}', { rate: formatRate(overall.home_baseline) })}
          tone={edge === null || !enough ? undefined : edge >= 0 ? 'up' : 'down'}
        />
        <Stat label={t('Brier score')} value={overall.brier === null ? '—' : overall.brier.toFixed(3)} note={t('Lower is better · 0.667 = coin-flip guessing')} />
      </div>

      {record.calibration && record.calibration.some((b) => b.graded > 0) && (
        <section className="rounded-lg border border-border bg-card p-5">
          <h2 className="section-title">{t('When we say 70 %, how often does it happen?')}</h2>
          <p className="mt-2 mb-4 text-sm text-muted-foreground">{t('Every graded prediction, grouped by the probability we announced before kick-off.')}</p>
          <ReliabilityChart buckets={record.calibration} />
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section>
          <h2 className="section-title">{t('By confidence')}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{t('Bar: how often each band was right. Tick: the probability the model gave its pick on average.')}</p>
          <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card">
            {record.by_confidence.length ? record.by_confidence.map((row) => <CalibrationRow key={row.confidence} row={row} minSample={minSample} />) : <p className="p-4 text-sm text-muted-foreground">{t('No graded picks yet.')}</p>}
          </div>
        </section>
        <section>
          <h2 className="section-title">{t('By competition')}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{t('Competitions with at least 5 graded picks.')}</p>
          <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card">
            {record.by_league.length ? record.by_league.map((row) => <LeagueRow key={row.league_id} row={row} />) : <p className="p-4 text-sm text-muted-foreground">{t('Not enough graded picks per competition yet.')}</p>}
          </div>
        </section>
      </div>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="section-title">{t('Latest results')}</h2>
          <span className="label">{t('{pending} awaiting result · {voided} void', { pending: overall.pending, voided: overall.voided })}</span>
        </div>
        <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card">
          {record.recent.length ? record.recent.map((row) => <SettledRow key={row.fixture_id} row={row} />) : <p className="p-4 text-sm text-muted-foreground">{t('Results appear here after the final whistle of the first recorded matches.')}</p>}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="section-title">{t('How this is measured')}</h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">{t(record.methodology)}</p>
        <p className="mt-3 label">{t('Model')} {record.model_version} · {t('updated')} {new Date(record.generated_at).toLocaleString(intlLocale, { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' })} UTC</p>
      </section>
    </div>
  );
}
