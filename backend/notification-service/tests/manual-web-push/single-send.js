'use strict';
const { reportFailure } = require('./fixture-safety');

// Deliberately unavailable until a separately authorized coordinator can prove
// in-memory credential provenance and same-session browser enrollment.
// No input, private key, confirmation string, or alleged session object can
// enable delivery. No transport or web-push sender is loaded here.
async function singleSend() {
  throw new Error('COORDINATOR_SESSION_BINDING_REQUIRED');
}

module.exports = { singleSend };
if (require.main === module) reportFailure();
