/**
 * Tests for passwordResetController.
 *
 * forgotPassword's whole point is that its response must never reveal
 * anything about whether the email exists or whether sending succeeded — the
 * tests assert the response is identical across those cases, not just that
 * each case individually "works".
 */

jest.mock('../src/models/userModel');
jest.mock('../src/models/passwordResetModel');
jest.mock('../src/models/sessionModel');
jest.mock('../src/models/authAttemptModel');
jest.mock('../src/models/trustedDeviceModel');
jest.mock('../src/services/mailer', () => ({ sendPasswordResetEmail: jest.fn() }));
jest.mock('bcryptjs', () => ({ hash: jest.fn() }));

const bcrypt = require('bcryptjs');
const userModel = require('../src/models/userModel');
const passwordResetModel = require('../src/models/passwordResetModel');
const sessions = require('../src/models/sessionModel');
const attempts = require('../src/models/authAttemptModel');
const trustedDevices = require('../src/models/trustedDeviceModel');
const { sendPasswordResetEmail } = require('../src/services/mailer');
const passwordResetController = require('../src/controllers/passwordResetController');

function makeRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  attempts.hit.mockResolvedValue(1);
});

describe('forgotPassword', () => {
  test('responds identically whether the email exists or not', async () => {
    userModel.findByEmail.mockResolvedValueOnce({ id: 1, email: 'real@example.com' });
    const resFound = makeRes();
    await passwordResetController.forgotPassword({ body: { email: 'real@example.com' } }, resFound);

    userModel.findByEmail.mockResolvedValueOnce(null);
    const resMissing = makeRes();
    await passwordResetController.forgotPassword({ body: { email: 'nobody@example.com' } }, resMissing);

    expect(resFound.statusCode).toBe(200);
    expect(resMissing.statusCode).toBe(200);
    expect(resFound.body).toEqual(resMissing.body);
  });

  test('responds 200 even when sending the email throws', async () => {
    userModel.findByEmail.mockResolvedValue({ id: 1, email: 'real@example.com' });
    passwordResetModel.createToken.mockResolvedValue('a-raw-token');
    sendPasswordResetEmail.mockRejectedValue(new Error('SES is not configured'));

    const res = makeRes();
    await passwordResetController.forgotPassword({ body: { email: 'real@example.com' } }, res);

    expect(res.statusCode).toBe(200);
  });

  test('issues a token and emails it to the account on file when the email exists', async () => {
    userModel.findByEmail.mockResolvedValue({ id: 42, email: 'real@example.com' });
    passwordResetModel.createToken.mockResolvedValue('a-raw-token');

    await passwordResetController.forgotPassword({ body: { email: 'real@example.com' } }, makeRes());

    expect(passwordResetModel.createToken).toHaveBeenCalledWith(42);
    // The whole account goes to the mailer (its language decides the wording), plus the link.
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(
      expect.objectContaining({ id: 42, email: 'real@example.com' }), expect.stringContaining('a-raw-token'));
  });

  test('answers before doing any lookup, token write or e-mail send', async () => {
    let answeredBeforeWork = null;
    const res = makeRes();
    const json = res.json.bind(res);
    res.json = (body) => {
      answeredBeforeWork = userModel.findByEmail.mock.calls.length === 0 && attempts.hit.mock.calls.length === 0;
      return json(body);
    };
    userModel.findByEmail.mockResolvedValue({ id: 1, email: 'real@example.com' });
    passwordResetModel.createToken.mockResolvedValue('tok');

    await passwordResetController.forgotPassword({ body: { email: 'real@example.com' } }, res);

    expect(answeredBeforeWork).toBe(true);
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);
  });

  test('counts requests per address, with a one hour window', async () => {
    userModel.findByEmail.mockResolvedValue(null);

    await passwordResetController.forgotPassword({ body: { email: 'nobody@example.com' } }, makeRes());

    expect(attempts.hit).toHaveBeenCalledWith('forgot:nobody@example.com', 3600);
  });

  test('sends up to 3 e-mails per hour for an address and none after that, with the same response', async () => {
    userModel.findByEmail.mockResolvedValue({ id: 1, email: 'real@example.com' });
    passwordResetModel.createToken.mockResolvedValue('tok');

    const bodies = [];
    for (const count of [1, 2, 3, 4, 5]) {
      attempts.hit.mockResolvedValueOnce(count);
      const res = makeRes();
      await passwordResetController.forgotPassword({ body: { email: 'real@example.com' } }, res);
      bodies.push(res.body);
    }

    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(3);
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
  });

  test('does not touch the token model or mailer when the email does not exist', async () => {
    userModel.findByEmail.mockResolvedValue(null);

    await passwordResetController.forgotPassword({ body: { email: 'nobody@example.com' } }, makeRes());

    expect(passwordResetModel.createToken).not.toHaveBeenCalled();
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });
});

describe('resetPassword', () => {
  test('rejects an invalid or expired token without touching the password', async () => {
    passwordResetModel.consume.mockResolvedValue(null);

    const res = makeRes();
    await passwordResetController.resetPassword({ body: { token: 'bad', password: 'NewPass123' } }, res);

    expect(res.statusCode).toBe(400);
    expect(userModel.updatePassword).not.toHaveBeenCalled();
    expect(sessions.revokeAllForUser).not.toHaveBeenCalled();
  });

  test('on a valid token, hashes the new password, updates it, and revokes every session', async () => {
    passwordResetModel.consume.mockResolvedValue(7);
    bcrypt.hash.mockResolvedValue('hashed-password');

    const res = makeRes();
    await passwordResetController.resetPassword({ body: { token: 'good', password: 'NewPass123' } }, res);

    expect(userModel.updatePassword).toHaveBeenCalledWith(7, 'hashed-password');
    expect(sessions.revokeAllForUser).toHaveBeenCalledWith(7);
    expect(res.statusCode).toBe(200);
  });
});
