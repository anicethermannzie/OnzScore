/**
 * authController.login and changePassword: per-account lockout, identical
 * answers, one bcrypt comparison on every path, progressive re-hash, and the
 * password change route. Models and bcrypt are mocked; the dummy hash and cost
 * policy are checked against the real library in passwordHash.test.js.
 */

jest.mock('../src/models/userModel');
jest.mock('../src/models/subscriptionModel');
jest.mock('../src/models/referralModel');
jest.mock('../src/models/sessionModel');
jest.mock('../src/models/authAttemptModel');
jest.mock('../src/models/trustedDeviceModel');
jest.mock('../src/services/challengeService', () => ({
  issue: jest.fn(), CodeLimitError: class CodeLimitError extends Error {},
}));
jest.mock('../src/config/stripe', () => ({ getStripeClient: jest.fn() }));
jest.mock('../src/utils/sessionCookie', () => ({ set: jest.fn(), clear: jest.fn() }));
jest.mock('../src/utils/jwt', () => ({ generateAccessToken: jest.fn(() => 'access-token') }));
jest.mock('bcryptjs', () => ({ compare: jest.fn(), hash: jest.fn(), getRounds: jest.fn() }));

const bcrypt = require('bcryptjs');
const userModel = require('../src/models/userModel');
const sessions = require('../src/models/sessionModel');
const attempts = require('../src/models/authAttemptModel');
const trustedDevices = require('../src/models/trustedDeviceModel');
const { DUMMY_HASH } = require('../src/utils/passwordHash');
const authController = require('../src/controllers/authController');

function makeRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    cookie: jest.fn(),
    clearCookie: jest.fn(),
  };
}

const loginReq = (email = 'user@example.com', password = 'Correct-horse-1') => ({ body: { email, password } });
// A verified account on a remembered device: the two extra steps do not apply.
const user = { id: 7, email: 'user@example.com', role: 'user', password_hash: 'stored-hash', email_verified_at: new Date('2026-01-01') };

beforeEach(() => {
  jest.clearAllMocks();
  attempts.isLocked.mockResolvedValue(false);
  attempts.registerFailure.mockResolvedValue({ failures: 1, lockedMinutes: 0 });
  userModel.findByEmail.mockResolvedValue(user);
  trustedDevices.isTrusted.mockResolvedValue(true);
  // clearAllMocks keeps implementations: reset the one a test overrides.
  userModel.updatePassword.mockReset().mockResolvedValue(undefined);
  bcrypt.compare.mockResolvedValue(true);
  bcrypt.hash.mockResolvedValue('new-hash');
  bcrypt.getRounds.mockReturnValue(12);
  sessions.create.mockResolvedValue({ id: 's1', token: 'refresh', expires_at: new Date(Date.now() + 1000) });
});

