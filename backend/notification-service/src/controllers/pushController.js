'use strict';

const { redis } = require('../config/redis');
const push = require('../services/pushService');
const logger = require('../utils/logger');

const UNAVAILABLE = { error: 'Notifications are not available right now' };

function getPublicKey(req, res) {
  if (!push.isEnabled()) return res.status(503).json(UNAVAILABLE);
  return res.status(200).json({ publicKey: push.config.publicKey });
}

async function subscribe(req, res) {
  if (!push.isEnabled()) return res.status(503).json(UNAVAILABLE);
  const { subscription, locale } = req.body || {};
  const problem = push.validateSubscription(subscription);
  if (problem) return res.status(400).json({ error: problem });
  try {
    await push.saveSubscription(redis, subscription, locale);
    return res.status(201).json({ subscribed: true });
  } catch (err) {
    logger.error('Push subscribe failed', { error: err.message });
    return res.status(503).json(UNAVAILABLE);
  }
}

async function unsubscribe(req, res) {
  const endpoint = req.body && req.body.endpoint;
  if (typeof endpoint !== 'string' || !endpoint) return res.status(400).json({ error: 'endpoint is required' });
  try {
    await push.removeSubscription(redis, endpoint);
    return res.status(200).json({ subscribed: false });
  } catch (err) {
    logger.error('Push unsubscribe failed', { error: err.message });
    return res.status(503).json(UNAVAILABLE);
  }
}

module.exports = { getPublicKey, subscribe, unsubscribe };
