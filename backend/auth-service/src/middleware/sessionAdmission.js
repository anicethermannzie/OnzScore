'use strict';
const defaults = require('../config/sessionValidation');

function createAdmission(limits = defaults) {
  let active = 0, credits = limits.burst, previous = Date.now();
  function admit(req, res, next) {
    const now = Date.now();
    credits = Math.min(limits.burst, credits + Math.max(0, now - previous) * limits.rate / 1000);
    previous = now;
    if (credits < 1) return res.set('Retry-After', '1').status(429).json({ error: 'Session validation busy' });
    credits--;
    if (active >= limits.concurrent) return res.set('Retry-After', '1').status(503).json({ error: 'Session validation busy' });
    active++;
    let started = false, released = false;
    const timer = setTimeout(() => {
      if (!started && !res.headersSent) {
        res.once('finish', () => req.destroy());
        res.status(408).json({ error: 'Session validation request timed out' });
      }
    }, limits.bodyTimeout ?? defaults.bodyTimeout);
    function release() {
      if (released) return;
      released = true; clearTimeout(timer); active--;
    }
    // An aborted HTTP request must not free a slot while its query still runs.
    res.once('finish', () => { if (!started) release(); });
    req.once('aborted', () => { if (!started) release(); });
    req.sessionValidationAdmission = {
      start() { clearTimeout(timer); if (released || res.headersSent) return false; started = true; return true; },
      release,
    };
    next();
  }
  return { admit, stats: () => ({ active }) };
}
module.exports = { createAdmission };
