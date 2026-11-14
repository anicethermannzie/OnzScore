import { afterEach, describe, expect, it, vi } from 'vitest';
import { CodeError, toCodeError } from './codeError';
import { sessionNotice } from './sessionNotice';
import { deviceKind, isActiveNow } from '@/components/profile/devices';
import { fr } from '@/i18n/fr';

const axiosFailure = (data: unknown) => ({ response: { data } });

describe('toCodeError', () => {
  it('keeps what the server says about attempts and waiting', () => {
    const wrong = toCodeError(axiosFailure({ code: 'invalid_code', error: 'Incorrect code.', attemptsLeft: 2 }));
    expect(wrong).toBeInstanceOf(CodeError);
    expect(wrong).toMatchObject({ kind: 'invalid_code', attemptsLeft: 2 });
    expect(toCodeError(axiosFailure({ code: 'resend_too_soon', retryAfter: 33 }))).toMatchObject({ kind: 'resend_too_soon', retryAfter: 33 });
  });

  it.each(['expired_code', 'too_many_attempts', 'invalid_challenge', 'too_many_sends', 'too_many_codes', 'email_unavailable'])('%s', (code) => {
    expect(toCodeError(axiosFailure({ code })).kind).toBe(code);
  });

  it('an unknown code, no response or nothing at all becomes "unknown"', () => {
    expect(toCodeError(axiosFailure({ code: 'something_new' })).kind).toBe('unknown');
    expect(toCodeError(new Error('Network Error')).kind).toBe('unknown');
    expect(toCodeError(null).kind).toBe('unknown');
  });
});

describe('the "opened on another device" notice', () => {
  const memory = new Map<string, string>();
  const storage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => { memory.set(k, v); },
    removeItem: (k: string) => { memory.delete(k); },
  };
  afterEach(() => { memory.clear(); vi.unstubAllGlobals(); });

  it('is remembered across the redirect and shown only once', () => {
    vi.stubGlobal('sessionStorage', storage);
    expect(sessionNotice.peek()).toBeNull();
    sessionNotice.set('replaced');
    expect(sessionNotice.peek()).toBe('replaced');
    expect(sessionNotice.take()).toBe('replaced');
    expect(sessionNotice.take()).toBeNull(); // gone: the next visit to the sign-in page is clean
  });

  it('never throws when storage is blocked', () => {
    vi.stubGlobal('sessionStorage', { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } });
    expect(() => sessionNotice.set('replaced')).not.toThrow();
    expect(sessionNotice.peek()).toBeNull();
    expect(sessionNotice.take()).toBeNull();
  });
});

describe('connected devices', () => {
  it.each([
    ['iPhone · Safari', 'phone'], ['Android · Chrome', 'phone'], ['iPad · Safari', 'tablet'],
    ['Windows · Edge', 'computer'], ['Mac · Firefox', 'computer'], ['Linux · Chrome', 'computer'],
    [null, 'unknown'], ['', 'unknown'], ['Smart TV', 'unknown'],
  ])('%s is a %s', (label, kind) => expect(deviceKind(label)).toBe(kind));

  it('a device is active now within two minutes', () => {
    const now = Date.parse('2026-11-13T12:00:00Z');
    expect(isActiveNow('2026-11-13T11:59:00Z', now)).toBe(true);
    expect(isActiveNow('2026-11-13T11:50:00Z', now)).toBe(false);
  });
});

describe('French wording', () => {
  it('has the message shown after a third sign-in, word for word', () => {
    expect(fr['Your account was opened on another device.']).toBe('Votre compte a été ouvert sur un autre appareil.');
  });
  it('keeps the {n} and {email} placeholders in the translated sentences', () => {
    expect(fr['Incorrect code. {n} tries left.']).toContain('{n}');
    expect(fr['We sent a 6-digit code to {email} to verify your address. It is valid for 15 minutes.']).toContain('{email}');
    expect(fr['Your account can be open on {n} devices at once. A new sign-in beyond that signs the oldest device out.']).toContain('{n}');
  });
});
