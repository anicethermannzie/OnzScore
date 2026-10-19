'use strict';

/**
 * Web Push: browser subscriptions and the daily "free pick of the day" push.
 *
 * Subscriptions live in one Redis hash, keyed by a hash of the endpoint so the
 * same browser subscribing twice is stored once. Each record carries the UI
 * language the user subscribed in, so the daily message goes out in French or
 * English. Endpoints the push service reports as gone (404/410) are deleted.
 *
 * Push is optional infrastructure: without VAPID keys every route answers 503
 * and the daily job does not run. Generate keys with:
 *   npx web-push generate-vapid-keys
 */

const crypto = require('crypto');
const axios = require('axios');
const cron = require('node-cron');
const webpush = require('web-push');
const logger = require('../utils/logger');

const SUBS_KEY = 'push:subscriptions';
const DAILY_LOCK_PREFIX = 'push:daily:';
const SEND_CONCURRENCY = 10;
const MAX_ENDPOINT_LENGTH = 1024;

const config = {
  publicKey: process.env.VAPID_PUBLIC_KEY || '',
  privateKey: process.env.VAPID_PRIVATE_KEY || '',
  subject: process.env.VAPID_SUBJECT || 'mailto:support@zahtech.org',
  predictionServiceUrl: process.env.PREDICTION_SERVICE_URL || 'http://localhost:8000',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  dailyCron: process.env.PUSH_DAILY_CRON || '0 9 * * *', // 09:00 UTC = morning in Abidjan, early in the US
};

function isEnabled() {
  return Boolean(config.publicKey && config.privateKey);
}

if (isEnabled()) {
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
}

function endpointId(endpoint) {
  return crypto.createHash('sha256').update(endpoint).digest('hex');
}

/** Returns an error message, or null when `sub` is a usable PushSubscription. */
function validateSubscription(sub) {
  if (!sub || typeof sub !== 'object') return 'subscription is required';
  const { endpoint, keys } = sub;
  if (typeof endpoint !== 'string' || endpoint.length > MAX_ENDPOINT_LENGTH) return 'invalid endpoint';
  let url;
  try { url = new URL(endpoint); } catch { return 'invalid endpoint'; }
  if (url.protocol !== 'https:') return 'endpoint must be https';
  if (!keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') return 'missing keys';
  if (keys.p256dh.length > 200 || keys.auth.length > 100) return 'invalid keys';
  return null;
}

function normalizeLocale(locale) {
  return locale === 'fr' ? 'fr' : 'en';
}

async function saveSubscription(redis, sub, locale) {
  const record = {
    subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
    locale: normalizeLocale(locale),
    createdAt: new Date().toISOString(),
  };
  await redis.hset(SUBS_KEY, endpointId(sub.endpoint), JSON.stringify(record));
}

async function removeSubscription(redis, endpoint) {
  return redis.hdel(SUBS_KEY, endpointId(endpoint));
}

/** Free-pick message in both languages, or null when there is no pick today. */
function buildFreePickMessages(pick) {
  if (!pick) return null;
  const match = `${pick.home_team} vs ${pick.away_team}`;
  const url = `/predictions/${pick.fixture_id}`;
  return {
    en: { title: 'Free pick of the day', body: `${match} — full analysis unlocked for everyone today.`, url, tag: `free-pick-${pick.date}` },
    fr: { title: 'Pronostic gratuit du jour', body: `${match} — analyse complète offerte à tous aujourd'hui.`, url, tag: `free-pick-${pick.date}` },
  };
}

/**
 * Send `messages[locale]` to every stored subscription. Returns counts.
 * `send` is injectable for tests.
 */
async function sendToAll(redis, messages, send = webpush.sendNotification) {
  const all = await redis.hgetall(SUBS_KEY);
  const entries = Object.entries(all || {});
  const counts = { sent: 0, removed: 0, failed: 0 };

  for (let i = 0; i < entries.length; i += SEND_CONCURRENCY) {
    const batch = entries.slice(i, i + SEND_CONCURRENCY);
    await Promise.all(batch.map(async ([id, raw]) => {
      let record;
      try { record = JSON.parse(raw); } catch { await redis.hdel(SUBS_KEY, id); counts.removed += 1; return; }
      const message = messages[normalizeLocale(record.locale)];
      try {
        await send(record.subscription, JSON.stringify(message), { TTL: 6 * 3600 });
        counts.sent += 1;
      } catch (err) {
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          await redis.hdel(SUBS_KEY, id);
          counts.removed += 1;
        } else {
          counts.failed += 1;
        }
      }
    }));
  }
  return counts;
}

async function fetchFreePick() {
  const { data } = await axios.get(`${config.predictionServiceUrl}/predictions/free-pick/today`, { timeout: 30000 });
  return data && data.pick ? data.pick : null;
}

/**
 * The daily job: once per UTC day (SET NX survives restarts and replicas),
 * push today's free pick to every subscriber.
 */
async function runDailyFreePick(redis, { fetchPick = fetchFreePick, send } = {}) {
  const date = new Date().toISOString().slice(0, 10);
  const locked = await redis.set(`${DAILY_LOCK_PREFIX}${date}`, '1', 'EX', 36 * 3600, 'NX');
  if (locked !== 'OK') return { skipped: 'already sent' };
  let pick;
  try {
    pick = await fetchPick();
  } catch (err) {
    await redis.del(`${DAILY_LOCK_PREFIX}${date}`); // let a later run retry
    logger.warn('Daily push: free pick unavailable', { error: err.message });
    return { skipped: 'pick unavailable' };
  }
  const messages = buildFreePickMessages(pick);
  if (!messages) return { skipped: 'no pick today' };
  const counts = await sendToAll(redis, messages, send);
  logger.info('Daily free-pick push sent', counts);
  return counts;
}

function startDailyPush(redis) {
  if (!isEnabled()) {
    logger.info('Web Push disabled (VAPID keys not set)');
    return null;
  }
  logger.info('Web Push enabled', { dailyCron: config.dailyCron });
  return cron.schedule(config.dailyCron, () => {
    runDailyFreePick(redis).catch((err) => logger.error('Daily push failed', { error: err.message }));
  }, { timezone: 'UTC' });
}

module.exports = {
  SUBS_KEY,
  config,
  isEnabled,
  endpointId,
  validateSubscription,
  saveSubscription,
  removeSubscription,
  buildFreePickMessages,
  sendToAll,
  runDailyFreePick,
  startDailyPush,
};
