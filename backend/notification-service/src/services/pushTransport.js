'use strict';

const https = require('node:https');
const tls = require('node:tls');
const { lookup } = require('node:dns').promises;
const { BlockList } = require('node:net');
const webpush = require('web-push');
const { createEndpointPolicy, isPublicAddress, EndpointPolicyError } = require('./pushEndpointPolicy');

const DEFAULT_LIMITS = Object.freeze({ dnsMs: 2000, inactivityMs: 5000, totalMs: 10000, responseBytes: 65536 });
const MAX_LIMITS = Object.freeze({ dnsMs: 5000, inactivityMs: 10000, totalMs: 30000, responseBytes: 65536 });
const PUSH_OPTIONS = new Set(['TTL', 'urgency', 'topic', 'contentEncoding', 'vapidDetails', 'gcmAPIKey']);
class PushTransportError extends Error {
  constructor(code, statusCode) {
    super('Web Push delivery failed');
    this.name = 'PushTransportError';
    this.code = code;
    if (statusCode !== undefined) this.statusCode = statusCode;
  }
}
function failure(code, status) { return new PushTransportError(code, status); }

// Dependencies are construction-time test seams, never subscription/request options.
// This module is deliberately not wired into pushService during Phase 2.
function createPushTransport(providerConfig, limits = {}, dependencies = {}) {
  if (!limits || typeof limits !== 'object' || Array.isArray(limits) ||
      Object.keys(limits).some(key => !Object.hasOwn(DEFAULT_LIMITS, key))) throw failure('INVALID_CONFIGURATION');
  const bounds = { ...DEFAULT_LIMITS, ...limits };
  for (const [key, value] of Object.entries(bounds)) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_LIMITS[key]) throw failure('INVALID_CONFIGURATION');
  }
  const resolveAll = dependencies.resolve === undefined ? lookup : dependencies.resolve;
  const policy = createEndpointPolicy(providerConfig, {
    resolve: resolveAll, dnsTimeoutMs: bounds.dnsMs,
  });
  const connect = dependencies.connect || (options => tls.connect(options));
  const request = dependencies.request || (options => https.request(options));
  const generate = dependencies.generateRequestDetails || ((...args) => webpush.generateRequestDetails(...args));
  for (const fn of [connect, request, generate]) if (typeof fn !== 'function') throw failure('INVALID_CONFIGURATION');

  function send(subscription, payload, options = {}, control = {}) {
    return new Promise((resolve, reject) => {
      let settled = false, socket, req, response, agent, totalTimer;
      const cancellation = new AbortController();
      const signal = control && control.signal;
      const cleanup = () => {
        clearTimeout(totalTimer);
        cancellation.abort();
        if (signal instanceof AbortSignal) signal.removeEventListener('abort', abort);
        // Keep error listeners installed to consume late errors during destruction.
        if (socket) socket.setTimeout(0);
        response?.destroy();
        req?.destroy();
        agent?.destroy();
        socket?.destroy();
      };
      const finish = (error, result) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (error) reject(error); else resolve(result);
      };
      const abort = () => finish(failure('ABORTED'));
      try {
        if (!control || typeof control !== 'object' || Array.isArray(control) ||
            Object.keys(control).some(key => key !== 'signal') ||
            (signal !== undefined && !(signal instanceof AbortSignal))) throw failure('INVALID_OPTIONS');
        if (signal?.aborted) { abort(); return; }
        signal?.addEventListener('abort', abort, { once: true });
        totalTimer = setTimeout(() => finish(failure('DELIVERY_TIMEOUT')), bounds.totalMs);
        if (!options || typeof options !== 'object' || Array.isArray(options) ||
            Object.keys(options).some(key => !PUSH_OPTIONS.has(key))) throw failure('INVALID_OPTIONS');
        if (!subscription || typeof subscription !== 'object') throw failure('INVALID_SUBSCRIPTION');
        // Snapshot caller-controlled fields before asynchronous DNS work.
        const endpoint = subscription.endpoint;
        const original = policy.validateUrl(endpoint);
        const snapshot = { endpoint, keys: subscription.keys && {
          p256dh: subscription.keys.p256dh, auth: subscription.keys.auth,
        } };
        const details = generate(snapshot, payload, options);
        if (!details || typeof details !== 'object' ||
            Object.keys(details).some(key => !['endpoint', 'method', 'headers', 'body'].includes(key)) ||
            details.endpoint !== endpoint || details.method !== 'POST' ||
            !details.headers || typeof details.headers !== 'object' ||
            (details.body !== null && !Buffer.isBuffer(details.body))) throw failure('INVALID_GENERATED_REQUEST');
        const generated = policy.validateUrl(details.endpoint);
        if (generated.hostname !== original.hostname) throw failure('DESTINATION_MISMATCH');
        const headers = { ...details.headers };
        if (Object.keys(headers).some(name => ['host', 'connection', 'transfer-encoding', 'upgrade', 'proxy-authorization'].includes(name.toLowerCase()))) {
          throw failure('INVALID_GENERATED_REQUEST');
        }
        const body = details.body === null ? undefined : Buffer.from(details.body);
        // Preserve the opaque raw path and query, including an explicit empty query.
        const tail = /^https:\/\/[^/?#]+(.*)$/i.exec(endpoint)[1];
        const path = !tail || tail.startsWith('?') ? '/' + tail : tail;

        (async () => {
          // Settle the policy resolver on cancellation so its DNS timer clears,
          // even though native OS resolution itself cannot be interrupted.
          const connectionPolicy = createEndpointPolicy(providerConfig, {
            dnsTimeoutMs: bounds.dnsMs,
            resolve: (hostname, dnsOptions) => new Promise((done, fail) => {
              const stop = () => fail(failure('ABORTED'));
              if (cancellation.signal.aborted) { stop(); return; }
              cancellation.signal.addEventListener('abort', stop, { once: true });
              Promise.resolve().then(() => {
                if (cancellation.signal.aborted) throw failure('ABORTED');
                return resolveAll(hostname, dnsOptions);
              }).then(done, fail).finally(() => cancellation.signal.removeEventListener('abort', stop));
            }),
          });
          const destination = await connectionPolicy.validateEndpoint(endpoint);
          if (settled) return; // Abort/deadline cannot open a socket after late DNS.
          const pinned = destination.addresses[0];
          const peer = new BlockList();
          peer.addAddress(pinned.address, pinned.family === 4 ? 'ipv4' : 'ipv6');
          // Numeric host + fixed family removes DNS and automatic family fallback.
          socket = connect({ host: pinned.address, port: 443, family: pinned.family,
            servername: destination.hostname, rejectUnauthorized: true,
            checkServerIdentity: tls.checkServerIdentity, ALPNProtocols: ['http/1.1'],
            lookup: (_hostname, _options, callback) => callback(failure('UNEXPECTED_DNS_LOOKUP')),
          });
          socket.on('error', () => finish(failure('TLS_CONNECTION_FAILED')));
          socket.on('close', () => { if (!settled && !response?.complete) finish(failure('CONNECTION_CLOSED')); });
          socket.setTimeout(bounds.inactivityMs, () => finish(failure('INACTIVITY_TIMEOUT')));
          socket.once('secureConnect', () => {
            if (settled) return;
            try {
              if (!socket.authorized || tls.checkServerIdentity(destination.hostname, socket.getPeerCertificate())) {
                throw failure('TLS_VERIFICATION_FAILED');
              }
              const remote = socket.remoteAddress;
              if (!isPublicAddress(remote) || !peer.check(remote, pinned.family === 4 ? 'ipv4' : 'ipv6') ||
                  socket.remotePort !== 443) throw failure('PEER_MISMATCH');
              // The HTTP layer gets only the already authenticated and checked socket.
              // A private one-shot agent disallows TLS session/socket reuse.
              agent = new https.Agent({ keepAlive: false, maxSockets: 1, maxCachedSessions: 0 });
              let handedOut = false;
              agent.createConnection = connectionOptions => {
                if (settled || handedOut || connectionOptions.host !== destination.hostname ||
                    Number(connectionOptions.port) !== 443) throw failure('INVALID_CONNECTION_REUSE');
                handedOut = true;
                return socket;
              };
              req = request({ protocol: 'https:', hostname: destination.hostname, port: 443,
                path, method: 'POST', headers, agent, servername: destination.hostname,
                rejectUnauthorized: true });
              req.on('error', () => finish(failure('REQUEST_FAILED')));
              req.on('close', () => { if (!settled && !response?.complete) finish(failure('REQUEST_CLOSED')); });
              req.on('response', incoming => {
                if (settled) { incoming.on('error', () => {}); incoming.destroy(); return; }
                response = incoming;
                incoming.on('error', () => finish(failure('RESPONSE_ERROR')));
                incoming.on('aborted', () => finish(failure('RESPONSE_ABORTED')));
                incoming.on('close', () => { if (!settled && !incoming.complete) finish(failure('RESPONSE_ABORTED')); });
                const status = incoming.statusCode;
                if (!Number.isInteger(status) || status < 100 || status > 599) { finish(failure('INVALID_STATUS')); return; }
                // Do not read/retain error bodies or follow Location headers.
                if (status < 200 || status >= 300) {
                  finish(failure(status >= 300 && status < 400 ? 'REDIRECT_REJECTED' : 'HTTP_STATUS', status));
                  return;
                }
                const declared = incoming.headers?.['content-length'];
                if (declared !== undefined && (!/^\d+$/.test(String(declared)) || Number(declared) > bounds.responseBytes)) {
                  finish(failure('RESPONSE_TOO_LARGE')); return;
                }
                let received = 0;
                incoming.on('data', chunk => {
                  if (settled) return;
                  received += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
                  if (received > bounds.responseBytes) finish(failure('RESPONSE_TOO_LARGE'));
                });
                incoming.on('end', () => {
                  if (!incoming.complete) finish(failure('RESPONSE_ABORTED'));
                  else finish(null, Object.freeze({ statusCode: status }));
                });
              });
              // No HTTP headers or payload can be transmitted before peer checks.
              req.end(body);
            } catch (error) {
              finish(error instanceof PushTransportError ? error : failure('REQUEST_FAILED'));
            }
          });
        })().catch(error => finish(error instanceof EndpointPolicyError ? failure(error.code) : failure('CONNECTION_FAILED')));
      } catch (error) {
        finish(error instanceof PushTransportError ? error :
          error instanceof EndpointPolicyError ? failure(error.code) : failure('REQUEST_GENERATION_FAILED'));
      }
    });
  }
  return Object.freeze({ send });
}

module.exports = { createPushTransport, PushTransportError, DEFAULT_LIMITS };
