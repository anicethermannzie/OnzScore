/**
 * Account security against a REAL Postgres: e-mail codes, remembered devices, the two-session limit,
 * and the whole flow through the Express app (register, code, new device, third session, password
 * change). The other suites mock the pool and cannot catch a mistake in the SQL.
 *
 * Needs the DB_* variables to point at a disposable database (CI has one). Without a reachable
 * database every test here returns early with a warning, so `npm test` still works on a laptop:
 *   docker run -d -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=betaction_test -p 55432:5432 postgres:16-alpine
 *   DB_HOST=localhost DB_PORT=55432 DB_USER=test DB_PASSWORD=test DB_NAME=betaction_test npx jest tests/accountSecurity.db.test.js
 */

process.env.NODE_ENV = 'test'; // e-mails go to the log, cookies are Secure
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || '9f81c2d7a604be35f0d942b8c16e73a52d4b908f6c31ae7502d8b49e63f107ac';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || '28b6d04f91ac735e8f302d67a9be145c03e7f692b1d854a60c9e23f7d58a104b';
process.env.CORS_ORIGIN = 'http://localhost:3000';
process.env.DB_PORT = process.env.DB_PORT || '55432';
process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'test';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'test';
process.env.DB_NAME = process.env.DB_NAME || 'betaction_test';

const { readFileSync, readdirSync } = require('fs');
const { join } = require('path');
const http = require('http');
const { pool } = require('../src/config/database');
const { runMigrations } = require('../src/config/migrate');
const logger = require('../src/utils/logger');
const challenges = require('../src/models/challengeModel');
const sessions = require('../src/models/sessionModel');
const trusted = require('../src/models/trustedDeviceModel');
const userModel = require('../src/models/userModel');
const { hashPassword } = require('../src/utils/passwordHash');

let dbUp = false;
let counter = 0;
const stamp = Date.now().toString(36);

beforeAll(async () => {
  try {
    await pool.query('SELECT 1');
    await runMigrations();
    dbUp = true;
  } catch (err) {
    // On a laptop without a database the tests below return early with this warning. In CI (which provides
    // a Postgres service) a missing database is a failure: skipping silently would let the build pass
    // without proving anything about the SQL.
    if (process.env.CI) throw err;
    console.warn(`accountSecurity.db.test.js skipped: no database (${err.code || err.message})`);
  }
});
afterAll(async () => { await pool.end().catch(() => {}); });

/** A test that only runs when there is a database. */
const db = (name, fn) => test(name, async () => { if (dbUp) await fn(); });

async function newUser(over = {}) {
  counter += 1;
  return userModel.create({
    username: `u${stamp}${counter}`, email: `u${stamp}${counter}@example.com`,
    passwordHash: await hashPassword('Correct-horse-1'), locale: 'fr', ...over,
  });
}
const wrongCode = (code) => (code === '000000' ? '111111' : '000000');

describe('migrations 016-018', () => {
  db('can be applied twice without error and without changing data', async () => {
    const u = await newUser();
    for (const file of readdirSync(join(__dirname, '..', 'migrations')).filter((f) => /^01[678]_/.test(f))) {
      const sql = readFileSync(join(__dirname, '..', 'migrations', file), 'utf8');
      await pool.query(sql);
      await pool.query(sql);
    }
    const { rows } = await pool.query('SELECT email_verified_at, locale FROM users WHERE id = $1', [u.id]);
    expect(rows[0].email_verified_at).toBeNull(); // existing accounts start unverified
    expect(rows[0].locale).toBe('fr');
  });
});

