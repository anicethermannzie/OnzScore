'use strict';

const jwt = require('jsonwebtoken');
const { randomInt } = require('crypto');
const { CLIENT_EVENTS, SERVER_EVENTS, ROOMS } = require('./notificationTypes');
const logger = require('../utils/logger');
const { validateSession } = require('./sessionValidation');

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

async function authorizeSocket(socket) {
  if (socket.authInvalid || !verifyAccess(socket.accessToken)) {
    if (socket.accessToken) removeAccess(socket);
    return false;
  }
  const active = await validateSession(socket.accessToken);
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
  // ── Match subscription ────────────────────────────────────────────────────
  socket.on(CLIENT_EVENTS.SUBSCRIBE_MATCH, ({ matchId } = {}) => {
    if (!matchId) return;
    joinRoom(socket, io, ROOMS.match(matchId), { matchId });
  });

  socket.on(CLIENT_EVENTS.UNSUBSCRIBE_MATCH, ({ matchId } = {}) => {
    if (!matchId) return;
    leaveRoom(socket, io, ROOMS.match(matchId), { matchId });
  });

  // ── League subscription ───────────────────────────────────────────────────
  socket.on(CLIENT_EVENTS.SUBSCRIBE_LEAGUE, ({ leagueId } = {}) => {
    if (!leagueId) return;
    joinRoom(socket, io, ROOMS.league(leagueId), { leagueId });
  });

  socket.on(CLIENT_EVENTS.UNSUBSCRIBE_LEAGUE, ({ leagueId } = {}) => {
    if (!leagueId) return;
    leaveRoom(socket, io, ROOMS.league(leagueId), { leagueId });
  });

  // ── Prediction subscription ───────────────────────────────────────────────
  // Prediction updates are paid content. HTTP entitlement is enforced in
  // prediction-service, so admitting anonymous sockets to this room would leave
  // the realtime channel as an open side door to the same data.
  socket.on(CLIENT_EVENTS.SUBSCRIBE_PREDICTIONS, async ({ matchId } = {}) => {
    if (!matchId) return;

    if (!socket.user || !await authorizeSocket(socket) || !socket.connected) {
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

    joinRoom(socket, io, ROOMS.predictions(matchId), { matchId, userId: socket.user.id });
  });

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  socket.on('disconnect', (reason) => {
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
  if (event === SERVER_EVENTS.PREDICTION_UPDATED) {
    return emitProtected(io, ROOMS.match(matchId), event, data);
  }
  io.to(ROOMS.match(matchId)).emit(event, data);
}

function emitToLeagueRoom(io, leagueId, event, data) {
  if (event === SERVER_EVENTS.PREDICTION_UPDATED) {
    return emitProtected(io, ROOMS.league(leagueId), event, data);
  }
  io.to(ROOMS.league(leagueId)).emit(event, data);
}

async function emitProtected(io, room, event, data) {
  const ids = [...(io.sockets.adapter.rooms.get(room) || [])];
  await Promise.all(ids.map(async id => {
    const socket = io.sockets.sockets.get(id);
    if (socket && socket.user && await authorizeSocket(socket) && socket.connected && socket.rooms.has(room)) {
      // Volatile packets are excluded from Socket.IO's recovery buffer. Replaying
      // a previously authorized prediction after revocation would bypass checks.
      socket.volatile.emit(event, data);
    }
  }));
}

function emitToPredictionsRoom(io, matchId, event, data) {
  return emitProtected(io, ROOMS.predictions(matchId), event, data);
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
  getRoomStats,
  roomSize,
};
