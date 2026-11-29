/**
 * Account security, the parts that need no database: the code and its hash, the device label, the
 * cookie, the e-mail module (logging rules, error explanations, languages) and how the controllers
 * react when an e-mail cannot be sent.
 */

process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET
  || '28b6d04f91ac735e8f302d67a9be145c03e7f692b1d854a60c9e23f7d58a104b';

const mockSesSend = jest.fn();
jest.mock('../src/config/email', () => ({
  getSesClient: () => ({ send: (...args) => mockSesSend(...args) }),
  getSenderEmail: () => 'no-reply@onzscore.test',
  warnIfUnconfigured: jest.fn(),
}));
jest.mock('../src/utils/logger');

const logger = require('../src/utils/logger');
const otp = require('../src/utils/otp');
const { deviceLabel } = require('../src/utils/deviceLabel');
const deviceCookie = require('../src/utils/deviceCookie');
const { maskEmail, recipientTag, stripAddresses } = require('../src/utils/emailAddress');
const { render } = require('../src/services/emailTemplates');
const mailer = require('../src/services/mailer');

const ORIGINAL_ENV = process.env.NODE_ENV;
afterEach(() => { process.env.NODE_ENV = ORIGINAL_ENV; jest.clearAllMocks(); });

describe('the code', () => {
  test('is always 6 digits, zero-padded, and not predictable', () => {
    const seen = new Set();
    for (let i = 0; i < 2000; i += 1) {
      const code = otp.generateCode();
      expect(code).toMatch(/^\d{6}$/);
      seen.add(code);
    }
    expect(seen.size).toBeGreaterThan(1900); // random, not a counter
  });

  test('has the agreed limits', () => {
    expect(otp.CODE_TTL_MINUTES).toBe(15);
    expect(otp.MAX_ATTEMPTS).toBe(5);
    expect(otp.RESEND_SECONDS).toBe(60);
  });

  test('is stored as a keyed hash that depends on the request, the purpose and the secret', () => {
    const hash = otp.hashCode('req-1', 'verify_email', '123456');
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain('123456');
    expect(otp.hashCode('req-1', 'verify_email', '123456')).toBe(hash);
    expect(otp.hashCode('req-2', 'verify_email', '123456')).not.toBe(hash);
    expect(otp.hashCode('req-1', 'new_device', '123456')).not.toBe(hash);
    expect(otp.hashCode('req-1', 'verify_email', '654321')).not.toBe(hash);

    const saved = process.env.JWT_REFRESH_SECRET;
    process.env.JWT_REFRESH_SECRET = 'another-secret-another-secret-another-secret';
    expect(otp.hashCode('req-1', 'verify_email', '123456')).not.toBe(hash); // a leaked table alone is not enough
    process.env.JWT_REFRESH_SECRET = saved;
  });

  test('hash comparison is exact and tolerates garbage', () => {
    const hash = otp.hashCode('x', 'verify_email', '000000');
    expect(otp.hashesMatch(hash, hash)).toBe(true);
    expect(otp.hashesMatch(hash, otp.hashCode('x', 'verify_email', '000001'))).toBe(false);
    expect(otp.hashesMatch(hash, 'short')).toBe(false);
    expect(otp.hashesMatch(undefined, hash)).toBe(false);
  });
});

describe('device label', () => {
  test.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', 'iPhone · Safari'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36', 'Windows · Chrome'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0', 'Windows · Edge'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', 'Mac · Safari'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0', 'Linux · Firefox'],
    ['Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36', 'Android · Chrome'],
    ['Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36', 'Android · Samsung Internet'],
    ['Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1', 'iPad · Chrome'],
  ])('%s', (ua, label) => expect(deviceLabel(ua)).toBe(label));

  test('is null for nothing recognisable and never stores the raw header', () => {
    expect(deviceLabel('')).toBeNull();
    expect(deviceLabel(undefined)).toBeNull();
    expect(deviceLabel('curl/8.0')).toBeNull();
    expect(deviceLabel('x'.repeat(5000))).toBeNull();
  });
});

