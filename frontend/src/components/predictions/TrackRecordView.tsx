'use client';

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

const CONFIDENCE_LABEL: Record<ConfidenceRecord['confidence'], string> = {
  high: 'High confidence',
  medium: 'Medium confidence',
  low: 'Low confidence',
};

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });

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
  const hit = row.accuracy ?? 0;
  const said = row.avg_predicted_prob ?? 0;
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 border-b border-border px-4 py-4 last:border-0 md:grid-cols-[180px_1fr_150px]">
      <div>
        <div className="text-sm font-semibold">{CONFIDENCE_LABEL[row.confidence]}</div>
        <div className="label mt-1">{row.correct}/{row.graded} correct{row.graded < minSample ? ' · early' : ''}</div>
      </div>
      <div className="col-span-2 space-y-1.5 md:col-span-1 md:row-start-1 md:col-start-2">
        <div className="relative h-2 overflow-hidden bg-muted" role="img" aria-label={`Hit ${formatRate(row.accuracy)}, model average ${formatRate(row.avg_predicted_prob)}`}>
          <span className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${hit * 100}%` }} />
          <span className="absolute inset-y-[-2px] w-0.5 bg-foreground" style={{ left: `calc(${said * 100}% - 1px)` }} />
        </div>
        <div className="flex justify-between num text-[10px] text-muted-foreground"><span>Hit {formatRate(row.accuracy)}</span><span>Model said {formatRate(row.avg_predicted_prob)}</span></div>
      </div>
      <div className="num text-right text-lg font-semibold md:row-start-1 md:col-start-3">{formatRate(row.accuracy)}</div>
    </div>
  );
}

function LeagueRow({ row }: { row: LeagueRecord }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 last:border-0">
      <div className="min-w-0"><div className="truncate text-sm font-medium">{row.league_name || `League ${row.league_id}`}</div><div className="label mt-0.5">{row.correct}/{row.graded} correct</div></div>
      <div className="num text-base font-semibold">{formatRate(row.accuracy)}</div>
    </div>
  );
}

const STATUS_STYLE = {
  correct: { icon: CheckCircle2, text: 'Correct', className: 'text-up' },
  missed: { icon: XCircle, text: 'Missed', className: 'text-down' },
  void: { icon: CircleSlash, text: 'Void', className: 'text-muted-foreground' },
} as const;

function SettledRow({ row }: { row: SettledPrediction }) {
  const status = settledStatus(row);
  const { icon: Icon, text, className } = STATUS_STYLE[status];
  const score = row.home_goals !== null && row.away_goals !== null ? `${row.home_goals}–${row.away_goals}` : '—';
  return (
    <article className="grid gap-2 border-b border-border px-4 py-3 last:border-0 md:grid-cols-[70px_minmax(0,1.4fr)_minmax(0,1fr)_70px_110px] md:items-center md:gap-4">
      <div className="label">{dateFmt.format(new Date(row.kickoff))}</div>
      <div className="min-w-0"><div className="truncate text-sm font-medium">{row.home_team} <span className="text-muted-foreground">v</span> {row.away_team}</div><div className="label mt-0.5 truncate">{row.league_name}</div></div>
      <div className="text-sm">Pick: <span className="font-medium">{outcomeLabel(row.predicted, row.home_team, row.away_team)}</span> <span className="num text-xs text-muted-foreground">{formatRate(row.predicted_prob)}</span></div>
      <div className="num text-sm">{score}</div>
      <div className={cn('flex items-center gap-1.5 text-xs font-semibold uppercase tracking-label', className)}>
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />{text}{status === 'void' && row.void_reason ? <span className="font-normal normal-case tracking-normal text-muted-foreground">· {row.void_reason}</span> : null}
      </div>
    </article>
  );
}

export function TrackRecordView({ record }: { record: TrackRecord }) {
  const { overall, last_30_days: recent30, min_sample: minSample } = record;
  const enough = hasEnoughSample(overall, minSample);
  const edge = edgeOverBaseline(record);

  return (
    <div className="space-y-8">
      {!enough && (
        <div className="flex gap-3 rounded-lg border border-hold/40 bg-hold-soft p-4 text-sm leading-6">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-hold" aria-hidden="true" />
          <p><span className="font-semibold">Early sample.</span> {overall.graded} of the {minSample} graded predictions needed before the hit rate means much. The numbers below are real, but too few to judge the model yet.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
        <Stat label="Hit rate · all time" value={formatRate(overall.accuracy)} note={`${overall.correct} of ${overall.graded} graded picks`} />
        <Stat label="Hit rate · 30 days" value={formatRate(recent30.accuracy)} note={`${recent30.graded} graded picks`} />
        <Stat
          label="Vs. always picking home"
          value={edge === null ? '—' : `${edge > 0 ? '+' : ''}${edge.toFixed(1)} pts`}
          note={overall.home_baseline === null ? 'Needs graded picks' : `Home sides won ${formatRate(overall.home_baseline)}`}
          tone={edge === null || !enough ? undefined : edge >= 0 ? 'up' : 'down'}
        />
        <Stat label="Brier score" value={overall.brier === null ? '—' : overall.brier.toFixed(3)} note="Lower is better · 0.667 = coin-flip guessing" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section>
          <h2 className="section-title">By confidence</h2>
          <p className="mt-2 text-sm text-muted-foreground">Bar: how often each band was right. Tick: the probability the model gave its pick on average.</p>
          <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card">
            {record.by_confidence.length ? record.by_confidence.map((row) => <CalibrationRow key={row.confidence} row={row} minSample={minSample} />) : <p className="p-4 text-sm text-muted-foreground">No graded picks yet.</p>}
          </div>
        </section>
        <section>
          <h2 className="section-title">By competition</h2>
          <p className="mt-2 text-sm text-muted-foreground">Competitions with at least 5 graded picks.</p>
          <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card">
            {record.by_league.length ? record.by_league.map((row) => <LeagueRow key={row.league_id} row={row} />) : <p className="p-4 text-sm text-muted-foreground">Not enough graded picks per competition yet.</p>}
          </div>
        </section>
      </div>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="section-title">Latest results</h2>
          <span className="label">{overall.pending} awaiting result · {overall.voided} void</span>
        </div>
        <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card">
          {record.recent.length ? record.recent.map((row) => <SettledRow key={row.fixture_id} row={row} />) : <p className="p-4 text-sm text-muted-foreground">Results appear here after the final whistle of the first recorded matches.</p>}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="section-title">How this is measured</h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">{record.methodology}</p>
        <p className="mt-3 label">Model {record.model_version} · updated {new Date(record.generated_at).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' })} UTC</p>
      </section>
    </div>
  );
}
