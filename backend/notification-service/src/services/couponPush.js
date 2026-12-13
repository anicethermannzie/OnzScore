'use strict';

const axios = require('axios');
const cron = require('node-cron');
const crypto = require('crypto');
const push = require('./pushService');
const logger = require('../utils/logger');
const TIERS = { ultra_safe: 'Steady', safe: 'Balanced', moderate: 'Bold', risky: 'Long Shot' };
const LOCK = 'push:coupon-results:worker';

function messagesFor(event, now = Date.now()) {
  if (!event || !/^\d{4}-\d{2}-\d{2}$/.test(event.date || '') ||
      !['daily', 'week_ticket'].includes(event.kind)) return null;
  const settled = Date.parse(event.settled_at);
  if (!Number.isFinite(settled) || settled > now || settled < now - 86400000) return null;
  const weekly = event.kind === 'week_ticket';
  if (!Number.isInteger(event.won) || !Number.isInteger(event.total) || event.won < 1 || event.won > event.total) return null;
  if (weekly && (event.won !== 1 || event.total !== 1)) return null;
  if (!weekly && (event.total > 4 || !Array.isArray(event.tiers) || event.tiers.length !== event.won ||
      new Set(event.tiers).size !== event.won || event.tiers.some((t) => !TIERS[t]))) return null;
  const expectedId = weekly ? `week-ticket-${event.date}` : `daily-${event.date}-${event.tiers.join('-')}`;
  if (event.id !== expectedId) return null;
  if (!weekly && (!Number.isInteger(event.pending) || event.pending < 0 || event.pending > event.total - event.won)) return null;
  const names = weekly ? '' : event.tiers.map((tier) => TIERS[tier]).join(', ');
  const common = { url: weekly ? '/analyses#week-ticket-results' : '/analyses#coupon-results', tag: weekly ? event.id : `daily-${event.date}` };
  return {
    fr: { ...common, title: weekly ? 'Week Ticket réussi' : 'Résultats des coupons',
      body: weekly ? `${event.date} (UTC) : les 9 sélections du Week Ticket sont confirmées. Consultez l’historique complet.` :
        `${event.date} (UTC) : ${event.won} coupon(s) réussi(s) sur ${event.total} publiés : ${names}.${event.pending ? ' Autres résultats en cours.' : ''} Historique complet dans l’app.` },
    en: { ...common, title: weekly ? 'Week Ticket completed successfully' : 'Combo results',
      body: weekly ? `${event.date} (UTC): all 9 Week Ticket selections are confirmed. See the complete record.` :
        `${event.date} (UTC): ${event.won} of ${event.total} published combos completed successfully: ${names}.${event.pending ? ' Other results are pending.' : ''} See the complete record.` },
  };
}

async function fetchEvents() {
  const { data } = await axios.get(`${push.config.predictionServiceUrl}/predictions/tickets/announcements`, { timeout: 15000 });
  if (!data || !Array.isArray(data.events)) throw new Error('Invalid coupon summaries');
  return data.events;
}

async function runCouponPush(redis, { fetchResults = fetchEvents, send, now = Date.now() } = {}) {
  const token = crypto.randomUUID();
  if (await redis.set(LOCK, token, 'EX', 120, 'NX') !== 'OK') return { skipped: 'busy' };
  let sent = 0;
  try {
    const events = await fetchResults();
    for (const event of events.slice(0, 16)) {
      const messages = messagesFor(event, now);
      if (messages) sent += (await push.sendToAll(redis, messages, send, event.id)).sent;
    }
    return { sent };
  } finally {
    await redis.eval("if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end", 1, LOCK, token);
  }
}

function startCouponPush(redis) {
  if (!push.isEnabled()) return null;
  return cron.schedule('*/5 * * * *', () => {
    runCouponPush(redis).catch(() => logger.warn('Coupon result push unavailable'));
  }, { timezone: 'UTC' });
}

module.exports = { messagesFor, runCouponPush, startCouponPush };
