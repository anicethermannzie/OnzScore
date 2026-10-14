import type { MatchOutcome, RecordSummary, SettledPrediction, TrackRecord } from '@/types';
import { tk } from '@/i18n/translate';

/** Percentage with one decimal, or an em dash when nothing is graded yet. */
export function formatRate(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${(value * 100).toFixed(1)}%`;
}

/**
 * Whether a summary has enough graded picks to be read as a rate. Below the
 * threshold a 3/4 streak would show as "75%" — technically true and badly
 * misleading, so the UI labels it as an early sample instead.
 */
export function hasEnoughSample(summary: Pick<RecordSummary, 'graded'>, minSample: number): boolean {
  return summary.graded >= minSample;
}

/** Accuracy minus the "always pick the home side" hit rate, in points. */
export function edgeOverBaseline(record: TrackRecord): number | null {
  const { accuracy, home_baseline } = record.overall;
  if (accuracy === null || home_baseline === null) return null;
  return Math.round((accuracy - home_baseline) * 1000) / 10;
}

export function outcomeLabel(outcome: MatchOutcome, home: string, away: string): string {
  if (outcome === 'HOME_WIN') return home;
  if (outcome === 'AWAY_WIN') return away;
  return tk('Draw');
}

// Server-written strings rendered through t(): the void reasons and the
// methodology text served by prediction-service (services/track_record.py).
export const SERVER_STRINGS = [
  tk('cancelled'), tk('abandoned'), tk('awarded'), tk('walkover'), tk('postponed'), tk('unresolved'),
  tk('Every match-result (1X2) prediction Matchwise shows before kick-off is saved with its probabilities and locked when the match starts. After the final whistle it is graded against the 90-minute score. Cancelled or abandoned matches are voided, never removed. Accuracy is correct picks divided by graded picks. The Brier score measures how good the probabilities were (0 is perfect; guessing one third each scores 0.667).'),
];

export type SettledStatus = 'correct' | 'missed' | 'void';

export function settledStatus(row: SettledPrediction): SettledStatus {
  if (row.void_reason) return 'void';
  return row.is_correct ? 'correct' : 'missed';
}

/** Defensive parse: the endpoint may answer 503 or an unexpected body. */
export function parseTrackRecord(body: unknown): TrackRecord | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Partial<TrackRecord>;
  if (!record.overall || typeof record.overall.graded !== 'number' || !Array.isArray(record.recent)) return null;
  return record as TrackRecord;
}
