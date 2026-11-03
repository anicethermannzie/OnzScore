// Disposable PostgreSQL, no published ports/network, no production credentials.
// Executes the actual activeForClaims query against the repository schema.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs'), path = require('node:path');
const name = 'matchwise-h2-test-' + randomUUID();
const sid = randomUUID();
let created = false;
function sql(input) {
  return execFileSync('docker', ['exec', '-i', name, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
    { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}
const databasePath = require.resolve('../src/config/database');
const query = async (statement, args) => {
  const ids = args[0].map(id => `'${id}'`).join(',');
  const users = args[1].map(id => Number(id)).join(',');
  const output = sql(`PREPARE introspect(uuid[],integer[]) AS ${statement};
    EXECUTE introspect(ARRAY[${ids}]::uuid[],ARRAY[${users}]::integer[]);`);
  return { rows: output.split('\n').filter(line => line.includes('|')).map(line => {
    const [id, user_id, plan] = line.split('|'); return { id, user_id: Number(user_id), plan };
  }) };
};
require.cache[databasePath] = { exports: { pool: {}, sessionPool: { query } } };
const { activeForClaims } = require('../src/models/sessionModel');
before(async () => {
  execFileSync('docker', ['run', '--pull', 'never', '--rm', '-d', '--name', name, '--network', 'none',
    '--tmpfs', '/var/lib/postgresql/data', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:16-alpine'], { stdio: 'pipe' });
  created = true;
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { sql('SELECT 1'); ready = true; break; } catch { await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  assert(ready, 'Disposable PostgreSQL did not become ready');
  for (const file of fs.readdirSync(path.join(__dirname, '../migrations')).filter(file => file.endsWith('.sql')).sort()) {
    sql(fs.readFileSync(path.join(__dirname, '../migrations', file), 'utf8'));
  }
  sql(`INSERT INTO users (id,username,email,password_hash,plan) VALUES (7,'synthetic','synthetic@example.test','unused-test-hash','vip');
    INSERT INTO auth_sessions (id,user_id,expires_at) VALUES ('${sid}',7,NOW()+INTERVAL '1 hour');`);
});
after(() => { if (created) execFileSync('docker', ['rm', '-f', name], { stdio: 'pipe' }); });
async function plan() { return (await activeForClaims([{ sid, id: 7 }]))[0]?.plan; }
test('the 3-day registration trial is VIP while it lasts, then free; a paid subscription is VIP', async () => {
  assert.equal(await plan(), 'free');
  sql("UPDATE users SET trial_ends_at=NOW()+INTERVAL '3 days' WHERE id=7;");
  assert.equal(await plan(), 'vip');
  sql("UPDATE users SET trial_ends_at=NOW()-INTERVAL '1 minute' WHERE id=7;");
  assert.equal(await plan(), 'free');
  sql("INSERT INTO subscriptions (user_id,stripe_customer_id,stripe_subscription_id,status,current_period_end) VALUES (7,'synthetic-customer','synthetic-subscription','active',NOW()+INTERVAL '1 hour');");
  assert.equal(await plan(), 'vip');
});
test('authorized Stripe trial is VIP, but expired and non-authorized states are free', async () => {
  sql("UPDATE subscriptions SET status='trialing';"); assert.equal(await plan(), 'vip');
  sql("UPDATE subscriptions SET current_period_end=NOW()-INTERVAL '1 second';"); assert.equal(await plan(), 'free');
  for (const status of ['past_due', 'canceled', 'unpaid', 'incomplete']) {
    sql(`UPDATE subscriptions SET status='${status}',current_period_end=NOW()+INTERVAL '1 hour';`);
    assert.equal(await plan(), 'free');
  }
  sql("UPDATE subscriptions SET status='active',current_period_end=NULL;"); assert.equal(await plan(), 'free');
});
test('a committed downgrade is visible to the next query; SQL preserves session ownership', async () => {
  sql("UPDATE subscriptions SET status='active',current_period_end=NOW()+INTERVAL '1 hour'; UPDATE users SET plan='vip' WHERE id=7;");
  assert.equal(await plan(), 'vip');
  sql("BEGIN; UPDATE users SET plan='free' WHERE id=7; UPDATE subscriptions SET status='canceled'; COMMIT;");
  assert.equal(await plan(), 'free');
  assert.deepEqual(await activeForClaims([{ sid, id: 8 }]), []);
});
test('revoked, expired and deleted-user sessions are rejected by real PostgreSQL', async () => {
  sql(`UPDATE auth_sessions SET revoked=TRUE WHERE id='${sid}';`); assert.equal(await plan(), undefined);
  sql(`UPDATE auth_sessions SET revoked=FALSE,expires_at=NOW()-INTERVAL '1 second' WHERE id='${sid}';`); assert.equal(await plan(), undefined);
  sql(`UPDATE auth_sessions SET expires_at=NOW()+INTERVAL '1 hour' WHERE id='${sid}'; DELETE FROM users WHERE id=7;`); assert.equal(await plan(), undefined);
});
