'use strict';

const jwt = require('jsonwebtoken');
const { randomInt } = require('crypto');
const { CLIENT_EVENTS, SERVER_EVENTS, ROOMS } = require('./notificationTypes');
const logger = require('../utils/logger');
const { validateSession, validateEntitlement } = require('./sessionValidation');
const { identifier, classifyEvent, PUBLIC_MATCH_EVENT, publicPayload, predictionPayload } = require('./realtimePolicy');

function verifyAccess(token) {
  try {
    const user = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
    if (!user.sid || !Number.isInteger(user.id) || !Number.isFinite(user.exp)) return null;
    return user;
  } catch { return null; }
}

function removeAccess(socket) {
  socket.user = null;
  socket.authInvalid = true;
  // Server disconnects are not recoverable; rooms and stored state are removed.
  socket.disconnect(true);
}

async function authorizeSocket(socket, requireEntitlement = false) {
  if (socket.authInvalid || !verifyAccess(socket.accessToken)) {
    if (socket.accessToken) removeAccess(socket);
    return false;
  }
  const active = await (requireEntitlement ? validateEntitlement(socket.accessToken) : validateSession(socket.accessToken));
  if (!active || socket.authInvalid || !verifyAccess(socket.accessToken)) {
    removeAccess(socket);
    return false;
  }
  return true;
}

// ── JWT authentication middleware ─────────────────────────────────────────────

/**
 * Socket.io middleware applied to every incoming connection.
 *
 * Token can be supplied in two ways (client's choice):
 *   1. socket.handshake.auth.token
 *   2. Authorization: Bearer <token> header
 *
 * Strategy: unauthenticated clients are allowed to connect in read-only mode
 * (they can still receive match events). Authenticated clients get a `socket.user`
 * object attached, which can be used for future write-protected features.
 */
async function authMiddleware(socket, next) {
  const token =
    socket.handshake.auth?.token ||
    socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

  if (!token) {
    socket.user = null; // anonymous — read-only
    // Recovery may have restored rooms from a previously authenticated socket.
    for (const room of socket.rooms) {
      if (room.startsWith('predictions:')) socket.leave(room);
    }
    return next();
  }

  const user = verifyAccess(token);
  if (!user || !await validateSession(token) || !verifyAccess(token)) {
    return next(new Error('Authentication unavailable or invalid'));
  }
  socket.user = user;
  socket.accessToken = token;
  socket.authInvalid = false;
  next();
}

// ── Room helpers ──────────────────────────────────────────────────────────────

/**
 * Return the number of sockets currently in a Socket.io room.
 * Uses Socket.io's internal adapter state — always accurate regardless of
 * reconnections or abrupt disconnections.
 */
function roomSize(io, roomName) {
  return io.sockets.adapter.rooms.get(roomName)?.size ?? 0;
}

function joinRoom(socket, io, roomName, meta = {}) {
  socket.join(roomName);
  logger.info('Client joined room', {
    socketId: socket.id,
    userId: socket.user?.id ?? 'anonymous',
    room: roomName,
    roomSize: roomSize(io, roomName),
    ...meta,
  });
}

function leaveRoom(socket, io, roomName, meta = {}) {
  socket.leave(roomName);
  logger.info('Client left room', {
    socketId: socket.id,
    room: roomName,
    roomSize: roomSize(io, roomName),
    ...meta,
  });
}

// ── Event handler registration ────────────────────────────────────────────────

function registerClientEvents(socket, io) {
  const validId = value => { try { return identifier(value); } catch { return null; } };
  const pendingPredictionSubscriptions = new Map();
  // ── Match subscription ────────────────────────────────────────────────────
  socket.on(CLIENT_EVENTS.SUBSCRIBE_MATCH, payload => {
    const matchId = validId(payload?.matchId); if (!matchId) return;
    joinRoom(socket, io, ROOMS.match(matchId), { matchId });
  });

  socket.on(CLIENT_EVENTS.UNSUBSCRIBE_MATCH, payload => {
    const matchId = validId(payload?.matchId); if (!matchId) return;
    leaveRoom(socket, io, ROOMS.match(matchId), { matchId });
  });

  // ── League subscription ───────────────────────────────────────────────────
  socket.on(CLIENT_EVENTS.SUBSCRIBE_LEAGUE, payload => {
    const leagueId = validId(payload?.leagueId); if (!leagueId) return;
    joinRoom(socket, io, ROOMS.league(leagueId), { leagueId });
  });

  socket.on(CLIENT_EVENTS.UNSUBSCRIBE_LEAGUE, payload => {
    const leagueId = validId(payload?.leagueId); if (!leagueId) return;
    leaveRoom(socket, io, ROOMS.league(leagueId), { leagueId });
  });

  // ── Prediction subscription ───────────────────────────────────────────────
  // Free sessions may subscribe, but authorization and payload shaping happen
  // again per delivery. Room membership never conveys premium entitlement.
  socket.on(CLIENT_EVENTS.SUBSCRIBE_PREDICTIONS, async payload => {
    const matchId = validId(payload?.matchId); if (!matchId) return;
    const operation = {};
    pendingPredictionSubscriptions.set(matchId, operation);
    try {
      if (!socket.user || !await authorizeSocket(socket, true) || !socket.connected) {
        logger.warn('Rejected prediction subscription from unauthenticated socket', {
          socketId: socket.id,
          matchId,
        });
        socket.emit('subscription:denied', {
          room: 'predictions',
          matchId,
          reason: 'Sign in to receive live prediction updates.',
        });
        return;
      }
      // An unsubscribe or newer subscription can supersede an outstanding
      // authorization request without letting its callback restore the room.
      if (pendingPredictionSubscriptions.get(matchId) === operation) {
        joinRoom(socket, io, ROOMS.predictions(matchId), { matchId, userId: socket.user.id });
      }
    } finally {
      if (pendingPredictionSubscriptions.get(matchId) === operation) pendingPredictionSubscriptions.delete(matchId);
    }
  });
  socket.on('unsubscribe:predictions', payload => {
    const matchId = validId(payload?.matchId);
    if (matchId) { pendingPredictionSubscriptions.delete(matchId); leaveRoom(socket, io, ROOMS.predictions(matchId)); }
  });

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  socket.on('disconnect', (reason) => {
    pendingPredictionSubscriptions.clear();
    logger.info('Client disconnected', {
      socketId: socket.id,
      userId: socket.user?.id ?? 'anonymous',
      reason,
      totalConnected: io.engine.clientsCount,
    });
  });

  socket.on('error', (err) => {
    logger.error('Socket error', { socketId: socket.id, error: err.message });
  });
}