describe('login', () => {
  test('succeeds, clears the failure counter and issues a session', async () => {
    const res = makeRes();

    await authController.login(loginReq(), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.accessToken).toBe('access-token');
    expect(attempts.clear).toHaveBeenCalledWith('login:user@example.com');
    expect(attempts.registerFailure).not.toHaveBeenCalled();
  });

  test('unknown address: same 401 as a wrong password, one comparison against the dummy hash, failure counted', async () => {
    userModel.findByEmail.mockResolvedValue(null);
    const unknown = makeRes();
    await authController.login(loginReq('nobody@example.com'), unknown);

    expect(bcrypt.compare).toHaveBeenCalledTimes(1);
    expect(bcrypt.compare).toHaveBeenCalledWith('Correct-horse-1', DUMMY_HASH);
    expect(attempts.registerFailure).toHaveBeenCalledWith('login:nobody@example.com');

    jest.clearAllMocks();
    attempts.isLocked.mockResolvedValue(false);
    attempts.registerFailure.mockResolvedValue({ failures: 1, lockedMinutes: 0 });
    userModel.findByEmail.mockResolvedValue(user);
    bcrypt.compare.mockResolvedValue(false);
    const wrong = makeRes();
    await authController.login(loginReq(), wrong);

    expect(bcrypt.compare).toHaveBeenCalledTimes(1);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.statusCode).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  test('wrong password counts a failure and creates no session', async () => {
    bcrypt.compare.mockResolvedValue(false);
    const res = makeRes();

    await authController.login(loginReq(), res);

    expect(res.statusCode).toBe(401);
    expect(attempts.registerFailure).toHaveBeenCalledWith('login:user@example.com');
    expect(sessions.create).not.toHaveBeenCalled();
  });

  test('a locked address is refused even with the right password, with the same answer and no extra failure recorded', async () => {
    attempts.isLocked.mockResolvedValue(true);
    bcrypt.compare.mockResolvedValue(false);
    const locked = makeRes();

    await authController.login(loginReq(), locked);

    // The stored hash is never used while locked: the dummy hash burns the time instead.
    expect(bcrypt.compare).toHaveBeenCalledTimes(1);
    expect(bcrypt.compare).toHaveBeenCalledWith('Correct-horse-1', DUMMY_HASH);
    expect(locked.statusCode).toBe(401);
    expect(locked.body).toEqual({ error: 'Invalid email or password' });
    expect(attempts.registerFailure).not.toHaveBeenCalled();
    expect(sessions.create).not.toHaveBeenCalled();
  });

  test('even if the comparison would succeed, a locked address cannot sign in', async () => {
    attempts.isLocked.mockResolvedValue(true);
    bcrypt.compare.mockResolvedValue(true);
    const res = makeRes();

    await authController.login(loginReq(), res);

    expect(res.statusCode).toBe(401);
    expect(sessions.create).not.toHaveBeenCalled();
  });

  test('upgrades a cost 10 hash to cost 12 after a successful sign-in', async () => {
    bcrypt.getRounds.mockReturnValue(10);

    await authController.login(loginReq(), makeRes());

    expect(bcrypt.hash).toHaveBeenCalledWith('Correct-horse-1', 12);
    expect(userModel.updatePassword).toHaveBeenCalledWith(7, 'new-hash');
  });

  test('does not re-hash a hash already at the current cost', async () => {
    await authController.login(loginReq(), makeRes());

    expect(bcrypt.hash).not.toHaveBeenCalled();
    expect(userModel.updatePassword).not.toHaveBeenCalled();
  });

  test('a failed re-hash never blocks a sign-in that succeeded', async () => {
    bcrypt.getRounds.mockReturnValue(10);
    userModel.updatePassword.mockRejectedValue(new Error('db down'));
    const res = makeRes();

    await authController.login(loginReq(), res);

    expect(res.statusCode).toBe(200);
  });
});

describe('changePassword', () => {
  const changeReq = (overrides = {}) => ({
    user: { id: 7, email: 'user@example.com', sid: 'session-1' },
    body: { currentPassword: 'Old-password-1', newPassword: 'New-password-2' },
    ...overrides,
  });

  test('changes the password at cost 12, revokes the other sessions and keeps the current one', async () => {
    const res = makeRes();

    await authController.changePassword(changeReq(), res);

    expect(res.statusCode).toBe(200);
    expect(bcrypt.compare).toHaveBeenCalledWith('Old-password-1', 'stored-hash');
    expect(bcrypt.hash).toHaveBeenCalledWith('New-password-2', 12);
    expect(userModel.updatePassword).toHaveBeenCalledWith(7, 'new-hash');
    expect(sessions.revokeOthers).toHaveBeenCalledWith(7, 'session-1');
    expect(sessions.revokeAllForUser).not.toHaveBeenCalled();
    expect(attempts.clear).toHaveBeenCalledWith('change:7');
  });

  test('a wrong current password changes nothing and is counted under its own key', async () => {
    bcrypt.compare.mockResolvedValue(false);
    const res = makeRes();

    await authController.changePassword(changeReq(), res);

    expect(res.statusCode).toBe(401);
    expect(userModel.updatePassword).not.toHaveBeenCalled();
    expect(sessions.revokeOthers).not.toHaveBeenCalled();
    expect(attempts.registerFailure).toHaveBeenCalledWith('change:7');
    expect(attempts.registerFailure).not.toHaveBeenCalledWith('login:user@example.com');
  });

  test('is refused with 429 while locked, before any password is checked', async () => {
    attempts.isLocked.mockResolvedValue(true);
    const res = makeRes();

    await authController.changePassword(changeReq(), res);

    expect(res.statusCode).toBe(429);
    expect(bcrypt.compare).not.toHaveBeenCalled();
    expect(userModel.updatePassword).not.toHaveBeenCalled();
  });

  test('answers 404 when the account no longer exists', async () => {
    userModel.findByEmail.mockResolvedValue(null);
    const res = makeRes();

    await authController.changePassword(changeReq(), res);

    expect(res.statusCode).toBe(404);
  });
});

describe('change-password validation', () => {
  const { validateChangePassword } = require('../src/validators/authValidator');

  function run(body) {
    const req = { body };
    const res = makeRes();
    let passed = false;
    validateChangePassword(req, res, () => { passed = true; });
    return { passed, res };
  }

  test('accepts a valid change', () => {
    expect(run({ currentPassword: 'Old-password-1', newPassword: 'New-password-2' }).passed).toBe(true);
  });

  test('rejects a new password equal to the current one', () => {
    const { passed, res } = run({ currentPassword: 'Same-password-1', newPassword: 'Same-password-1' });

    expect(passed).toBe(false);
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/different/);
  });

  test('rejects a weak new password and a missing current password', () => {
    expect(run({ currentPassword: 'Old-password-1', newPassword: 'weak' }).passed).toBe(false);
    expect(run({ newPassword: 'New-password-2' }).passed).toBe(false);
  });
});
