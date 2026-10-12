'use strict';

function positive(name, fallback, ceiling) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > ceiling) throw new Error(`Invalid ${name}`);
  return value;
}

function createSessionValidator({
  maxConcurrent = positive('SESSION_VALIDATION_CONCURRENCY', 2, 32),
  maxPending = positive('SESSION_VALIDATION_MAX_PENDING', 2000, 10000),
  queueTimeoutMs = positive('SESSION_VALIDATION_QUEUE_TIMEOUT_MS', 500, 1000),
  requestTimeoutMs = positive('SESSION_VALIDATION_REQUEST_TIMEOUT_MS', 1500, 5000),
  fetchStatus = (...args) => fetch(...args),
} = {}) {
  if (queueTimeoutMs + requestTimeoutMs > 2000) throw new Error('Session validation deadline exceeds 2000ms');
  // Only undispatched entries are shared. A dispatched batch owns its promises.
  const pending = new Map();
  let scheduled = false, active = 0, expiryTimer;
  const metrics = { peakActive: 0, peakPending: 0, saturated: 0, queueExpired: 0, requests: 0 };
  function schedule() {
    if (!scheduled) { scheduled = true; setImmediate(dispatch); }
  }
  function armExpiry() {
    clearTimeout(expiryTimer);
    const first = pending.values().next().value;
    if (!first) return;
    expiryTimer = setTimeout(() => {
      const now = Date.now();
      for (const [token, entry] of pending) {
        if (entry.deadline > now) break;
        pending.delete(token); metrics.queueExpired++; entry.resolve(false);
      }
      armExpiry();
    }, Math.max(0, first.deadline - Date.now()));
  }
  async function send(entries) {
    let decisions = entries.map(() => false);
    try {
      const key = process.env.INTERNAL_API_KEY;
      if (!key || key.length < 32) throw new Error('Internal authentication unavailable');
      metrics.requests++;
      const response = await fetchStatus(new URL('/internal/session-status', process.env.AUTH_SERVICE_URL || 'http://localhost:3001'), {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Internal-Api-Key': key },
        body: JSON.stringify({ tokens: entries.map(([token]) => token) }),
        signal: AbortSignal.timeout(requestTimeoutMs), redirect: 'error',
      });
      if (!response.ok) throw new Error('Session validation unavailable');
      const result = await response.json();
      if (!Array.isArray(result.active) || result.active.length !== entries.length ||
          result.active.some(value => typeof value !== 'boolean')) throw new Error('Invalid response');
      // Older authorities remain usable for session-only callers. Missing or
      // malformed entitlement metadata can never authorize prediction delivery.
      const plans = Array.isArray(result.plans) && result.plans.length === entries.length
        ? result.plans : [];
      decisions = result.active.map((isActive, index) => ({ active: isActive,
        plan: isActive && ['free', 'vip'].includes(plans[index]) ? plans[index] : null }));
    } catch { /* Fail closed; never log credentials or upstream details. */ }
    finally {
      entries.forEach(([, entry], index) => entry.resolve(decisions[index]));
      active--;
      if (pending.size) schedule();
    }
  }
  function dispatch() {
    scheduled = false;
    while (active < maxConcurrent && pending.size) {
      const entries = [];
      for (const [token, entry] of pending) {
        pending.delete(token);
        if (Date.now() >= entry.deadline) { metrics.queueExpired++; entry.resolve(false); continue; }
        entries.push([token, entry]);
        if (entries.length === 100) break;
      }
      if (!entries.length) continue;
      active++;
      metrics.peakActive = Math.max(metrics.peakActive, active);
      void send(entries);
    }
    armExpiry();
  }
  function validation(token, entitlement) {
    const denied = () => Promise.resolve(entitlement ? null : false);
    if (typeof token !== 'string' || !token || token.length > 4096) return denied();
    if (pending.has(token)) return pending.get(token)[entitlement ? 'entitlementPromise' : 'promise'];
    if (pending.size >= maxPending) { metrics.saturated++; return denied(); }
    let resolveSession, resolveEntitlement;
    const promise = new Promise(done => { resolveSession = done; });
    const entitlementPromise = new Promise(done => { resolveEntitlement = done; });
    const resolve = decision => {
      resolveSession(decision?.active === true);
      resolveEntitlement(decision?.active === true && decision.plan ? { plan: decision.plan } : null);
    };
    const entry = { promise, entitlementPromise, resolve, deadline: Date.now() + queueTimeoutMs };
    pending.set(token, entry);
    if (pending.size === 1) armExpiry();
    metrics.peakPending = Math.max(metrics.peakPending, pending.size);
    schedule();
    return entitlement ? entitlementPromise : promise;
  }
  return { validateSession: token => validation(token, false),
    validateEntitlement: token => validation(token, true),
    stats: () => ({ ...metrics, active, pending: pending.size }) };
}

const validator = createSessionValidator();
module.exports = { ...validator, createSessionValidator };
