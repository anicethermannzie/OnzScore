'use strict';

const { resolveRedisPassword, isRedisAuthError } = require('../redisAuth');

// Test-only values; never a real credential.
const NASTY = 'Sp3c!@#%^&*()_+-=[]{}|;:\'",.<>/?~`$x \\ ünï €';
const reader = (map) => (path) => {
  if (!(path in map)) { const e = new Error('ENOENT: secret text must not leak'); e.code = 'ENOENT'; throw e; }
  return map[path];
};

describe('resolveRedisPassword', () => {
  test('returns undefined when nothing is configured outside production', () => {
    expect(resolveRedisPassword({})).toBeUndefined();
    expect(resolveRedisPassword({ REDIS_PASSWORD: '' })).toBeUndefined();
  });

  test('reads REDIS_PASSWORD verbatim, special characters included', () => {
    expect(resolveRedisPassword({ REDIS_PASSWORD: NASTY })).toBe(NASTY);
  });

  test('removes exactly one trailing line feed, from a file and from the environment alike', () => {
    const read = reader({ '/s/p': NASTY, '/s/lf': `${NASTY}\n` });
    expect(resolveRedisPassword({ REDIS_PASSWORD_FILE: '/s/p' }, read)).toBe(NASTY);
    expect(resolveRedisPassword({ REDIS_PASSWORD_FILE: '/s/lf' }, read)).toBe(NASTY);
    expect(resolveRedisPassword({ REDIS_PASSWORD: `${NASTY}\n` })).toBe(NASTY);
  });

  test('keeps internal and leading line breaks and surrounding spaces', () => {
    const read = reader({ '/s/a': 'a\nb', '/s/b': '\nabc', '/s/c': ' abc ' });
    expect(resolveRedisPassword({ REDIS_PASSWORD_FILE: '/s/a' }, read)).toBe('a\nb');
    expect(resolveRedisPassword({ REDIS_PASSWORD_FILE: '/s/b' }, read)).toBe('\nabc');
    expect(resolveRedisPassword({ REDIS_PASSWORD_FILE: '/s/c' }, read)).toBe(' abc ');
  });

  test('empty, newline-only, multi-newline, CRLF and lone-CR secrets are ALL rejected', () => {
    const cases = { empty: '', one: '\n', many: '\n\n\n', crlf: 'abc\r\n', crlfOnly: '\r\n', twoLf: 'abc\n\n', cr: 'abc\r', crlfTwice: 'abc\r\n\r\n' };
    const read = reader(Object.fromEntries(Object.entries(cases).map(([k, v]) => [`/s/${k}`, v])));
    for (const key of Object.keys(cases)) {
      expect(() => resolveRedisPassword({ REDIS_PASSWORD_FILE: `/s/${key}` }, read)).toThrow(/REDIS_PASSWORD_FILE (is empty|must not end with a line break)/);
    }
    for (const value of ['\n', '\n\n', 'abc\n\n', 'abc\r\n', 'abc\r']) {
      expect(() => resolveRedisPassword({ REDIS_PASSWORD: value })).toThrow(/REDIS_PASSWORD (is empty|must not end with a line break)/);
    }
  });

  test('a real Buffer is decoded as strict UTF-8 without newline translation', () => {
    const read = reader({ '/s/buf': Buffer.from(`${NASTY}\n`, 'utf8'), '/s/crlf': Buffer.from('abc\r\n', 'utf8'), '/s/bad': Buffer.from([0x61, 0xff, 0xfe]) });
    expect(resolveRedisPassword({ REDIS_PASSWORD_FILE: '/s/buf' }, read)).toBe(NASTY);
    expect(() => resolveRedisPassword({ REDIS_PASSWORD_FILE: '/s/crlf' }, read)).toThrow(/must not end with a line break/);
    expect(() => resolveRedisPassword({ REDIS_PASSWORD_FILE: '/s/bad' }, read)).toThrow('REDIS_PASSWORD_FILE is not valid UTF-8');
  });

  test('preserves leading BOM bytes and agrees with the notification helper', () => {
    const other = require('../../../../notification-service/src/config/redisAuth');
    for (const suffix of ['', '\n']) {
      const expected = `\uFEFF${NASTY}`;
      const bytes = Buffer.from(`${expected}${suffix}`, 'utf8');
      const env = { REDIS_PASSWORD_FILE: '/synthetic/bom' };
      const password = resolveRedisPassword(env, () => bytes);
      expect(Buffer.from(password, 'utf8').equals(Buffer.from(expected, 'utf8'))).toBe(true);
      expect(password === other.resolveRedisPassword(env, () => bytes)).toBe(true);
      expect(password === resolveRedisPassword({ REDIS_PASSWORD: `${expected}${suffix}` })).toBe(true);
    }
  });

  test('the secret file wins over REDIS_PASSWORD', () => {
    const read = reader({ '/s/p': 'from-file' });
    expect(resolveRedisPassword({ REDIS_PASSWORD_FILE: '/s/p', REDIS_PASSWORD: 'from-env' }, read)).toBe('from-file');
  });

  test('an unreadable secret file is an error that never leaks content', () => {
    expect(() => resolveRedisPassword({ REDIS_PASSWORD_FILE: '/missing' }, reader({}))).toThrow('REDIS_PASSWORD_FILE is set but cannot be read (ENOENT)');
    try { resolveRedisPassword({ REDIS_PASSWORD_FILE: '/missing' }, reader({})); } catch (e) { expect(e.message).not.toMatch(/secret text/); }
  });

  test('production refuses to run without a password', () => {
    for (const NODE_ENV of ['production', 'prod', 'PRODUCTION']) {
      expect(() => resolveRedisPassword({ NODE_ENV })).toThrow(/required in production/);
    }
    expect(resolveRedisPassword({ NODE_ENV: 'production', REDIS_PASSWORD: 'x' })).toBe('x');
  });
});

describe('isRedisAuthError', () => {
  test('recognises missing, wrong and insufficient credentials', () => {
    for (const message of [
      'NOAUTH Authentication required.',
      'WRONGPASS invalid username-password pair or user is disabled.',
      'NOPERM this user has no permissions to run the command',
      'ERR invalid password',
      'ERR AUTH <password> called without any password configured for the default user',
    ]) expect(isRedisAuthError(new Error(message))).toBe(true);
  });

  test('does not misclassify ordinary failures', () => {
    for (const message of ['connect ECONNREFUSED 127.0.0.1:6379', "Stream isn't writeable", 'timeout', '']) {
      expect(isRedisAuthError(new Error(message))).toBe(false);
    }
    expect(isRedisAuthError(null)).toBe(false);
  });
});