describe('remember-this-device cookie', () => {
  test('is HttpOnly, Secure, SameSite=Strict, for 30 days', () => {
    process.env.NODE_ENV = 'production';
    const res = { cookie: jest.fn(), clearCookie: jest.fn() };
    const expiresAt = new Date(Date.now() + 30 * 86400000);
    deviceCookie.set(res, { token: 'a'.repeat(64), expiresAt });
    expect(res.cookie).toHaveBeenCalledWith('betaction-device', 'a'.repeat(64), expect.objectContaining({
      httpOnly: true, secure: true, sameSite: 'strict', path: '/', expires: expiresAt,
    }));
    deviceCookie.clear(res);
    expect(res.clearCookie).toHaveBeenCalledWith('betaction-device', expect.objectContaining({ httpOnly: true, secure: true, sameSite: 'strict' }));
  });

  test('only a well-formed token is read back', () => {
    const good = 'b'.repeat(64);
    expect(deviceCookie.read({ headers: { cookie: `a=1; betaction-device=${good}; b=2` } })).toBe(good);
    expect(deviceCookie.read({ headers: { cookie: 'betaction-device=not-a-token' } })).toBeNull();
    expect(deviceCookie.read({ headers: {} })).toBeNull();
    expect(deviceCookie.read({})).toBeNull();
  });
});

describe('e-mail addresses in the logs', () => {
  test('masking keeps the domain and one letter', () => {
    expect(maskEmail('jean.dupont@gmail.com')).toBe('j***@gmail.com');
    expect(maskEmail('')).toBe('***');
  });
  test('the tag matches the same address without revealing it', () => {
    expect(recipientTag('A@x.com')).toBe(recipientTag(' a@x.com '));
    expect(recipientTag('a@x.com')).not.toBe(recipientTag('b@x.com'));
    expect(recipientTag('a@x.com')).not.toContain('a@x.com');
  });
  test('stripping removes every address from an SES message', () => {
    const text = 'Email address is not verified. The following identities failed the check in region EU-WEST-1: jean@gmail.com, <other.one@x.org>';
    expect(stripAddresses(text)).not.toMatch(/@/);
    expect(stripAddresses(text)).toContain('[address]');
  });
});

describe('e-mail texts', () => {
  test.each([['fr', 'Votre code de vérification OnzScore'], ['en', 'Your OnzScore verification code']])('%s verification', (lang, subject) => {
    const mail = render('verify_email', lang, { code: '042617' });
    expect(mail.subject).toBe(subject);
    expect(mail.text).toContain('042617');
    expect(mail.text).toMatch(/15/);
  });
  test('device code names the device when known, in both languages', () => {
    expect(render('new_device', 'fr', { code: '111111', device: 'iPhone · Safari' }).text).toContain('(iPhone · Safari)');
    expect(render('new_device', 'en', { code: '111111', device: null }).text).not.toContain('(');
  });
  test('password reset keeps its 1 hour link', () => {
    expect(render('password_reset', 'fr', { url: 'https://x/reset?token=t' }).text).toContain('https://x/reset?token=t');
    expect(render('password_reset', 'en', { url: 'u' }).subject).toBe('Reset your OnzScore password');
  });
  test('an unknown language falls back to French, and nothing reads as a wager', () => {
    expect(render('verify_email', 'xx', { code: '1' }).subject).toBe('Votre code de vérification OnzScore');
    for (const lang of ['fr', 'en']) {
      for (const kind of ['verify_email', 'new_device', 'password_reset']) {
        expect(JSON.stringify(render(kind, lang, { code: '1', url: 'u', device: null }))).not.toMatch(/\b(bet|pari|gagnez|win money)\b/i);
      }
    }
  });
});

