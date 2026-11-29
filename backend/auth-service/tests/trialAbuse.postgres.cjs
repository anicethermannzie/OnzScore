'use strict';
// Disposable database only. Real HTTP -> guard -> models -> PostgreSQL; SES is stubbed in-process.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { pool, sessionPool } = require('../src/config/database');
const verification = require('../src/models/emailVerificationModel');
const users = require('../src/models/userModel');
const sessions = require('../src/models/sessionModel');
const { emailHash, digest } = require('../src/utils/trialIdentity');
const { runMigrations } = require('../src/config/migrate');
const sent = new Map();
// Codes are off by default, so signup e-mails the trial verification link through the shared mailer.
require('../src/services/mailer').sendTrialVerificationLink = async (user, url) => { sent.set(user.email, url); };
const app = require('../src/app');
const ids = [];
let server;

(async () => {
  assert(['localhost', '127.0.0.1'].includes(process.env.DB_HOST), 'localhost test database required');
  assert(/(_test|_abuse_lab)$/.test(process.env.DB_NAME), 'test database name required');
  await runMigrations();
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'BetAction' };
  const post = async (path, body, cookie = '') => {
    const response = await fetch(origin + '/api/auth/' + path, { method: 'POST', headers: { ...headers, Cookie: cookie }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  };
  const security = await fetch(origin + '/api/auth/registration-security');
  const cookie = security.headers.get('set-cookie').split(';')[0];
  const prefix = randomUUID().replaceAll('-', '').slice(0, 12);
  const register = async suffix => {
    const email = `abuse${prefix}${suffix}@example.com`;
    sent.delete(email);
    const result = await post('register', { username: `abuse${prefix}${suffix}`, email, password: 'LabPassword1!', ageConfirmed: true }, cookie);
    assert.equal(result.status, 201, JSON.stringify(result.data));
    ids.push(result.data.user.id);
    assert.equal(result.data.user.trialEndsAt, null);
    assert.equal(result.data.user.emailVerificationRequired, true);
    for (let attempt = 0; attempt < 100 && !sent.has(email); attempt++) await new Promise(resolve => setTimeout(resolve, 10));
    assert(sent.has(email), 'verification email was dispatched to the stub');
    const link = new URL(sent.get(email));
    assert.equal(link.search, '', 'verification token must not appear in server access logs');
    return { email, id: result.data.user.id, token: new URLSearchParams(link.hash.slice(1)).get('token') };
  };
  const first = await register('a');
  const session = await sessions.create(first.id);
  assert.equal((await sessions.activeForClaims([{ id: first.id, sid: session.id }]))[0].plan, 'free');
  const granted = await post('verify-email', { token: first.token });
  assert.deepEqual(granted, { status: 200, data: { verified: true, trialGranted: true } });
  assert.equal((await sessions.activeForClaims([{ id: first.id, sid: session.id }]))[0].plan, 'vip');
  const until = +(new Date((await users.findById(first.id)).trial_ends_at));
  const remaining = Number((await pool.query('SELECT EXTRACT(EPOCH FROM (trial_ends_at-NOW())) AS remaining FROM users WHERE id=$1', [first.id])).rows[0].remaining);
  assert(remaining > 71 * 3600 && remaining <= 72 * 3600);
  assert.equal((await post('verify-email', { token: first.token })).status, 400);
  assert.equal(+(new Date((await users.findById(first.id)).trial_ends_at)), until);
  const second = await register('b');
  assert.deepEqual((await post('verify-email', { token: second.token })).data, { verified: true, trialGranted: false });
  await users.remove(first.id);
  const third = await register('a');
  assert.equal((await post('verify-email', { token: third.token })).data.trialGranted, false);

  // Two different accounts race for one device: exactly one claim succeeds.
  const device = digest('race:' + prefix);
  const create = async suffix => {
    const email = `race${prefix}${suffix}@example.invalid`;
    const user = await users.create({ username: `race${prefix}${suffix}`, email, passwordHash: 'not-a-real-password', trialEmailHash: emailHash(email), trialDeviceHash: device });
    ids.push(user.id); return verification.createToken(user.id);
  };
  const tokens = await Promise.all([create('a'), create('b')]);
  const races = await Promise.all(tokens.map(token => verification.consume(token)));
  assert.equal(races.filter(result => result.trialGranted).length, 1);

  // Historical users keep access, and their email eligibility is backfilled.
  const legacyEmail = `legacy${prefix}@example.invalid`;
  const legacy = (await pool.query(`INSERT INTO users(username,email,password_hash,trial_ends_at) VALUES($1,$2,'test',NOW()+INTERVAL '1 day') RETURNING id`, [`legacy${prefix}`, legacyEmail])).rows[0];
  ids.push(legacy.id); await verification.backfillTrialClaims();
  assert((await users.findById(legacy.id)).trial_ends_at);
  assert.equal((await users.findById(legacy.id)).email_verification_required, false);
  await users.remove(legacy.id);
  const replacement = await users.create({ username: `legacy${prefix}`, email: legacyEmail, passwordHash: 'test', trialEmailHash: emailHash(legacyEmail), trialDeviceHash: digest('new-device:' + prefix) });
  ids.push(replacement.id);
  assert.equal((await verification.consume(await verification.createToken(replacement.id))).trialGranted, false);
  // E-mailed codes ON (ACCOUNT_EMAIL_CODES_ENABLED=true): the 6-digit code is the verification, no second
  // e-mail with a link is sent, and entering the code claims the same eligible trial.
  const codes = new Map();
  const mailer = require('../src/services/mailer');
  mailer.sendEmailVerificationCode = async (user, code) => { codes.set(user.email, code); };
  process.env.ACCOUNT_EMAIL_CODES_ENABLED = 'true';
  try {
    const freshDevice = (await fetch(origin + '/api/auth/registration-security')).headers.get('set-cookie').split(';')[0];
    const codeEmail = `abuse${prefix}code@example.com`;
    const reg = await post('register', { username: `abuse${prefix}code`, email: codeEmail, password: 'LabPassword1!', ageConfirmed: true }, freshDevice);
    assert.equal(reg.status, 201, JSON.stringify(reg.data));
    ids.push(reg.data.user.id);
    assert.equal(reg.data.status, 'verification_required');
    assert.equal(reg.data.user.trialEndsAt, null, 'no trial before the code is entered');
    assert(codes.has(codeEmail), 'the code was e-mailed');
    assert(!sent.has(codeEmail), 'no verification link is e-mailed when codes are on');
    const verified = await post('verify-code', { challengeId: reg.data.challengeId, code: codes.get(codeEmail), rememberDevice: false }, freshDevice);
    assert.equal(verified.status, 200, JSON.stringify(verified.data));
    const codeUser = await users.findById(reg.data.user.id);
    assert(codeUser.email_verified_at, 'address verified by the code');
    assert.equal(codeUser.email_verification_required, false);
    const codeRemaining = Number((await pool.query('SELECT EXTRACT(EPOCH FROM (trial_ends_at-NOW())) AS remaining FROM users WHERE id=$1', [codeUser.id])).rows[0].remaining);
    assert(codeRemaining > 71 * 3600 && codeRemaining <= 72 * 3600, 'the code claimed the 72h trial');
    // The same address cannot claim a second trial through the other way of verifying.
    assert.equal((await users.markEmailVerified(codeUser.id)).trialGranted, false);
  } finally {
    process.env.ACCOUNT_EMAIL_CODES_ENABLED = 'false';
  }

  // Renumbered migration: a database that already applied it under its old name (016_trial_abuse.sql, before
  // 016-018 of the account security work took those numbers) runs 019 again without error and loses nothing.
  const usersBefore = Number((await pool.query('SELECT COUNT(*) AS n FROM users')).rows[0].n);
  await pool.query("DELETE FROM schema_migrations WHERE version = '019_trial_abuse.sql'");
  await pool.query("INSERT INTO schema_migrations(version) VALUES ('016_trial_abuse.sql') ON CONFLICT DO NOTHING");
  try {
    await runMigrations();
    assert.equal((await pool.query("SELECT 1 FROM schema_migrations WHERE version = '019_trial_abuse.sql'")).rowCount, 1);
    assert.equal(Number((await pool.query('SELECT COUNT(*) AS n FROM users')).rows[0].n), usersBefore);
  } finally {
    await pool.query("DELETE FROM schema_migrations WHERE version = '016_trial_abuse.sql'");
  }
  console.log('PASS: real HTTP verification, no pre-verification VIP, 72h trial, single-use token, browser/email/delete bypass prevention, concurrent claim and legacy access, trial claimed by the e-mailed code, renumbered migration replays safely');
})().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(async () => {
  if (ids.length) await pool.query('DELETE FROM users WHERE id=ANY($1::int[])', [ids]);
  if (server) await new Promise(resolve => server.close(resolve));
  await Promise.all([pool.end(), sessionPool.end()]);
});
