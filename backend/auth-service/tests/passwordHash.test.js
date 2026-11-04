/**
 * passwordHash with the REAL bcryptjs: the dummy hash and the cost policy only
 * mean something if they hold against the real library.
 */

const bcrypt = require('bcryptjs');
const { BCRYPT_COST, DUMMY_HASH, hashPassword, needsRehash } = require('../src/utils/passwordHash');

test('new hashes use cost 12 and verify', async () => {
  const hash = await hashPassword('Correct-horse-1');

  expect(BCRYPT_COST).toBe(12);
  expect(bcrypt.getRounds(hash)).toBe(12);
  expect(await bcrypt.compare('Correct-horse-1', hash)).toBe(true);
  expect(needsRehash(hash)).toBe(false);
});

test('a cost 10 hash is flagged for upgrade, a malformed value is left alone', () => {
  const legacy = bcrypt.hashSync('Correct-horse-1', 10);

  expect(needsRehash(legacy)).toBe(true);
  expect(needsRehash('not-a-bcrypt-hash')).toBe(false);
});

test('the dummy hash is valid, at the current cost, and matches nothing realistic', async () => {
  expect(bcrypt.getRounds(DUMMY_HASH)).toBe(BCRYPT_COST);
  expect(await bcrypt.compare('Correct-horse-1', DUMMY_HASH)).toBe(false);
  expect(await bcrypt.compare('', DUMMY_HASH)).toBe(false);
});
