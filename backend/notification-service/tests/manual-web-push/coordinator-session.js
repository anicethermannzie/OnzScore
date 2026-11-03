'use strict';
const crypto = require('node:crypto');
const STATES = Object.freeze(['AwaitingPair','Paired','Armed','Enrolling','Bound','Sending','Completed','Failed','Closed']);
const denied = () => new Error('SESSION_REJECTED');
function createSession({origin, approvePair, randomBytes = crypto.randomBytes,
  now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
  pairingMs = 30000, lifetimeMs = 600000}) {
  const url = new URL(origin);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' ||
      !url.port || url.origin !== origin || typeof approvePair !== 'function' ||
      typeof randomBytes !== 'function' || typeof now !== 'function' ||
      typeof setTimer !== 'function' || typeof clearTimer !== 'function' ||
      !Number.isInteger(pairingMs) || pairingMs < 1 || pairingMs > 30000 ||
      !Number.isInteger(lifetimeMs) || lifetimeMs < pairingMs || lifetimeMs > 600000) throw denied();
  let state = 'AwaitingPair', challenge, capability, pairTimer, lifetimeTimer;
  const created = now();
  const cancellation = new AbortController();
  function close() {
    state = 'Closed'; capability = undefined;
    if (challenge) challenge.requestId = undefined;
    challenge = undefined;
    clearTimer(pairTimer); clearTimer(lifetimeTimer);
    cancellation.abort();
  }
  function fresh() {
    if (state === 'Closed' || now() - created >= lifetimeMs ||
        (challenge && now() >= challenge.expires)) { close(); throw denied(); }
  }
  function randomHex(bytes) {
    const value = randomBytes(bytes);
    if (!Buffer.isBuffer(value) || value.length !== bytes) throw denied();
    return value.toString('hex');
  }
  lifetimeTimer = setTimer(close, lifetimeMs);
  function createChallenge(requestId, requestOrigin) {
    fresh();
    if (state !== 'AwaitingPair' || challenge || requestOrigin !== origin ||
        typeof requestId !== 'string' || !/^[a-f0-9]{64}$/.test(requestId)) throw denied();
    // The browser's random requestId proves continuity, not operation authority.
    // Reserve synchronously before randomness or callbacks. One challenge per session.
    challenge = {requestId, waiting:false, expires:now() + pairingMs};
    try {
      challenge.label = randomHex(8);
      pairTimer = setTimer(close, pairingMs);
      return Object.freeze({label:challenge.label});
    } catch { close(); throw denied(); }
  }
  async function pair(label, requestId, requestOrigin) {
    fresh();
    if (state !== 'AwaitingPair' || !challenge || challenge.waiting ||
        requestOrigin !== origin || label !== challenge.label ||
        typeof requestId !== 'string' || !/^[a-f0-9]{64}$/.test(requestId) ||
        !crypto.timingSafeEqual(Buffer.from(requestId,'hex'), Buffer.from(challenge.requestId,'hex'))) throw denied();
    const pending = challenge;
    pending.waiting = true; // Reserve the sole waiting response before awaiting approval.
    let onAbort;
    try {
      const approved = await Promise.race([
        Promise.resolve().then(() => {
          fresh();
          if (challenge !== pending || cancellation.signal.aborted) throw denied();
          return approvePair(Object.freeze({label:pending.label, origin, signal:cancellation.signal}));
        }),
        new Promise((_,reject) => {
          onAbort = () => reject(denied());
          cancellation.signal.addEventListener('abort',onAbort,{once:true});
          if (cancellation.signal.aborted) onAbort();
        }),
      ]);
      fresh();
      if (approved !== true || challenge !== pending || state !== 'AwaitingPair') throw denied();
      capability = randomHex(32);
      pending.requestId = undefined; challenge = undefined;
      clearTimer(pairTimer); state = 'Paired';
      return Object.freeze({capability,operation:'close'});
    } catch { close(); throw denied(); }
    finally { if (onAbort) cancellation.signal.removeEventListener('abort',onAbort); }
  }
  function consumeClose(value, requestOrigin) {
    fresh();
    if (state !== 'Paired' || requestOrigin !== origin ||
        typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value) || !capability ||
        !crypto.timingSafeEqual(Buffer.from(value,'hex'), Buffer.from(capability,'hex'))) throw denied();
    capability = undefined;
    close();
    return Object.freeze({closed:true});
  }
  return Object.freeze({createChallenge,pair,consumeClose,close,state:() => state});
}
module.exports = {createSession,STATES};
