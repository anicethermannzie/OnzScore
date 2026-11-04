'use strict';

const bcrypt = require('bcryptjs');

// Cost for every NEW hash. Existing hashes (cost 10) keep working and are
// upgraded to this cost the next time their owner signs in.
const BCRYPT_COST = 12;

// A fixed, valid hash at the current cost, used to burn the same time as a real
// check when there is no usable account (unknown e-mail, locked address).
// It hashes a throw-away string nobody knows, so it never matches anything.
const DUMMY_HASH = '$2a$12$jyLV2hm4hqRm2KGxyoXkhOrAmbV0PxONomyPYNDYsRNcNJ9lqI/6a';

function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_COST);
}

/** True when a stored hash was made with a lower cost than the current one. */
function needsRehash(storedHash) {
  try {
    return bcrypt.getRounds(storedHash) < BCRYPT_COST;
  } catch {
    // Not a bcrypt hash we can read: leave it alone, the login check decides.
    return false;
  }
}

module.exports = { BCRYPT_COST, DUMMY_HASH, hashPassword, needsRehash };
