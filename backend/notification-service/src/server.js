'use strict';

require('dotenv').config();

// Fail before loading modules that open connections or accept traffic.
// The logger has no dependencies of its own, so it is safe to load first.
const bootLogger = require('./utils/logger');
try {
  require('./config/jwt').validateJwtSecrets();
} catch (err) {
  bootLogger.error('Failed to start', { error: err.message });
  process.exit(1);
}

const { httpServer, io } = require('./app');
const { redis, subscriber, waitUntilReady } = require('./config/redis');
const { initSocketService } = require('./services/socketService');
const { forwardRedisMessage } = require('./services/redisForwarding');
const { startMatchPolling } = require('./services/matchPollingService');
const { startDailyPush } = require('./services/pushService');
const { startCouponPush } = require('./services/couponPush');
const { REDIS_CHANNELS } = require('./services/notificationTypes');
const logger = require('./utils/logger');

const PORT = parseInt(process.env.PORT, 10) || 3003;

// ── Redis pub/sub message handler ─────────────────────────────────────────────

/**
 * Handles messages published to the "betaction:notifications" Redis channel
 * by other services (primarily prediction-service).
 *
 * Expected message shapes:
 *   { type: "prediction:updated", matchId, data: { ... } }
 *   { type: "match:event", matchId, leagueId, event: "match:goal", data: { ... } }
 */
function handleRedisMessage(channel, raw) {
  void forwardRedisMessage(io, channel, raw);
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────

async function start() {
  try {
    // 1. Verify general Redis connectivity. enableOfflineQueue is false (see
    // config/redis.js), so this must wait for the connection handshake to
    // finish before issuing a command — otherwise ping() is rejected
    // outright rather than queued, which crashed the service on every cold
    // start.
    await waitUntilReady(redis);
    await redis.ping();
    logger.info('Redis client ready');

    // 2. Subscribe to inter-service notification channel
    await waitUntilReady(subscriber);
    await subscriber.subscribe(REDIS_CHANNELS.NOTIFICATIONS);
    subscriber.on('message', handleRedisMessage);
    logger.info('Redis pub/sub active', { channel: REDIS_CHANNELS.NOTIFICATIONS });

    // 3. Wire up Socket.io authentication + event handlers
    initSocketService(io);

    // 4. Start live match polling cron (emits score/status change events)
    startMatchPolling(io);
    startDailyPush(redis);
    startCouponPush(redis);

    // 5. Bind HTTP + WebSocket server
    httpServer.listen(PORT, () => {
      logger.info('Notification service started', { port: PORT });
    });
  } catch (err) {
    logger.error('Fatal: failed to start notification service', { error: err.message });
    process.exit(1);
  }
}

// ── Graceful shutdown ─────────────────────────────────────────────────────────

async function shutdown(signal) {
  logger.info('Shutdown signal received', { signal });
  httpServer.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

start();
