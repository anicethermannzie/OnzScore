'use strict';

const attempts = require('../models/authAttemptModel');
const { digest, deviceIdentity } = require('../utils/trialIdentity');
const { frontendOrigin } = require('../utils/frontendOrigin');

function configuration(req, res) {
  deviceIdentity(req, res);
  return res.json({ emailVerificationRequired: true, turnstileRequired: process.env.NODE_ENV === 'production' || Boolean(process.env.TURNSTILE_SECRET_KEY) });
}

async function guard(req, res, next) {
  try {
    const count = await attempts.hit(`signup:${digest(req.ip || 'unknown')}`, 3600);
    if (Math.random() < 0.01) void attempts.purgeStale().catch(() => {});
    // Count successful AND failed submissions, persist across workers/restarts.
    if (count > 20) {
      res.set('Retry-After', '3600');
      return res.status(429).json({ error: 'Too many registrations. Please try again later.' });
    }
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (process.env.NODE_ENV === 'production' && !secret) throw new Error('Challenge secret is required');
    if (secret) {
      const testKey = /^[123]x0+AA$/.test(secret);
      if (testKey && process.env.NODE_ENV === 'production') throw new Error('Test challenge keys are forbidden in production');
      const token = req.body.turnstileToken;
      if (!token) return res.status(400).json({ error: 'Please complete the security check.' });
      // Cloudflare reuse detection is eventually consistent; reserve locally
      // across workers as well. Official dummy tokens are intentionally reusable.
      if (!testKey && await attempts.hit(`challenge:${digest(token)}`, 300) > 1) {
        return res.status(400).json({ error: 'Security check expired or failed. Please try again.' });
      }
      const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST', signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret, response: token, remoteip: req.ip }),
      });
      if (!response.ok) throw new Error('Challenge service unavailable');
      const data = await response.json();
      if (!data.success || (!testKey && (data.action !== 'register' || data.hostname !== new URL(frontendOrigin()).hostname))) {
        return res.status(400).json({ error: 'Security check expired or failed. Please try again.' });
      }
    }
    req.trialDeviceHash = deviceIdentity(req, res);
    return next();
  } catch {
    return res.status(503).json({ error: 'Registration is temporarily unavailable. Please try again.' });
  }
}

module.exports = { configuration, guard };
