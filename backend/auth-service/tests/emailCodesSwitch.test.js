'use strict';

process.env.NODE_ENV = 'test';

const logger = require('../src/utils/logger');
const { emailCodesEnabled, logEmailCodesState } = require('../src/config/features');

describe('ACCOUNT_EMAIL_CODES_ENABLED', () => {
  test('is off when absent, empty, or anything but the word true', () => {
    for (const value of [undefined, '', ' ', 'false', 'FALSE', '0', '1', 'yes', 'on', 'enabled', 'truee', 'tru']) {
      expect(emailCodesEnabled({ ACCOUNT_EMAIL_CODES_ENABLED: value })).toBe(false);
    }
    expect(emailCodesEnabled({})).toBe(false);
  });

  test('is on only for true, in any case, with surrounding spaces ignored', () => {
    for (const value of ['true', 'TRUE', 'True', ' true ']) {
      expect(emailCodesEnabled({ ACCOUNT_EMAIL_CODES_ENABLED: value })).toBe(true);
    }
  });

  test('reads process.env at call time, so a restart with another value changes the mode', () => {
    const before = process.env.ACCOUNT_EMAIL_CODES_ENABLED;
    process.env.ACCOUNT_EMAIL_CODES_ENABLED = 'true';
    expect(emailCodesEnabled()).toBe(true);
    process.env.ACCOUNT_EMAIL_CODES_ENABLED = 'false';
    expect(emailCodesEnabled()).toBe(false);
    if (before === undefined) delete process.env.ACCOUNT_EMAIL_CODES_ENABLED;
    else process.env.ACCOUNT_EMAIL_CODES_ENABLED = before;
  });
});

describe('boot log', () => {
  beforeEach(() => {
    jest.spyOn(logger, 'info').mockImplementation(() => {});
    jest.spyOn(logger, 'warn').mockImplementation(() => {});
    jest.spyOn(logger, 'error').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  test('says the mode and stays quiet when off', () => {
    logEmailCodesState({ NODE_ENV: 'production' });
    expect(logger.info).toHaveBeenCalledWith('Account e-mail codes', { enabled: false });
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  test('warns about a value that looks like a typo, and treats it as off', () => {
    logEmailCodesState({ NODE_ENV: 'production', ACCOUNT_EMAIL_CODES_ENABLED: 'yes' });
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('unexpected value'), { value: 'yes' });
    expect(logger.info).toHaveBeenCalledWith('Account e-mail codes', { enabled: false });
  });

  test('logs an error when on in production without e-mail configured (the lock-out case)', () => {
    logEmailCodesState({ NODE_ENV: 'production', ACCOUNT_EMAIL_CODES_ENABLED: 'true' });
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('REQUIRED'), { missing: ['AWS_REGION', 'EMAIL_FROM'] });
    expect(logger.info).toHaveBeenCalledWith('Account e-mail codes', { enabled: true });
  });

  test('no error when on with e-mail configured', () => {
    logEmailCodesState({ NODE_ENV: 'production', ACCOUNT_EMAIL_CODES_ENABLED: 'true', AWS_REGION: 'eu-west-1', EMAIL_FROM: 'noreply@example.com' });
    expect(logger.error).not.toHaveBeenCalled();
  });
});
