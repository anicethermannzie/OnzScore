'use strict';
const webpush = require('web-push');
const { requireGate, reportFailure } = require('./fixture-safety');
function prepareCredentials(confirmation) {
  requireGate(confirmation, 'GENERATE_DISPOSABLE_VAPID_IN_MEMORY');
  const keys = webpush.generateVAPIDKeys();
  // Caller owns this in-memory value. Never serialize, log, or persist it.
  return Object.freeze({publicKey:keys.publicKey, privateKey:keys.privateKey});
}
module.exports = { prepareCredentials };
if (require.main === module) {
  // A standalone process cannot safely transfer the private key by stdout.
  // Use the reviewed in-memory API through a separately approved coordinator.
  reportFailure();
}
