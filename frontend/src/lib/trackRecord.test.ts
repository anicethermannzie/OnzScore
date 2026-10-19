import { describe, expect, it } from 'vitest';
import { edgeOverBaseline, formatRate, hasEnoughSample, outcomeLabel, parseTrackRecord, settledStatus } from './trackRecord';
import type { SettledPrediction, TrackRecord } from '@/types';

const record = (overall: Partial<TrackRecord['overall']>): TrackRecord => ({
  model_version: 'v1', generated_at: '2026-10-14T00:00:00Z', min_sample: 30,
  overall: { graded: 40, correct: 22, accuracy: 0.55, brier: 0.6, pending: 3, voided: 1, home_baseline: 0.45, since: null, ...overall },
  last_30_days: { graded: 0, correct: 0, accuracy: null, brier: null },
  by_confidence: [], by_league: [], recent: [], methodology: '',
});

const row = (r: Partial<SettledPrediction>): SettledPrediction => ({
  fixture_id: 1, league_name: 'L', home_team: 'H', away_team: 'A', kickoff: '2026-10-01T15:00:00Z',
  predicted: 'HOME_WIN', confidence: 'high', predicted_prob: 0.6, actual: 'HOME_WIN',
  home_goals: 1, away_goals: 0, is_correct: true, void_reason: null, ...r,
});

describe('track record helpers', () => {
  it('shows a dash, not 0%, when nothing is graded', () => {
    expect(formatRate(null)).toBe('—');
    expect(formatRate(0)).toBe('0.0%');
    expect(formatRate(0.5556)).toBe('55.6%');
  });

  it('requires the minimum sample before a rate is headline-worthy', () => {
    expect(hasEnoughSample({ graded: 29 }, 30)).toBe(false);
    expect(hasEnoughSample({ graded: 30 }, 30)).toBe(true);
  });

  it('compares accuracy with the always-home baseline', () => {
    expect(edgeOverBaseline(record({}))).toBe(10);
    expect(edgeOverBaseline(record({ accuracy: 0.4 }))).toBe(-5);
    expect(edgeOverBaseline(record({ accuracy: null }))).toBeNull();
  });

  it('names the picked side', () => {
    expect(outcomeLabel('HOME_WIN', 'Asec', 'Africa')).toBe('Asec');
    expect(outcomeLabel('AWAY_WIN', 'Asec', 'Africa')).toBe('Africa');
    expect(outcomeLabel('DRAW', 'Asec', 'Africa')).toBe('Draw');
  });

  it('classifies settled rows, void first', () => {
    expect(settledStatus(row({}))).toBe('correct');
    expect(settledStatus(row({ is_correct: false }))).toBe('missed');
    expect(settledStatus(row({ is_correct: null, actual: null, void_reason: 'cancelled' }))).toBe('void');
  });

  it('rejects bodies that are not a track record', () => {
    expect(parseTrackRecord(null)).toBeNull();
    expect(parseTrackRecord({ detail: 'Track record is temporarily unavailable.' })).toBeNull();
    expect(parseTrackRecord(record({}))?.overall.graded).toBe(40);
  });
});
