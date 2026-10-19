'use client';

import { io, type Socket } from 'socket.io-client';
import { authTokens, type AuthTokenSource } from '@/lib/authTokens';
import { authApi } from '@/lib/api';
import { logger } from '@/lib/logger';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:3003';
let socket: Socket | null = null;
let unsubscribeTokens: (() => void) | null = null;
let cancelSocketRecovery: (() => void) | null = null;
const MAX_AUTH_RECOVERIES = 3;
const AUTH_STABILITY_MS = 30_000;
const RECOVERY_BASE_MS = 500;
const RECOVERY_MAX_MS = 4_000;

/** Keep one socket and its handlers through token rotation and reconnection. */
export function getSocket(): Socket {
  if (socket) return socket;
  const client = io(SOCKET_URL, {
    autoConnect: false,
    auth: authTokens.getAccess() ? { token: authTokens.getAccess() } : {},
    transports: ['websocket', 'polling'],
    reconnection: true, reconnectionAttempts: 5,
    reconnectionDelay: 1_000, reconnectionDelayMax: 5_000,
  });
  socket = client;
  let currentToken = authTokens.getAccess();
  let recovering: Promise<void> | null = null;
  let recoveryAttempts = 0;
  let generation = 0;
  let recoveryGeneration = 0;
  let recoveryRequested = false;
  let stabilityTimer: ReturnType<typeof setTimeout> | undefined;
  let cancelBackoff: (() => void) | null = null;
  const subscriptions = new Map<string, { event: string; payload: Record<string, unknown>; count: number }>();
  const sent = new Set<string>();
  const removed = new Map<string, { event: string; payload: Record<string, unknown> }>();
  const emit = client.emit.bind(client);

  // Track subscription intent, rather than buffering duplicate subscription
  // packets while disconnected. Multiple mounted consumers share one room.
  client.emit = ((event: string, ...args: unknown[]) => {
    const match = /^(subscribe|unsubscribe):(match|league|predictions)$/.exec(event);
    if (!match) return emit(event, ...args);
    const payload = args[0] as Record<string, unknown> | undefined;
    const kind = match[2];
    const id = kind === 'league' ? payload?.leagueId : payload?.matchId ?? payload?.fixtureId;
    if (id === undefined || id === null) return client;
    const key = `${kind}:${id}`;
    const existing = subscriptions.get(key);
    const canonical = kind === 'league' ? { leagueId: id } : { matchId: id };
    if (match[1] === 'subscribe') {
      if (existing) { existing.count++; return client; }
      removed.delete(key);
      subscriptions.set(key, { event, payload: canonical, count: 1 });
      if (client.connected && (kind !== 'predictions' || currentToken)) {
        emit(event, canonical); sent.add(key);
      }
    } else if (existing) {
      if (--existing.count > 0) return client;
      subscriptions.delete(key);
      if (client.connected) { emit(event, canonical); sent.delete(key); }
      else removed.set(key, { event, payload: canonical });
    }
    return client;
  }) as Socket['emit'];

  function cancelRecovery() {
    generation++;
    recoveryRequested = false;
    clearTimeout(stabilityTimer);
    cancelBackoff?.();
    cancelBackoff = null;
  }
  cancelSocketRecovery = cancelRecovery;

  function applyToken(token: string | null, source: AuthTokenSource) {
    if (socket !== client || token === currentToken) return;
    // HTTP may continue using refreshed credentials after socket recovery is
    // exhausted. Only explicit authentication may restart the socket lifecycle.
    if (token && source === 'refresh' && !currentToken && recoveryAttempts >= MAX_AUTH_RECOVERIES) return;
    const newLifecycle = Boolean(token) && source === 'authentication';
    currentToken = token;
    clearTimeout(stabilityTimer);
    if (!token || newLifecycle) cancelRecovery();
    if (newLifecycle) recoveryAttempts = 0;
    if (!token) {
      for (const key of Array.from(subscriptions.keys())) if (key.startsWith('predictions:')) subscriptions.delete(key);
    }
    // Reauthenticate with current credentials. Any recovered connection passes
    // server middleware; never treat recovered rooms as proof of authorization.
    client.disconnect();
    client.auth = token ? { token } : {};
    // Token publication from either HTTP or socket refresh must not bypass an
    // outstanding recovery backoff. Anonymous/new-lifecycle connections may start.
    if (!token || !recovering || recoveryGeneration !== generation) client.connect();
  }
  unsubscribeTokens = authTokens.subscribe(applyToken);

  function recoverAuthentication() {
    if (socket !== client || !currentToken) return;
    if (recovering) { recoveryRequested = true; return; }
    if (recoveryAttempts >= MAX_AUTH_RECOVERIES) { authTokens.clear(); return; }
    const base = Math.min(RECOVERY_MAX_MS, RECOVERY_BASE_MS * 2 ** recoveryAttempts++);
    const delay = Math.min(RECOVERY_MAX_MS, base + Math.floor(Math.random() * (base / 2 + 1)));
    const attemptGeneration = generation;
    recoveryGeneration = generation;
    recoveryRequested = false;
    const version = authTokens.getVersion();
    const backoff = new Promise<boolean>(resolve => {
      const timer = setTimeout(() => { cancelBackoff = null; resolve(true); }, delay);
      cancelBackoff = () => { clearTimeout(timer); resolve(false); };
    });
    // Publish the guard before starting refresh. Share HTTP's single flight,
    // but hold reconnection until backoff expires. This also spaces refreshes
    // in repeated successful-handshake / failed-subscription cycles.
    recovering = Promise.resolve().then(async () => {
      if (socket !== client || generation !== attemptGeneration || !currentToken) return;
      try {
        // Shared with HTTP 401 handling; the refresh cookie stays HttpOnly.
        await authApi.refreshToken();
      } catch {
        if (socket !== client || generation !== attemptGeneration) return;
        if (authTokens.getVersion() === version) { authTokens.clear(); return; }
        // An explicit credential change can fence the HTTP response. Keep the
        // backoff and authenticate the newly published token server-side.
      }
      const waited = await backoff;
      if (waited && socket === client && generation === attemptGeneration && currentToken &&
          authTokens.getAccess() === currentToken && !client.connected) {
        client.auth = { token: currentToken };
        client.connect();
      }
    }).finally(() => {
      recovering = null;
      if (recoveryRequested && socket === client && currentToken && !client.connected) recoverAuthentication();
    });
  }

  client.on('connect', () => {
    clearTimeout(stabilityTimer);
    const connectionGeneration = generation;
    if (currentToken) stabilityTimer = setTimeout(() => {
      if (socket === client && client.connected && currentToken && generation === connectionGeneration) recoveryAttempts = 0;
    }, AUTH_STABILITY_MS);
    // Server middleware authenticates first; prediction subscriptions also
    // revalidate server-side. Anonymous reconnect only restores public rooms.
    for (const [key, subscription] of Array.from(removed)) {
      if (client.recovered) emit(subscription.event, subscription.payload);
      sent.delete(key);
    }
    removed.clear();
    if (!client.recovered) sent.clear();
    for (const [key, subscription] of Array.from(subscriptions)) {
      if (!sent.has(key)) {
        if (subscription.event !== 'subscribe:predictions' || currentToken) {
          emit(subscription.event, subscription.payload);
          sent.add(key);
        }
      }
    }
  });
  client.on('disconnect', reason => {
    clearTimeout(stabilityTimer);
    logger.debug('Socket disconnected', { reason });
    if (reason === 'io server disconnect') recoverAuthentication();
  });
  client.on('connect_error', err => {
    logger.warn('Socket connection error', { error: err.message });
    if (err.message === 'Authentication unavailable or invalid') recoverAuthentication();
  });
  client.on('subscription:denied', (payload: { reason?: string }) => {
    logger.warn('Socket subscription denied', { reason: payload?.reason });
  });
  client.connect();
  return client;
}

export function disconnectSocket(): void {
  unsubscribeTokens?.();
  unsubscribeTokens = null;
  const previous = socket;
  socket = null; // Fence any outstanding refresh continuation.
  cancelSocketRecovery?.();
  cancelSocketRecovery = null;
  previous?.removeAllListeners();
  previous?.disconnect();
}
