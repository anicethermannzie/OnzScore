import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CodeError } from '@/lib/codeError';

// The store talks to the server through authApi only: replace it, keep the real store logic.
const api = vi.hoisted(() => ({
  login: vi.fn(), register: vi.fn(), verifyCode: vi.fn(), resendCode: vi.fn(), logout: vi.fn(),
  refreshToken: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ authApi: api }));

import { useAuthStore } from './authStore';
import { authTokens } from '@/lib/authTokens';

const user = { id: 7, username: 'ada', email: 'ada@example.com', role: 'user', createdAt: '2026-01-01' };
const challenge = (over: Record<string, unknown> = {}) => ({
  status: 'verification_required', purpose: 'new_device', challengeId: '11111111-1111-4111-8111-111111111111',
  emailHint: 'a***@example.com', emailSent: true, expiresInSeconds: 900, resendAfterSeconds: 60, ...over,
});
const axiosFailure = (data: Record<string, unknown>) => Object.assign(new Error('Request failed'), { response: { status: 400, data } });

beforeEach(() => {
  vi.clearAllMocks();
  authTokens.clear();
  useAuthStore.setState({ user: null, challenge: null, isAuthenticated: false, error: null, initialized: true });
});

describe('sign-in from a new device', () => {
  it('keeps the e-mailed request instead of opening a session', async () => {
    api.login.mockResolvedValue({ data: challenge() });

    const result = await useAuthStore.getState().login('ada@example.com', 'Correct-horse-1');

    expect(result).toBe('verify');
    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(authTokens.getAccess()).toBeNull();
    expect(state.challenge).toMatchObject({ purpose: 'new_device', emailHint: 'a***@example.com', next: '/' });
  });

  it('signs in directly when the server opens the session (remembered device)', async () => {
    api.login.mockResolvedValue({ data: { user, accessToken: 'access-1' } });

    expect(await useAuthStore.getState().login('ada@example.com', 'Correct-horse-1')).toBe('ok');

    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(authTokens.getAccess()).toBe('access-1');
    expect(useAuthStore.getState().challenge).toBeNull();
  });

  it('a wrong password shows the server message and starts nothing', async () => {
    api.login.mockRejectedValue(axiosFailure({ error: 'Invalid email or password' }));

    await expect(useAuthStore.getState().login('ada@example.com', 'nope')).rejects.toThrow('Invalid email or password');

    expect(useAuthStore.getState().challenge).toBeNull();
  });
});

describe('registration', () => {
  it('does not sign in: the account waits for its code, then goes to the welcome screen', async () => {
    api.register.mockResolvedValue({ data: { user, ...challenge({ purpose: 'verify_email' }) } });

    const result = await useAuthStore.getState().register('ada', 'ada@example.com', 'Correct-horse-1', true, null, { locale: 'fr', turnstileToken: '' });

    expect(result).toBe('verify');
    expect(api.register).toHaveBeenCalledWith('ada', 'ada@example.com', 'Correct-horse-1', true, null, { locale: 'fr', turnstileToken: '' });
    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(authTokens.getAccess()).toBeNull();
    expect(state.challenge).toMatchObject({ purpose: 'verify_email', next: '/welcome' });
  });

  it('server without e-mailed codes (switch off): answers "created", keeps no request, signs nobody in by itself', async () => {
    api.register.mockResolvedValue({ data: { user, message: 'Account created successfully' } });

    const result = await useAuthStore.getState().register('ada', 'ada@example.com', 'Correct-horse-1', true, null, { locale: 'fr', turnstileToken: '' });

    expect(result).toBe('created'); // the hook then signs in with the same credentials, as before the codes existed
    const state = useAuthStore.getState();
    expect(state.challenge).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(authTokens.getAccess()).toBeNull();
  });
});

describe('entering the code', () => {
  beforeEach(() => {
    useAuthStore.setState({ challenge: { ...challenge(), next: '/welcome' } as never });
  });

  it('a correct code opens the session and forgets the request', async () => {
    api.verifyCode.mockResolvedValue({ data: { user, accessToken: 'access-2' } });

    await useAuthStore.getState().verifyCode('123456', true);

    expect(api.verifyCode).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111', '123456', true);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(authTokens.getAccess()).toBe('access-2');
    expect(useAuthStore.getState().challenge).toBeNull();
  });

  it('a wrong code says how many tries are left and keeps the request', async () => {
    api.verifyCode.mockRejectedValue(axiosFailure({ code: 'invalid_code', error: 'Incorrect code.', attemptsLeft: 3 }));

    const failure = await useAuthStore.getState().verifyCode('000000', false).catch((e) => e);

    expect(failure).toBeInstanceOf(CodeError);
    expect(failure).toMatchObject({ kind: 'invalid_code', attemptsLeft: 3 });
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().challenge).not.toBeNull();
  });

  it.each(['expired_code', 'too_many_attempts', 'invalid_challenge'])('maps the server code %s', async (code) => {
    api.verifyCode.mockRejectedValue(axiosFailure({ code, error: 'x' }));
    await expect(useAuthStore.getState().verifyCode('111111', false)).rejects.toMatchObject({ kind: code });
  });

  it('without a pending request there is nothing to verify', async () => {
    useAuthStore.setState({ challenge: null });
    await expect(useAuthStore.getState().verifyCode('123456', false)).rejects.toBeInstanceOf(CodeError);
    expect(api.verifyCode).not.toHaveBeenCalled();
  });
});

describe('"Resend the code"', () => {
  beforeEach(() => {
    useAuthStore.setState({ challenge: { ...challenge({ emailSent: false, resendAfterSeconds: 0 }), next: '/' } as never });
  });

  it('marks the e-mail as sent and returns the wait before the next one', async () => {
    api.resendCode.mockResolvedValue({ data: { status: 'sent', resendAfterSeconds: 60, expiresInSeconds: 900 } });

    expect(await useAuthStore.getState().resendCode()).toBe(60);

    expect(useAuthStore.getState().challenge).toMatchObject({ emailSent: true, resendAfterSeconds: 60 });
  });

  it('asked twice within a minute, the server says how long to wait', async () => {
    api.resendCode.mockRejectedValue(axiosFailure({ code: 'resend_too_soon', error: 'wait', retryAfter: 41 }));

    await expect(useAuthStore.getState().resendCode()).rejects.toMatchObject({ kind: 'resend_too_soon', retryAfter: 41 });
  });

  it('an unreachable server is an unknown error, not a crash', async () => {
    api.resendCode.mockRejectedValue(new Error('Network Error'));
    await expect(useAuthStore.getState().resendCode()).rejects.toMatchObject({ kind: 'unknown' });
  });
});

describe('signing out', () => {
  it('forgets any pending code', async () => {
    api.logout.mockResolvedValue({});
    useAuthStore.setState({ challenge: { ...challenge(), next: '/' } as never, isAuthenticated: true });

    await useAuthStore.getState().logout();

    expect(useAuthStore.getState().challenge).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('abandoning the code screen forgets the request', () => {
    useAuthStore.setState({ challenge: { ...challenge(), next: '/' } as never });
    useAuthStore.getState().abandonVerification();
    expect(useAuthStore.getState().challenge).toBeNull();
  });
});