// ── Public init ───────────────────────────────────────────────────────────────

function initSocketService(io) {
  io.use(authMiddleware);

  // Idle sockets must also lose authentication, even when no events are sent.
  // Stagger idle checks across the existing five-second window. Independent
  // per-socket guards avoid duplicate sweep work while the bounded queue drains.
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const socket of io.sockets.sockets.values()) {
      if (!socket.accessToken || socket.sessionCheckRunning || socket.sessionCheckDue > now) continue;
      socket.sessionCheckRunning = true;
      socket.sessionCheckDue = now + 4500 + randomInt(251);
      void authorizeSocket(socket).finally(() => { socket.sessionCheckRunning = false; });
    }
  }, 250);
  sweep.unref();
  io.httpServer?.once('close', () => clearInterval(sweep));

  io.on('connection', (socket) => {
    logger.info('Client connected', {
      socketId: socket.id,
      userId: socket.user?.id ?? 'anonymous',
      transport: socket.conn.transport.name,
      totalConnected: io.engine.clientsCount,
    });

    registerClientEvents(socket, io);
    if (socket.user) {
      socket.sessionCheckDue = Date.now() + randomInt(4751);
      const expiration = setTimeout(() => removeAccess(socket),
        Math.max(0, socket.user.exp * 1000 - Date.now()));
      expiration.unref();
      socket.once('disconnect', () => clearTimeout(expiration));
    }
  });

  logger.info('Socket.io service initialised');
}

// ── Emit helpers (used by other services) ────────────────────────────────────

function emitToMatchRoom(io, matchId, event, data) {
  return emitToRooms(io, [ROOMS.match(identifier(matchId))], event, data, matchId);
}

function emitToLeagueRoom(io, leagueId, event, data) {
  return emitToRooms(io, [ROOMS.league(identifier(leagueId))], event, data, data.matchId);
}

function emitToRooms(io, rooms, event, data, matchId) {
  const classification = classifyEvent(event);
  matchId = identifier(matchId);
  if (classification === PUBLIC_MATCH_EVENT) {
    io.to(rooms).emit(event, publicPayload(event, data, matchId));
    return;
  }
  const ids = [...new Set(rooms.flatMap(room => [...(io.sockets.adapter.rooms.get(room) || [])]))];
  return Promise.all(ids.map(async id => {
    const socket = io.sockets.sockets.get(id);
    if (!socket?.user || socket.authInvalid || !verifyAccess(socket.accessToken)) return;
    const entitlement = await validateEntitlement(socket.accessToken);
    if (!entitlement || socket.authInvalid || !verifyAccess(socket.accessToken)) {
      removeAccess(socket); return;
    }
    if (socket.connected && rooms.some(room => socket.rooms.has(room))) {
      // Volatile packets are excluded from Socket.IO's recovery buffer. Replaying
      // a previously authorized prediction after revocation would bypass checks.
      socket.volatile.emit(event, predictionPayload(data, entitlement.plan, matchId));
    }
  }));
}

function emitToPredictionsRoom(io, matchId, event, data) {
  if (event !== SERVER_EVENTS.PREDICTION_UPDATED) throw new Error('Invalid prediction event');
  return emitToRooms(io, [ROOMS.predictions(identifier(matchId))], event, data, matchId);
}

// ── Stats helper ──────────────────────────────────────────────────────────────

/**
 * Build a snapshot of active rooms and their client counts.
 * Excludes the per-socket default rooms (which share the socket's ID as name).
 */
function getRoomStats(io) {
  const rooms = {};
  for (const [roomName, sockets] of io.sockets.adapter.rooms) {
    // Each socket has a private room with its own ID — skip those
    if (io.sockets.sockets.has(roomName)) continue;
    rooms[roomName] = sockets.size;
  }
  return rooms;
}

module.exports = {
  initSocketService,
  emitToMatchRoom,
  emitToLeagueRoom,
  emitToPredictionsRoom,
  emitToRooms,
  getRoomStats,
  roomSize,
};
