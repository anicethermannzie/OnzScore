'use strict';
const crypto = require('crypto');

function requireInternalKey(req, res, next) {
  const expected = process.env.INTERNAL_API_KEY;
  if (!expected || expected.length < 32 || /^(your_|change[_-]?me|replace[_-]?me)/i.test(expected)) {
    return res.status(503).json({ error: 'Session validation unavailable' });
  }
  const provided = req.headers['x-internal-api-key'];
  if (typeof provided !== 'string' || !crypto.timingSafeEqual(
    crypto.createHash('sha256').update(provided).digest(),
    crypto.createHash('sha256').update(expected).digest(),
  )) return res.status(401).json({ error: 'Unauthorized' });
  next();
}
module.exports = { requireInternalKey };
