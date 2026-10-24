'use strict';
const { createHash } = require('node:crypto');
const { APPROVED_PROVIDERS, createEndpointPolicy } = require('../../src/services/pushEndpointPolicy');
const policy = createEndpointPolicy(APPROVED_PROVIDERS);
function requireGate(actual, expected) {
  if (actual !== expected) throw new Error('AUTHORIZATION_REQUIRED');
}
function approveHost(host) {
  if (typeof host !== 'string' || !/^[a-z0-9.-]+$/.test(host)) throw new Error('INVALID_HOST');
  if (policy.validateUrl('https://' + host + '/').hostname !== host) throw new Error('INVALID_HOST');
  return host;
}
function subscriptionFingerprint(subscription) {
  return createHash('sha256').update(JSON.stringify({
    endpoint: subscription.endpoint,
    p256dh: subscription.keys?.p256dh,
    auth: subscription.keys?.auth,
  })).digest('hex');
}
function reportFailure() {
  // Never forward raw exceptions, URL-bearing messages, or response bodies.
  console.log(JSON.stringify({ok:false, category:'FIXTURE_OPERATION_FAILED'}));
  process.exitCode = 1;
}
module.exports = { requireGate, approveHost, subscriptionFingerprint, reportFailure, policy };
