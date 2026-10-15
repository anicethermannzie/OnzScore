import { beforeEach, describe, expect, it } from 'vitest';
import { captureReferralFromUrl, inviteMessage, normaliseReferralCode, readStoredReferral } from './referral';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
  });
});

describe('referral code capture', () => {
  it('normalises codes and rejects junk', () => {
    expect(normaliseReferralCode(' ab3k9q ')).toBe('AB3K9Q');
    expect(normaliseReferralCode('a<b>')).toBeNull();
    expect(normaliseReferralCode('')).toBeNull();
  });

  it('keeps a code from ?ref= for 30 days', () => {
    captureReferralFromUrl('?utm=x&ref=ab3k9q', 1000);
    expect(readStoredReferral(1000 + 29 * 86400000)).toBe('AB3K9Q');
    expect(readStoredReferral(1000 + 31 * 86400000)).toBeNull();
  });

  it('ignores pages without a valid ref', () => {
    captureReferralFromUrl('?ref=<script>', 1000);
    expect(readStoredReferral(1000)).toBeNull();
  });

  it('builds the invite message with the link', () => {
    expect(inviteMessage('https://x/register?ref=AB', 'fr')).toContain('https://x/register?ref=AB');
  });
});