describe('mailer', () => {
  const user = { email: 'jean.dupont@example.com', locale: 'fr' };

  test('in development and tests the message is logged, not sent', async () => {
    for (const env of ['development', 'test']) {
      process.env.NODE_ENV = env;
      logger.info.mockClear();
      await mailer.sendEmailVerificationCode(user, '123456');
      expect(mockSesSend).not.toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith('E-mail not sent (log transport)', expect.objectContaining({
        kind: 'verify_email', to: user.email, text: expect.stringContaining('123456'),
      }));
    }
  });

  test('in production it goes through SES, and no log line holds the code, the address or the link', async () => {
    process.env.NODE_ENV = 'production';
    mockSesSend.mockResolvedValue({});
    await mailer.sendEmailVerificationCode(user, '987654');
    await mailer.sendDeviceCode(user, '246810', 'Mac · Safari');
    await mailer.sendPasswordResetEmail({ ...user, locale: 'en' }, 'https://app/reset?token=SECRETTOKEN');

    expect(mockSesSend).toHaveBeenCalledTimes(3);
    const subjects = mockSesSend.mock.calls.map(([command]) => command.input.Message.Subject.Data);
    expect(subjects).toEqual(['Votre code de vérification OnzScore', 'Votre code de connexion OnzScore', 'Reset your OnzScore password']);
    expect(mockSesSend.mock.calls[0][0].input.Destination.ToAddresses).toEqual([user.email]);

    const everything = JSON.stringify([logger.info.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);
    for (const secret of ['987654', '246810', 'SECRETTOKEN', 'jean.dupont']) expect(everything).not.toContain(secret);
  });

  test.each([
    [Object.assign(new Error('AWS_REGION is not configured'), { name: 'Error' }), 'config_missing'],
    [Object.assign(new Error('Email address is not verified. The following identities failed the check in region EU-WEST-1: jean.dupont@example.com'), { name: 'MessageRejected', $metadata: { httpStatusCode: 400 } }), 'ses_rejected'],
    [Object.assign(new Error('Could not load credentials from any providers'), { name: 'CredentialsProviderError' }), 'credentials'],
    [Object.assign(new Error('Rate exceeded'), { name: 'Throttling' }), 'throttled'],
    [Object.assign(new Error('getaddrinfo ENOTFOUND email.eu-west-1.amazonaws.com'), { name: 'Error' }), 'network'],
    [new Error('something else'), 'unknown'],
  ])('a failed send writes one explicit error line (%#)', async (error, cause) => {
    process.env.NODE_ENV = 'production';
    mockSesSend.mockRejectedValue(error);
    await expect(mailer.sendDeviceCode(user, '135790', null)).rejects.toBe(error);

    expect(logger.error).toHaveBeenCalledTimes(1);
    const [message, meta] = logger.error.mock.calls[0];
    expect(message).toBe('E-mail send failed');
    expect(meta).toEqual(expect.objectContaining({ kind: 'new_device', cause, recipient: recipientTag(user.email) }));
    expect(meta.hint).toEqual(expect.any(String));
    const line = JSON.stringify(logger.error.mock.calls);
    for (const secret of ['135790', 'jean.dupont']) expect(line).not.toContain(secret);
  });
});

describe('when the code e-mail cannot be sent', () => {
  jest.resetModules();

  test('the request still exists, says so, and "Renvoyer le code" works at once', async () => {
    jest.resetModules();
    jest.doMock('../src/models/challengeModel', () => ({
      create: jest.fn().mockResolvedValue({ id: '11111111-1111-4111-8111-111111111111', code: '123456' }),
      markSendFailed: jest.fn().mockResolvedValue(undefined),
      purgeOld: jest.fn().mockResolvedValue(undefined),
    }));
    jest.doMock('../src/models/authAttemptModel', () => ({ hit: jest.fn().mockResolvedValue(1) }));
    jest.doMock('../src/services/mailer', () => ({
      sendEmailVerificationCode: jest.fn().mockRejectedValue(new Error('SES down')),
      sendDeviceCode: jest.fn().mockRejectedValue(new Error('SES down')),
    }));
    const service = require('../src/services/challengeService');
    const challenges = require('../src/models/challengeModel');

    const body = await service.issue({ id: 5, email: 'a@example.com', locale: 'fr' }, 'new_device');
    expect(body).toEqual(expect.objectContaining({
      status: 'verification_required', purpose: 'new_device', emailSent: false, resendAfterSeconds: 0, emailHint: 'a***@example.com',
    }));
    expect(body.challengeId).toBe('11111111-1111-4111-8111-111111111111');
    expect(challenges.markSendFailed).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111');
    expect(JSON.stringify(body)).not.toContain('123456'); // the code never leaves in the response
  });

  test('ten code e-mails an hour per account, then a clear refusal', async () => {
    jest.resetModules();
    jest.doMock('../src/models/challengeModel', () => ({ create: jest.fn(), markSendFailed: jest.fn(), purgeOld: jest.fn() }));
    jest.doMock('../src/models/authAttemptModel', () => ({ hit: jest.fn().mockResolvedValue(11) }));
    jest.doMock('../src/services/mailer', () => ({ sendEmailVerificationCode: jest.fn(), sendDeviceCode: jest.fn() }));
    const service = require('../src/services/challengeService');
    await expect(service.issue({ id: 5, email: 'a@example.com' }, 'verify_email')).rejects.toBeInstanceOf(service.CodeLimitError);
    expect(require('../src/models/challengeModel').create).not.toHaveBeenCalled();
  });
});