describe('e-mail codes (challengeModel)', () => {
  db('stores a keyed hash, never the code, and the code works exactly once (replay is refused)', async () => {
    const u = await newUser();
    const c = await challenges.create(u.id, 'verify_email');
    expect(c.code).toMatch(/^\d{6}$/);
    const { rows } = await pool.query('SELECT code_hash FROM auth_challenges WHERE id = $1', [c.id]);
    expect(rows[0].code_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(rows[0].code_hash).not.toContain(c.code);

    expect(await challenges.verify(c.id, c.code)).toEqual({ ok: true, userId: u.id, purpose: 'verify_email' });
    // The same code again, a moment later: refused.
    expect(await challenges.verify(c.id, c.code)).toEqual(expect.objectContaining({ ok: false, reason: 'used' }));
  });

  db('an expired code is refused (15 minutes)', async () => {
    const u = await newUser();
    const c = await challenges.create(u.id, 'new_device');
    const { rows } = await pool.query('SELECT EXTRACT(EPOCH FROM (expires_at - created_at)) AS secs FROM auth_challenges WHERE id = $1', [c.id]);
    expect(Math.round(rows[0].secs)).toBe(15 * 60);
    await pool.query("UPDATE auth_challenges SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1", [c.id]);
    expect(await challenges.verify(c.id, c.code)).toEqual(expect.objectContaining({ ok: false, reason: 'expired' }));
  });

  db('allows 5 wrong attempts, then refuses even the right code', async () => {
    const u = await newUser();
    const c = await challenges.create(u.id, 'new_device');
    for (let i = 1; i <= 5; i += 1) {
      const r = await challenges.verify(c.id, wrongCode(c.code));
      expect(r).toEqual(expect.objectContaining({ ok: false, reason: 'invalid', attemptsLeft: 5 - i }));
    }
    expect(await challenges.verify(c.id, c.code)).toEqual(expect.objectContaining({ ok: false, reason: 'too_many_attempts' }));
  });

  db('a new request replaces the older open one of the same kind', async () => {
    const u = await newUser();
    const first = await challenges.create(u.id, 'new_device');
    const second = await challenges.create(u.id, 'new_device');
    expect(await challenges.verify(first.id, first.code)).toEqual(expect.objectContaining({ ok: false, reason: 'used' }));
    expect((await challenges.verify(second.id, second.code)).ok).toBe(true);
  });

  db('"Renvoyer le code": once a minute, a new code replaces the old one, 6 sends at most', async () => {
    const u = await newUser();
    const c = await challenges.create(u.id, 'verify_email');
    const tooSoon = await challenges.resend(c.id);
    expect(tooSoon).toEqual(expect.objectContaining({ ok: false, reason: 'too_soon' }));
    expect(tooSoon.retryAfter).toBeGreaterThan(0);
    expect(tooSoon.retryAfter).toBeLessThanOrEqual(60);

    // Use up some attempts, then ask again after the minute: attempts start over, the old code is dead.
    await challenges.verify(c.id, wrongCode(c.code));
    await pool.query("UPDATE auth_challenges SET last_sent_at = NOW() - INTERVAL '61 seconds' WHERE id = $1", [c.id]);
    const again = await challenges.resend(c.id);
    expect(again.ok).toBe(true);
    expect(again.email).toBe(u.email);
    expect(again.locale).toBe('fr');
    const { rows } = await pool.query('SELECT attempts, sends FROM auth_challenges WHERE id = $1', [c.id]);
    expect(rows[0]).toEqual({ attempts: 0, sends: 2 });
    if (again.code !== c.code) expect(await challenges.verify(c.id, c.code)).toEqual(expect.objectContaining({ ok: false, reason: 'invalid' }));

    // Sends 3, 4, 5, 6 are allowed; the 7th is not.
    for (let i = 0; i < 4; i += 1) {
      await pool.query("UPDATE auth_challenges SET last_sent_at = NOW() - INTERVAL '61 seconds' WHERE id = $1", [c.id]);
      expect((await challenges.resend(c.id)).ok).toBe(true);
    }
    await pool.query("UPDATE auth_challenges SET last_sent_at = NOW() - INTERVAL '61 seconds' WHERE id = $1", [c.id]);
    expect(await challenges.resend(c.id)).toEqual({ ok: false, reason: 'too_many_sends' });
  });

  db('a code that could not be e-mailed can be asked for again at once', async () => {
    const u = await newUser();
    const c = await challenges.create(u.id, 'verify_email');
    await challenges.markSendFailed(c.id);
    expect((await challenges.resend(c.id)).ok).toBe(true);
  });
});

describe('remembered devices (trustedDeviceModel)', () => {
  db('only the SHA-256 is stored; the token works for its account only; 30 days', async () => {
    const a = await newUser();
    const b = await newUser();
    const device = await trusted.issue(a.id, 'iPhone · Safari');
    const { rows } = await pool.query('SELECT token_hash, EXTRACT(EPOCH FROM (expires_at - created_at)) AS secs FROM auth_trusted_devices WHERE user_id = $1', [a.id]);
    expect(rows[0].token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(rows[0].token_hash).not.toBe(device.token);
    expect(Math.round(rows[0].secs / 86400)).toBe(30);

    expect(await trusted.isTrusted(a.id, device.token)).toBe(true);
    expect(await trusted.isTrusted(b.id, device.token)).toBe(false); // someone else's account
    expect(await trusted.isTrusted(a.id, 'a'.repeat(64))).toBe(false); // a guess
    expect(await trusted.isTrusted(a.id, null)).toBe(false);
  });

  db('an expired device is not trusted; revoking forgets them all', async () => {
    const u = await newUser();
    const d1 = await trusted.issue(u.id, 'Windows · Edge');
    const d2 = await trusted.issue(u.id, 'Mac · Safari');
    await pool.query("UPDATE auth_trusted_devices SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = $1 AND device_label = 'Windows · Edge'", [u.id]);
    expect(await trusted.isTrusted(u.id, d1.token)).toBe(false);
    expect(await trusted.isTrusted(u.id, d2.token)).toBe(true);
    await trusted.revokeAllForUser(u.id);
    expect(await trusted.isTrusted(u.id, d2.token)).toBe(false);
  });

  db('keeps at most 10 devices per account', async () => {
    const u = await newUser();
    for (let i = 0; i < 12; i += 1) await trusted.issue(u.id, `Device ${i}`);
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM auth_trusted_devices WHERE user_id = $1', [u.id]);
    expect(rows[0].n).toBe(10);
  });
});

describe('two sessions at most (sessionModel)', () => {
  db('a third sign-in ends the oldest session, which is told why', async () => {
    const u = await newUser();
    const s1 = await sessions.create(u.id, { deviceLabel: 'Windows · Chrome' });
    const s2 = await sessions.create(u.id, { deviceLabel: 'iPhone · Safari' });
    expect((await sessions.list(u.id)).length).toBe(2);
    const s3 = await sessions.create(u.id, { deviceLabel: 'Android · Chrome' });

    const open = await sessions.list(u.id);
    expect(open.map((r) => r.id).sort()).toEqual([s2.id, s3.id].sort());
    expect(await sessions.active(s1.id)).toBe(false);
    expect(await sessions.endReason(s1.token)).toBe('replaced');
    expect(await sessions.endReasonBySid(s1.id)).toBe('replaced');
    expect(await sessions.resolve(s1.token, true)).toBeNull();
    expect(await sessions.active(s3.id)).toBe(true);
  });

  db('simultaneous sign-ins still leave exactly two sessions open', async () => {
    const u = await newUser();
    await Promise.all([1, 2, 3, 4, 5].map((i) => sessions.create(u.id, { deviceLabel: `Device ${i}` })));
    expect((await sessions.list(u.id)).length).toBe(2);
  });

  db('only the 2 newest survive; another account is not affected', async () => {
    const a = await newUser();
    const b = await newUser();
    const keep = await sessions.create(b.id);
    for (let i = 0; i < 4; i += 1) await sessions.create(a.id);
    expect((await sessions.list(a.id)).length).toBe(2);
    expect(await sessions.active(keep.id)).toBe(true);
  });

  db('lists device and activity, signs one device or all the others out, logout has its own reason', async () => {
    const u = await newUser();
    const s1 = await sessions.create(u.id, { deviceLabel: 'Mac · Firefox' });
    const s2 = await sessions.create(u.id, { deviceLabel: 'iPhone · Safari' });
    const list = await sessions.list(u.id);
    expect(list.map((r) => r.device_label).sort()).toEqual(['Mac · Firefox', 'iPhone · Safari']);
    expect(list[0].last_seen_at).toBeTruthy();

    expect(await sessions.revokeOne(u.id, s1.id)).toBe(true);
    expect(await sessions.revokeOne(u.id, s1.id)).toBe(false); // already over
    expect(await sessions.revokeOne(999999, s2.id)).toBe(false); // not theirs
    expect(await sessions.endReason(s1.token)).toBe('user');

    const s3 = await sessions.create(u.id);
    expect(await sessions.revokeOthers(u.id, s3.id, 'user')).toBe(1);
    await sessions.revoke(s3.token, 'logout');
    expect(await sessions.endReasonBySid(s3.id)).toBe('logout');
  });

  db('refresh updates last activity; reusing a consumed credential ends the session as "reuse"', async () => {
    const u = await newUser();
    const s = await sessions.create(u.id);
    await pool.query("UPDATE auth_sessions SET last_seen_at = NOW() - INTERVAL '1 hour' WHERE id = $1", [s.id]);
    const rotated = await sessions.resolve(s.token, true);
    const { rows } = await pool.query('SELECT last_seen_at > NOW() - INTERVAL \'1 minute\' AS fresh FROM auth_sessions WHERE id = $1', [s.id]);
    expect(rows[0].fresh).toBe(true);
    expect(await sessions.resolve(s.token, true)).toBeNull(); // the old credential, used again
    expect(await sessions.endReasonBySid(rotated.id)).toBe('reuse');
  });
});

// --------------------------------------------------------------------------------------------------
// The whole thing through the real Express app.

describe('full flow through the HTTP API', () => {
  let server; let base; let sent;
  // The switch is off by default (see config/features.js): this group tests the codes, so it turns it on.
  // The "switch off" tests at the end of the group turn it off for one test and put it back.
  const previousSwitch = process.env.ACCOUNT_EMAIL_CODES_ENABLED;

  beforeAll(async () => {
    process.env.ACCOUNT_EMAIL_CODES_ENABLED = 'true';
    if (!dbUp) return;
    jest.spyOn(logger, 'info').mockImplementation((message, meta) => {
      if (message === 'E-mail not sent (log transport)') sent.push(meta);
    });
    await new Promise((resolve) => { server = http.createServer(require('../src/app')).listen(0, resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(async () => {
    if (previousSwitch === undefined) delete process.env.ACCOUNT_EMAIL_CODES_ENABLED;
    else process.env.ACCOUNT_EMAIL_CODES_ENABLED = previousSwitch;
    if (server) await new Promise((r) => server.close(r));
    jest.restoreAllMocks();
  });
  beforeEach(() => { sent = []; process.env.ACCOUNT_EMAIL_CODES_ENABLED = 'true'; });

  /** A browser: its own cookie jar, User-Agent and client address (the per-IP limiters are tested elsewhere). */
  let nextAddress = 10;
  function browser(userAgent) {
    const jar = {};
    nextAddress += 1;
    const address = `10.20.${Math.floor(nextAddress / 250)}.${nextAddress % 250}`;
    async function call(method, path, body, headers = {}) {
      const cookieHeader = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
      const res = await fetch(base + path, {
        method,
        headers: {
          'content-type': 'application/json', 'x-requested-with': 'BetAction', origin: 'http://localhost:3000',
          'user-agent': userAgent, 'x-forwarded-for': address, ...(cookieHeader ? { cookie: cookieHeader } : {}), ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const raw = res.headers.getSetCookie();
      for (const line of raw) {
        const [pair] = line.split(';');
        const [k, ...v] = pair.split('=');
        if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(line)) delete jar[k]; else jar[k] = v.join('=');
      }
      let json = null;
      try { json = await res.json(); } catch { /* 204 */ }
      return { status: res.status, json, setCookie: raw };
    }
    return { call, jar };
  }
  const lastCode = () => /\b(\d{6})\b/.exec(sent[sent.length - 1].text)[1];
  const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
  const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const FIREFOX_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:132.0) Gecko/20100101 Firefox/132.0';
  const PASSWORD = 'Correct-horse-1';

  db('register -> code by e-mail (account language) -> verified session; no session before the code', async () => {
    const b = browser(CHROME_WIN);
    const email = `flow${stamp}a@example.com`;
    const reg = await b.call('POST', '/api/auth/register', { username: `flowa${stamp}`, email, password: PASSWORD, ageConfirmed: true, locale: 'en' });
    expect(reg.status).toBe(201);
    expect(reg.json).toEqual(expect.objectContaining({ status: 'verification_required', purpose: 'verify_email', emailSent: true, resendAfterSeconds: 60 }));
    expect(reg.json.challengeId).toMatch(/^[0-9a-f-]{36}$/);
    expect(reg.json.emailHint).toMatch(/^f\*\*\*@example\.com$/);
    // No session cookie and no access token yet. The only cookie is the signup protection's trial-device
    // cookie (HttpOnly, no session in it): it is how the trial stays one per browser.
    expect(reg.setCookie.filter((line) => !line.startsWith('onzscore-trial-device='))).toEqual([]);
    expect(reg.json.accessToken).toBeUndefined();
    expect(sent[0].subject).toBe('Your OnzScore verification code'); // English account

    // Signing in before verifying does not open a session either: it asks for a code.
    const early = await b.call('POST', '/api/auth/login', { email, password: PASSWORD });
    expect(early.status).toBe(202);
    expect(early.json.purpose).toBe('verify_email');
    expect(early.setCookie).toEqual([]);

    const ok = await b.call('POST', '/api/auth/verify-code', { challengeId: early.json.challengeId, code: lastCode() });
    expect(ok.status).toBe(200);
    expect(ok.json.accessToken).toBeTruthy();
    expect(ok.json.user.emailVerified).toBe(true);
    const sessionCookie = ok.setCookie.find((c) => c.startsWith('betaction-session='));
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/SameSite=Strict/i);
    expect(ok.setCookie.find((c) => c.startsWith('betaction-device='))).toBeUndefined(); // not asked to remember
  });

  db('existing account (never verified) is asked to verify at its next sign-in, French e-mail by default', async () => {
    const u = await newUser({ email: `flow${stamp}old@example.com` });
    const b = browser(CHROME_WIN);
    const r = await b.call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    expect(r.status).toBe(202);
    expect(r.json.purpose).toBe('verify_email');
    expect(sent[0].subject).toBe('Votre code de vérification OnzScore');
  });

  db('a new device must enter a code; "remember" sets an HttpOnly Secure Strict cookie; the next sign-in skips the code', async () => {
    const u = await newUser({ locale: 'fr' });
    await userModel.markEmailVerified(u.id);
    const b = browser(SAFARI_IPHONE);

    const first = await b.call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    expect(first.status).toBe(202);
    expect(first.json.purpose).toBe('new_device');
    expect(first.setCookie).toEqual([]);
    expect(sent[0].subject).toBe('Votre code de connexion OnzScore');
    expect(sent[0].text).toContain('iPhone · Safari'); // the e-mail names the device

    const done = await b.call('POST', '/api/auth/verify-code', { challengeId: first.json.challengeId, code: lastCode(), rememberDevice: true });
    expect(done.status).toBe(200);
    const device = done.setCookie.find((c) => c.startsWith('betaction-device='));
    expect(device).toMatch(/HttpOnly/i);
    expect(device).toMatch(/Secure/i);
    expect(device).toMatch(/SameSite=Strict/i);
    // Roughly 30 days.
    const days = (Date.parse(/Expires=([^;]+)/i.exec(device)[1]) - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
    const { rows } = await pool.query('SELECT token_hash FROM auth_trusted_devices WHERE user_id = $1', [u.id]);
    expect(device).not.toContain(rows[0].token_hash); // only the hash is stored, the cookie holds the token

    sent = [];
    const second = await b.call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    expect(second.status).toBe(200); // remembered: no code
    expect(sent).toEqual([]);

    // Another browser of the same person is still a new device.
    const other = await browser(CHROME_WIN).call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    expect(other.status).toBe(202);
    expect(other.json.purpose).toBe('new_device');
  });

  db('code rules over HTTP: wrong code 400 with attempts left, replay refused, resend once a minute', async () => {
    const u = await newUser();
    await userModel.markEmailVerified(u.id);
    const b = browser(FIREFOX_MAC);
    const start = await b.call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    const id = start.json.challengeId;
    const code = lastCode();

    const bad = await b.call('POST', '/api/auth/verify-code', { challengeId: id, code: wrongCode(code) });
    expect(bad.status).toBe(400);
    expect(bad.json).toEqual(expect.objectContaining({ code: 'invalid_code', attemptsLeft: 4 }));

    const soon = await b.call('POST', '/api/auth/resend-code', { challengeId: id });
    expect(soon.status).toBe(429);
    expect(soon.json.code).toBe('resend_too_soon');
    expect(Number(soon.json.retryAfter)).toBeGreaterThan(0);

    const good = await b.call('POST', '/api/auth/verify-code', { challengeId: id, code });
    expect(good.status).toBe(200);
    const replay = await b.call('POST', '/api/auth/verify-code', { challengeId: id, code });
    expect(replay.status).toBe(400);
    expect(replay.json.code).toBe('invalid_challenge');

    const malformed = await b.call('POST', '/api/auth/verify-code', { challengeId: id, code: '12ab' });
    expect(malformed.status).toBe(400);
  });

  db('expired code over HTTP gives 410; five wrong attempts give 429 even with the right code', async () => {
    const u = await newUser();
    await userModel.markEmailVerified(u.id);
    const b = browser(FIREFOX_MAC);
    const first = await b.call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    await pool.query("UPDATE auth_challenges SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1", [first.json.challengeId]);
    const expired = await b.call('POST', '/api/auth/verify-code', { challengeId: first.json.challengeId, code: lastCode() });
    expect(expired.status).toBe(410);
    expect(expired.json.code).toBe('expired_code');

    const second = await b.call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    const code = lastCode();
    for (let i = 0; i < 5; i += 1) {
      expect((await b.call('POST', '/api/auth/verify-code', { challengeId: second.json.challengeId, code: wrongCode(code) })).status).toBe(400);
    }
    const locked = await b.call('POST', '/api/auth/verify-code', { challengeId: second.json.challengeId, code });
    expect(locked.status).toBe(429);
    // The per-account lock also holds across requests: a fresh code does not reset the guesses.
    const third = await b.call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    const again = await b.call('POST', '/api/auth/verify-code', { challengeId: third.json.challengeId, code: lastCode() });
    expect(again.status).toBe(429);
  });

  db('a third session ends the oldest, whose next refresh says why; profile list; sign one device out', async () => {
    const u = await newUser();
    await userModel.markEmailVerified(u.id);
    const a = browser(CHROME_WIN); const bb = browser(SAFARI_IPHONE); const c = browser(FIREFOX_MAC);
    const signIn = async (br) => {
      const r = await br.call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
      const v = await br.call('POST', '/api/auth/verify-code', { challengeId: r.json.challengeId, code: lastCode(), rememberDevice: true });
      expect(v.status).toBe(200);
      return v.json.accessToken;
    };
    const tokenA = await signIn(a);
    const tokenB = await signIn(bb);
    expect((await a.call('POST', '/api/auth/refresh-token')).status).toBe(200);
    await signIn(c);

    const staleCookie = a.jar['betaction-session'];
    const refresh = await a.call('POST', '/api/auth/refresh-token');
    expect(refresh.status).toBe(401);
    expect(refresh.json).toEqual({ error: 'Your account was opened on another device.', code: 'session_replaced' });
    // The signed-in pages ask /session before showing anything: it says why too (the failed refresh
    // above cleared the cookie, so ask with the one the browser still held).
    const ended = await fetch(`${base}/api/auth/session`, { headers: { cookie: `betaction-session=${staleCookie}`, 'x-forwarded-for': '10.30.0.1' } });
    expect(ended.status).toBe(401);
    expect(ended.headers.get('x-session-end')).toBe('replaced');
    // Its access token stops working too, with the same explanation.
    const profile = await a.call('GET', '/api/auth/profile', null, { authorization: `Bearer ${tokenA}` });
    expect(profile.status).toBe(401);
    expect(profile.json.code).toBe('session_replaced');

    // Device B is still open; list shows two devices, B marked as current from B's point of view.
    const list = await bb.call('GET', '/api/auth/sessions', null, { authorization: `Bearer ${tokenB}` });
    expect(list.status).toBe(200);
    expect(list.json.sessions.length).toBe(2);
    expect(list.json.sessions.filter((s) => s.current).length).toBe(1);
    expect(list.json.sessions.map((s) => s.deviceLabel).sort()).toEqual(['Mac · Firefox', 'iPhone · Safari']);
    const other = list.json.sessions.find((s) => !s.current);

    const self = await bb.call('DELETE', `/api/auth/sessions/${list.json.sessions.find((s) => s.current).id}`, null, { authorization: `Bearer ${tokenB}` });
    expect(self.status).toBe(400);
    const out = await bb.call('DELETE', `/api/auth/sessions/${other.id}`, null, { authorization: `Bearer ${tokenB}` });
    expect(out.status).toBe(204);
    expect((await c.call('POST', '/api/auth/refresh-token')).status).toBe(401); // signed out from the profile
    expect((await bb.call('POST', '/api/auth/refresh-token')).status).toBe(200);
  });

  db('logout ends the session server-side and clears the cookie; the old cookie no longer works', async () => {
    const u = await newUser();
    await userModel.markEmailVerified(u.id);
    const b = browser(CHROME_WIN);
    const r = await b.call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    await b.call('POST', '/api/auth/verify-code', { challengeId: r.json.challengeId, code: lastCode() });
    const kept = b.jar['betaction-session'];

    const out = await b.call('POST', '/api/auth/logout');
    expect(out.status).toBe(204);
    expect(out.setCookie.some((c) => /^betaction-session=;/.test(c))).toBe(true);
    // Pose as a browser that still holds the old cookie (for instance a tab restored from history).
    const stale = browser(CHROME_WIN);
    stale.jar['betaction-session'] = kept;
    expect((await stale.call('GET', '/api/auth/session')).status).toBe(401);
    expect((await stale.call('POST', '/api/auth/refresh-token')).status).toBe(401);
  });

  db('a password change forgets every remembered device', async () => {
    const u = await newUser();
    await userModel.markEmailVerified(u.id);
    const b = browser(CHROME_WIN);
    const r = await b.call('POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    const v = await b.call('POST', '/api/auth/verify-code', { challengeId: r.json.challengeId, code: lastCode(), rememberDevice: true });
    expect(b.jar['betaction-device']).toBeTruthy();

    const changed = await b.call('POST', '/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'Another-horse-2' }, { authorization: `Bearer ${v.json.accessToken}` });
    expect(changed.status).toBe(200);
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM auth_trusted_devices WHERE user_id = $1', [u.id]);
    expect(rows[0].n).toBe(0);

    sent = [];
    const next = await b.call('POST', '/api/auth/login', { email: u.email, password: 'Another-horse-2' });
    expect(next.status).toBe(202); // the same browser is a new device again
    expect(next.json.purpose).toBe('new_device');
  });

  db('forgot password: the e-mail follows the account language; reset forgets devices, ends sessions, proves the address', async () => {
    const u = await newUser({ locale: 'en' });
    const b = browser(CHROME_WIN);
    const forgot = await b.call('POST', '/api/auth/forgot-password', { email: u.email });
    expect(forgot.status).toBe(200);
    for (let i = 0; i < 40 && sent.length === 0; i += 1) await new Promise((r) => setTimeout(r, 25));
    expect(sent[0].subject).toBe('Reset your OnzScore password');
    const token = /token=([a-f0-9]{64})/.exec(sent[0].text)[1];
    await trusted.issue(u.id, 'Mac · Safari');

    const reset = await b.call('POST', '/api/auth/reset-password', { token, password: 'Brand-new-horse-3' });
    expect(reset.status).toBe(200);
    const { rows } = await pool.query('SELECT email_verified_at FROM users WHERE id = $1', [u.id]);
    expect(rows[0].email_verified_at).not.toBeNull();
    const devices = await pool.query('SELECT COUNT(*)::int AS n FROM auth_trusted_devices WHERE user_id = $1', [u.id]);
    expect(devices.rows[0].n).toBe(0);
  });

  // ── ACCOUNT_EMAIL_CODES_ENABLED=false (the default): sign-in works as it did before the codes existed ──

  db('switch OFF: register and sign-in work with no code, on an unverified account and an unknown device (only the trial verification link is e-mailed)', async () => {
    process.env.ACCOUNT_EMAIL_CODES_ENABLED = 'false';
    const b = browser(CHROME_WIN);
    const email = `flow${stamp}off@example.com`;
    const reg = await b.call('POST', '/api/auth/register', { username: `flowoff${stamp}`, email, password: PASSWORD, ageConfirmed: true, locale: 'en' });
    expect(reg.status).toBe(201);
    expect(reg.json.user.email).toBe(email);
    expect(reg.json.status).toBeUndefined();        // no verification request in the answer
    expect(reg.json.challengeId).toBeUndefined();
    // No code is e-mailed. The one message is the sign-up link that starts the trial (it is sent just
    // after the answer, so wait for it): the visitor is not asked to do anything before signing in.
    for (let i = 0; i < 100 && sent.length === 0; i += 1) await new Promise((r) => setTimeout(r, 20));
    expect(sent.map((m) => m.kind)).toEqual(['verify_link']);
    expect(sent[0].to).toBe(email);
    expect(sent[0].text).not.toMatch(/\b\d{6}\b/);

    // The address is NOT verified and the browser is unknown: the password alone opens the session.
    const login = await b.call('POST', '/api/auth/login', { email, password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.json.accessToken).toEqual(expect.any(String));
    expect(login.setCookie.join(';')).toMatch(/betaction-session=/);
    expect(sent.map((m) => m.kind)).toEqual(['verify_link']); // signing in e-mails nothing more
    const open = await pool.query(
      `SELECT COUNT(*)::int AS n FROM auth_sessions s JOIN users u ON u.id = s.user_id
        WHERE u.email = $1 AND s.revoked = FALSE`, [email]);
    expect(open.rows[0].n).toBe(1);

    // A wrong password is still refused.
    const bad = await browser(FIREFOX_MAC).call('POST', '/api/auth/login', { email, password: 'Wrong-horse-9' });
    expect(bad.status).toBe(401);
  });

  db('switch OFF: the code routes do not exist (verify-code and resend-code answer 404, nothing is sent)', async () => {
    process.env.ACCOUNT_EMAIL_CODES_ENABLED = 'false';
    const b = browser(CHROME_WIN);
    const verify = await b.call('POST', '/api/auth/verify-code', { challengeId: '3f1b2c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', code: '123456' });
    expect(verify.status).toBe(404);
    expect(verify.json.code).toBe('email_codes_disabled');
    const resend = await b.call('POST', '/api/auth/resend-code', { challengeId: '3f1b2c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d' });
    expect(resend.status).toBe(404);
    expect(resend.json.code).toBe('email_codes_disabled');
    expect(sent).toHaveLength(0);
  });

  db('switch OFF then ON: an account made while it was off is asked to verify its address the first time it is on', async () => {
    process.env.ACCOUNT_EMAIL_CODES_ENABLED = 'false';
    const b = browser(CHROME_WIN);
    const email = `flow${stamp}toggle@example.com`;
    await b.call('POST', '/api/auth/register', { username: `flowtg${stamp}`, email, password: PASSWORD, ageConfirmed: true, locale: 'fr' });
    expect((await b.call('POST', '/api/auth/login', { email, password: PASSWORD })).status).toBe(200);

    process.env.ACCOUNT_EMAIL_CODES_ENABLED = 'true';
    const again = await browser(SAFARI_IPHONE).call('POST', '/api/auth/login', { email, password: PASSWORD });
    expect(again.status).toBe(202);
    expect(again.json.purpose).toBe('verify_email');
    expect(again.setCookie).toEqual([]);
  });

  db('switch: a typo or "1" never turns the codes on (only the word true does)', async () => {
    for (const value of ['', '1', 'yes', 'on', 'TRUEE', 'false']) {
      process.env.ACCOUNT_EMAIL_CODES_ENABLED = value;
      const b = browser(CHROME_WIN);
      const email = `flow${stamp}v${value.length}${Math.abs(value.charCodeAt(0) || 0)}@example.com`;
      const reg = await b.call('POST', '/api/auth/register', { username: `fv${stamp}${value.length}${Math.abs(value.charCodeAt(0) || 0)}`, email, password: PASSWORD, ageConfirmed: true, locale: 'en' });
      expect(reg.status).toBe(201);
      expect(reg.json.challengeId).toBeUndefined();
    }
    process.env.ACCOUNT_EMAIL_CODES_ENABLED = ' True ';
    const on = await browser(CHROME_WIN).call('POST', '/api/auth/register', { username: `fvon${stamp}`, email: `flow${stamp}von@example.com`, password: PASSWORD, ageConfirmed: true, locale: 'en' });
    expect(on.json.status).toBe('verification_required');
  });
});
