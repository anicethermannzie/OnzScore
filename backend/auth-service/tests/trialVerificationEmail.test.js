/**
 * The sign-up verification e-mail, from the controller to the (simulated) mail provider.
 *
 * Only the database models and Amazon SES are simulated. The controller, the mailer and the templates
 * are the real ones, so a missing template, a wrong type or a broken call chain fails here. The earlier
 * test replaced the whole send function with a stub and could not see it.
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
jest.mock('../src/models/userModel');
jest.mock('../src/models/emailVerificationModel');
jest.mock('../src/models/authAttemptModel');
jest.mock('../src/config/stripe', () => ({ getStripeClient: jest.fn() }));

const logger = require('../src/utils/logger');
const users = require('../src/models/userModel');
const tokens = require('../src/models/emailVerificationModel');
const attempts = require('../src/models/authAttemptModel');
const verification = require('../src/controllers/emailVerificationController');

const ORIGINAL_ENV = process.env.NODE_ENV;
const ORIGINAL_ORIGIN = process.env.CORS_ORIGIN;
const TOKEN = 'b7'.repeat(32); // a 64-character hexadecimal token, like the real one
const ADDRESS = 'jean.dupont@example.com';
const account = { id: 12, email: ADDRESS, locale: 'fr', email_verification_required: true };

beforeEach(() => {
  process.env.CORS_ORIGIN = 'https://staging.onzscore.example';
  attempts.hit.mockResolvedValue(1);
  tokens.createToken.mockResolvedValue(TOKEN);
  users.findByEmail.mockResolvedValue(account);
});
afterEach(() => {
  process.env.NODE_ENV = ORIGINAL_ENV;
  process.env.CORS_ORIGIN = ORIGINAL_ORIGIN;
  jest.resetAllMocks();
});

const allLogs = () => JSON.stringify([logger.info.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);

describe('send()', () => {
  test('production: one real e-mail goes to the provider, with the verification link, in the account language', async () => {
    process.env.NODE_ENV = 'production';
    mockSesSend.mockResolvedValue({});

    await verification.send(account, undefined);

    expect(mockSesSend).toHaveBeenCalledTimes(1);
    const { input } = mockSesSend.mock.calls[0][0];
    expect(input.Source).toBe('no-reply@onzscore.test');
    expect(input.Destination.ToAddresses).toEqual([ADDRESS]);
    expect(input.Message.Subject.Data).toBe('Confirmez votre adresse e-mail OnzScore');
    expect(input.Message.Body.Text.Data).toContain(`https://staging.onzscore.example/verify-email#token=${TOKEN}`);
    expect(input.Message.Body.Text.Data).toMatch(/24 heures/);
  });

  test('production: an explicit locale wins over the account language', async () => {
    process.env.NODE_ENV = 'production';
    mockSesSend.mockResolvedValue({});
    await verification.send(account, 'en');
    expect(mockSesSend.mock.calls[0][0].input.Message.Subject.Data).toBe('Confirm your OnzScore email address');
  });

  test('development and tests: the message is logged with its type, and nothing is sent', async () => {
    process.env.NODE_ENV = 'test';
    await verification.send(account, 'fr');
    expect(mockSesSend).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith('E-mail not sent (log transport)', expect.objectContaining({
      kind: 'verify_link', to: ADDRESS, subject: expect.stringMatching(/\S/), text: expect.stringContaining(TOKEN),
    }));
  });

  test('past the hourly limit nothing is created and nothing is sent', async () => {
    process.env.NODE_ENV = 'production';
    attempts.hit.mockResolvedValue(4);
    await verification.send(account, 'fr');
    expect(tokens.createToken).not.toHaveBeenCalled();
    expect(mockSesSend).not.toHaveBeenCalled();
  });

  test('a provider refusal reaches the caller (the mailer already wrote the explicit cause)', async () => {
    process.env.NODE_ENV = 'production';
    const refusal = Object.assign(new Error('Email address is not verified'), { name: 'MessageRejected' });
    mockSesSend.mockRejectedValue(refusal);
    await expect(verification.send(account, 'fr')).rejects.toBe(refusal);
    expect(logger.error).toHaveBeenCalledWith('E-mail send failed', expect.objectContaining({ kind: 'verify_link', cause: 'ses_rejected' }));
  });
});

describe('resend()', () => {
  const res = () => ({ json: jest.fn() });

  test('answers at once with the same message, then sends the e-mail', async () => {
    process.env.NODE_ENV = 'production';
    mockSesSend.mockResolvedValue({});
    const response = res();
    await verification.resend({ body: { email: ADDRESS, locale: 'fr' }, ip: '203.0.113.9' }, response);
    expect(response.json).toHaveBeenCalledWith({ message: 'If verification is needed, an email will be sent.' });
    expect(mockSesSend).toHaveBeenCalledTimes(1);
  });

  test('a failure is logged with its cause, and never with the address, the link or the token', async () => {
    process.env.NODE_ENV = 'production';
    mockSesSend.mockRejectedValue(Object.assign(
      new Error(`Email address is not verified: ${ADDRESS} (https://staging.onzscore.example/verify-email#token=${TOKEN})`),
      { name: 'MessageRejected' },
    ));
    const response = res();
    await verification.resend({ body: { email: ADDRESS, locale: 'fr' }, ip: '203.0.113.9' }, response);

    expect(response.json).toHaveBeenCalledTimes(1); // the visitor still gets the same answer
    const [message, meta] = logger.error.mock.calls.find(([line]) => line === 'Could not send verification email');
    expect(message).toBe('Could not send verification email');
    expect(meta).toEqual({ errorName: 'MessageRejected', message: expect.stringContaining('not verified') });
    const everything = allLogs();
    for (const secret of [ADDRESS, 'jean.dupont', TOKEN, 'verify-email#token']) expect(everything).not.toContain(secret);
  });

  test('a missing template is named in the log instead of being swallowed', async () => {
    jest.resetModules();
    jest.doMock('../src/services/emailTemplates', () => ({
      render: () => { throw new Error('Unknown e-mail template: verify_link/fr'); },
    }));
    const isolatedLogger = require('../src/utils/logger');
    const isolated = require('../src/controllers/emailVerificationController');
    require('../src/models/emailVerificationModel').createToken.mockResolvedValue(TOKEN);
    require('../src/models/authAttemptModel').hit.mockResolvedValue(1);
    require('../src/models/userModel').findByEmail.mockResolvedValue(account);

    await isolated.resend({ body: { email: ADDRESS }, ip: '203.0.113.9' }, res());

    expect(isolatedLogger.error).toHaveBeenCalledWith('Could not send verification email', {
      errorName: 'Error', message: 'Unknown e-mail template: verify_link/fr',
    });
    jest.dontMock('../src/services/emailTemplates');
  });
});

describe('register()', () => {
  // The sign-up controller, with the e-mail step failing: the account is still created and the cause is logged.
  test('a failed verification e-mail does not fail the sign-up, and the cause is logged without secrets', async () => {
    jest.resetModules();
    jest.doMock('bcryptjs', () => ({ compare: jest.fn(), hash: jest.fn().mockResolvedValue('hashed'), getRounds: jest.fn() }));
    jest.doMock('../src/models/subscriptionModel', () => ({}));
    jest.doMock('../src/models/referralModel', () => ({}));
    jest.doMock('../src/models/sessionModel', () => ({}));
    jest.doMock('../src/models/trustedDeviceModel', () => ({}));
    jest.doMock('../src/services/challengeService', () => ({ issue: jest.fn(), CodeLimitError: class CodeLimitError extends Error {} }));
    jest.doMock('../src/controllers/emailVerificationController', () => ({
      send: jest.fn().mockRejectedValue(Object.assign(
        new Error(`Template failure for ${ADDRESS} at https://staging.onzscore.example/verify-email#token=${TOKEN}`),
        { name: 'TypeError' },
      )),
    }));
    const registerLogger = require('../src/utils/logger');
    const userModel = require('../src/models/userModel');
    userModel.findByEmail.mockResolvedValue(null);
    userModel.create.mockResolvedValue({ id: 31, username: 'jean', email: ADDRESS, role: 'user', plan: 'free', trial_ends_at: null, locale: 'fr' });
    const controller = require('../src/controllers/authController');

    const response = { statusCode: 0, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await controller.register({ body: { username: 'jean', email: ADDRESS, password: 'Correct-horse-1', locale: 'fr' }, trialDeviceHash: 'device' }, response);

    expect(response.statusCode).toBe(201);
    expect(response.body.user.email).toBe(ADDRESS); // the account response is unchanged
    const [message, meta] = registerLogger.error.mock.calls.find(([line]) => line.startsWith('Could not send signup verification email'));
    expect(message).toBe('Could not send signup verification email; resend remains available');
    expect(meta).toEqual({ errorName: 'TypeError', message: expect.stringContaining('Template failure') });
    const logged = JSON.stringify(registerLogger.error.mock.calls);
    for (const secret of [ADDRESS, 'jean.dupont', TOKEN, 'verify-email#token']) expect(logged).not.toContain(secret);
    jest.dontMock('../src/controllers/emailVerificationController');
  });
});
