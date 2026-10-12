'use strict';

const { Router, json } = require('express');
const jwt = require('jsonwebtoken');
const sessions = require('../models/sessionModel');
const logger = require('../utils/logger');
const { requireInternalKey } = require('../middleware/internalAuth');
const { createAdmission } = require('../middleware/sessionAdmission');
const admission = createAdmission();
const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Service credentials and admission checks precede parsing or JWT work.
router.post('/session-status', (req, res, next) => {
  res.set('Cache-Control', 'no-store'); next();
}, requireInternalKey, admission.admit, json({ limit: '64kb' }), async (req, res) => {
  if (!req.sessionValidationAdmission.start()) return;
  try {
    const tokens = req.body?.tokens;
    if (!Array.isArray(tokens) || !tokens.length || tokens.length > 100 ||
        tokens.some(token => typeof token !== 'string' || token.length > 4096)) {
      return res.status(400).json({ error: 'Invalid session validation request' });
    }
    const claims = tokens.map(token => {
      try {
        const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
        if (!UUID.test(decoded.sid) || !Number.isInteger(decoded.id) || decoded.id <= 0 ||
            decoded.id > 2147483647 || !Number.isFinite(decoded.exp)) return null;
        return decoded;
      } catch { return null; }
    });
    const rows = await sessions.activeForClaims(claims.filter(Boolean));
    const active = new Map(rows.map(row => [`${row.id}:${row.user_id}`, row]));
    const decisions = claims.map(c => c && c.exp * 1000 > Date.now()
      ? active.get(`${c.sid.toLowerCase()}:${c.id}`) : null);
    // Additive contract: existing HTTP consumers still use active. Realtime
    // consumers require plans from this authoritative query, never JWT claims.
    return res.json({ active: decisions.map(Boolean),
      plans: decisions.map(row => row && ['free', 'vip'].includes(row.plan) ? row.plan : null) });
  } catch {
    logger.error('Session validation unavailable');
    return res.status(503).json({ error: 'Session validation unavailable' });
  } finally { req.sessionValidationAdmission.release(); }
});

module.exports = router;
