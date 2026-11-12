import { describe, expect, it } from 'vitest';
import { formatBudget, isCalm } from './wellbeingStore';

const base = { monthlyBudget: null, currency: 'XOF' as const, spentThisMonth: 0, usedRatio: null, entries: [] };

describe('isCalm', () => {
  it('is true only while the pause runs', () => {
    const now = Date.parse('2026-10-17T12:00:00Z');
    expect(isCalm(null, now)).toBe(false);
    expect(isCalm({ ...base, calmUntil: null }, now)).toBe(false);
    expect(isCalm({ ...base, calmUntil: '2026-10-18T12:00:00Z' }, now)).toBe(true);
    expect(isCalm({ ...base, calmUntil: '2026-10-16T12:00:00Z' }, now)).toBe(false);
  });
});

describe('formatBudget', () => {
  it('shows whole units in the budget currency', () => {
    expect(formatBudget(150, 'USD', 'en-US')).toBe('$150');
    expect(formatBudget(150, 'USD', 'fr-FR')).toMatch(/150\s\$/);
    expect(formatBudget(150, 'USD', 'fr-FR')).not.toContain('$US');
    expect(formatBudget(15000, 'XOF', 'fr-FR')).toMatch(/15\s?000\sF\s?CFA/);
  });
});
