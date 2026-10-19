'use strict';

const { REDIS_CHANNELS, SERVER_EVENTS, ROOMS } = require('./notificationTypes');
const { classifyEvent, identifier, PUBLIC_MATCH_EVENT } = require('./realtimePolicy');
const { emitToRooms } = require('./socketService');
const logger = require('../utils/logger');

async function forwardRedisMessage(io, channel, raw) {
  if (channel !== REDIS_CHANNELS.NOTIFICATIONS) return false;
  try {
    const payload = JSON.parse(raw);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid notification');
    const matchId = identifier(payload.matchId);
    if (payload.leagueId !== undefined) identifier(payload.leagueId);
    const data = payload.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid payload');
    if (payload.type === SERVER_EVENTS.PREDICTION_UPDATED) {
      await emitToRooms(io, [ROOMS.predictions(matchId)], SERVER_EVENTS.PREDICTION_UPDATED,
        { matchId, prediction: data }, matchId);
    } else if (payload.type === 'match:event' && classifyEvent(data.event) === PUBLIC_MATCH_EVENT) {
      await emitToRooms(io, [ROOMS.match(matchId),
        ...(payload.leagueId ? [ROOMS.league(identifier(payload.leagueId))] : [])],
      data.event, data.eventData, matchId);
    } else throw new Error('Unknown notification classification');
    return true;
  } catch {
    // Publisher-controlled data can contain private context; do not log it.
    logger.warn('Rejected invalid Redis notification');
    return false;
  }
}
module.exports = { forwardRedisMessage };
