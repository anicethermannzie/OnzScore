import { describe, expect, it } from 'vitest';
import { differsFromCouponZone, utcOffsetMinutes } from './timeZone';

const SUMMER = new Date('2026-07-01T12:00:00Z');
const WINTER = new Date('2026-12-01T12:00:00Z');

describe('utcOffsetMinutes', () => {
  it('reads offsets, daylight saving included', () => {
    expect(utcOffsetMinutes('Africa/Abidjan', SUMMER)).toBe(0);
    expect(utcOffsetMinutes('America/New_York', SUMMER)).toBe(-240);
    expect(utcOffsetMinutes('America/New_York', WINTER)).toBe(-300);
    expect(utcOffsetMinutes('Europe/Paris', SUMMER)).toBe(120);
  });
});

describe('differsFromCouponZone', () => {
  it('is false for visitors on Abidjan time, true elsewhere', () => {
    expect(differsFromCouponZone('Africa/Abidjan', 'Africa/Abidjan', SUMMER)).toBe(false);
    expect(differsFromCouponZone('Africa/Abidjan', 'Africa/Dakar', SUMMER)).toBe(false);
    expect(differsFromCouponZone('Africa/Abidjan', 'Europe/London', WINTER)).toBe(false);
    expect(differsFromCouponZone('Africa/Abidjan', 'Europe/Paris', SUMMER)).toBe(true);
    expect(differsFromCouponZone('Africa/Abidjan', 'America/New_York', SUMMER)).toBe(true);
  });
});
