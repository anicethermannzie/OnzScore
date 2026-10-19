'use strict';

const referralModel = require('../models/referralModel');
const logger = require('../utils/logger');
const { frontendOrigin } = require('../utils/frontendOrigin');

/**
 * GET /api/auth/billing/referral — the signed-in user's code, invite link and
 * results: friends who signed up, friends who paid, VIP days earned.
 */
async function getReferral(req, res) {
  try {
    const s = await referralModel.summary(req.user.id);
    if (!s.code) return res.status(404).json({ error: 'User not found' });
    return res.status(200).json({ ...s, link: `${frontendOrigin()}/register?ref=${s.code}` });
  } catch (err) {
    logger.error('Failed to load referral summary', { error: err.message, userId: req.user.id });
    return res.status(500).json({ error: 'Could not load your referral information' });
  }
}

module.exports = { getReferral };
