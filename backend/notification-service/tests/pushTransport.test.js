'use strict';

const { EventEmitter } = require('node:events');
const crypto = require('node:crypto');
const tls = require('node:tls');
const webpush = require('web-push');
const { createPushTransport, DEFAULT_LIMITS } = require('../src/services/pushTransport');
const { APPROVED_PROVIDERS } = require('../src/services/pushEndpointPolicy');
const endpoint = 'https://fcm.googleapis.com/wp/opaque%2Ftoken?x=%2B&y=1';
const subscription = { endpoint, keys: { p256dh: 'synthetic', auth: 'synthetic' } };
const publicAnswers = () => [{ address: '8.8.8.8', family: 4 }];

class Socket extends EventEmitter {
  constructor() {
    super(); this.encrypted = true; this.authorized = true;
    // Shadow native socket accessors without constructing a real network socket.
    Object.defineProperties(this, {
      remoteAddress: { value: '8.8.8.8', writable: true, configurable: true },
      remotePort: { value: 443, writable: true, configurable: true },
      destroyed: { value: false, writable: true, configurable: true },
    });
    this.certificate = { subjectaltname: 'DNS:fcm.googleapis.com' };
  }
  getPeerCertificate() { return this.certificate; }
  setTimeout(ms, callback) { clearTimeout(this.idle); this.ms = ms; if (callback) this.timeoutCallback = callback; this.touch(); return this; }
  touch() { clearTimeout(this.idle); if (this.ms && !this.destroyed) this.idle = setTimeout(() => this.timeoutCallback(), this.ms); }
  destroy() { if (!this.destroyed) { this.destroyed = true; clearTimeout(this.idle); this.emit('close'); } return this; }
}
// Keep the existing network-free socket double compatible with the native TLS type check.
Object.setPrototypeOf(Socket.prototype, tls.TLSSocket.prototype);
class Request extends EventEmitter {
  constructor() { super(); this.end = jest.fn(); this.destroyed = false; }
  destroy() { if (!this.destroyed) { this.destroyed = true; this.emit('close'); } return this; }
}
class Response extends EventEmitter {
  constructor(statusCode, headers) { super(); this.statusCode = statusCode; this.headers = headers; this.complete = false; this.destroyed = false; }
  destroy() { if (!this.destroyed) { this.destroyed = true; this.emit('close'); } return this; }
}
function harness(overrides = {}, limits = {}, realGeneration = false) {
  const socket = new Socket(); const req = new Request();
  const resolve = jest.fn(async () => publicAnswers());
  const connect = jest.fn(() => socket);
  const request = jest.fn(options => {
    expect(options.agent.createConnection({ host: options.hostname, port: options.port })).toBe(socket);
    return req;
  });
  const generateRequestDetails = jest.fn(sub => ({ endpoint: sub.endpoint, method: 'POST', headers: { TTL: 21600 }, body: Buffer.from('encrypted') }));
  const dependencies = { resolve, connect, request, ...(realGeneration ? {} : { generateRequestDetails }), ...overrides };
  const transport = createPushTransport(APPROVED_PROVIDERS, limits, dependencies);
  let promise;
  return { socket, req, resolve, connect, request, generateRequestDetails, transport,
    start(sub = subscription, options = {}, control = {}) {
      promise = transport.send(sub, 'synthetic payload', options, control);
      promise.catch(() => {}); // Every test explicitly asserts the final outcome.
      return promise;
    },
    async handshake() { await jest.advanceTimersByTimeAsync(0); socket.emit('secureConnect'); },
    respond(status = 201, headers = {}) { const response = new Response(status, headers); req.emit('response', response); return response; },
    complete(response, chunks = []) { for (const chunk of chunks) response.emit('data', Buffer.from(chunk)); response.complete = true; response.emit('end'); },
  };
}
async function expectFailure(promise, code, statusCode) {
  await expect(promise).rejects.toMatchObject({ name: 'PushTransportError', message: 'Web Push delivery failed', code,
    ...(statusCode === undefined ? {} : { statusCode }) });
}

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { expect(jest.getTimerCount()).toBe(0); jest.useRealTimers(); });

test('approved provider uses pinned IP, original path, verified socket, SNI and one-shot agent', async () => {
  const h = harness(); const result = h.start();
  await jest.advanceTimersByTimeAsync(0);
  expect(h.request).not.toHaveBeenCalled(); expect(h.req.end).not.toHaveBeenCalled();
  expect(h.connect).toHaveBeenCalledWith(expect.objectContaining({ host: '8.8.8.8', port: 443, family: 4,
    servername: 'fcm.googleapis.com', rejectUnauthorized: true, ALPNProtocols: ['http/1.1'] }));
  h.socket.emit('secureConnect');
  expect(h.request).toHaveBeenCalledWith(expect.objectContaining({ hostname: 'fcm.googleapis.com',
    path: '/wp/opaque%2Ftoken?x=%2B&y=1', method: 'POST', rejectUnauthorized: true }));
  const agent = h.request.mock.calls[0][0].agent;
  expect(agent.keepAlive).toBe(false); expect(agent.maxCachedSessions).toBe(0);
  expect(() => agent.createConnection({ host: 'fcm.googleapis.com', port: 443 })).toThrow();
  const lookup = h.connect.mock.calls[0][0].lookup; const cb = jest.fn(); lookup('unexpected', {}, cb);
  expect(cb.mock.calls[0][0].code).toBe('UNEXPECTED_DNS_LOOKUP');
  expect(h.resolve).toHaveBeenCalledTimes(1);
  const response = h.respond(); h.complete(response);
  await expect(result).resolves.toEqual({ statusCode: 201 });
  expect(h.socket.destroyed).toBe(true); expect(h.req.destroyed).toBe(true); expect(response.destroyed).toBe(true);
});

test('preserves real web-push encryption and VAPID generation without networking', async () => {
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const sub = { endpoint, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
  const vapid = webpush.generateVAPIDKeys();
  const h = harness({}, {}, true); const result = h.start(sub, { TTL: 21600, vapidDetails: { subject: 'mailto:test@example.com', ...vapid } });
  await h.handshake();
  const options = h.request.mock.calls[0][0];
  expect(options.headers.TTL).toBe(21600); expect(options.headers.Authorization).toMatch(/^vapid /);
  expect(options.headers['Content-Encoding']).toBe('aes128gcm');
  const payload = h.req.end.mock.calls[0][0]; expect(Buffer.isBuffer(payload)).toBe(true);
  expect(payload.equals(Buffer.from('synthetic payload'))).toBe(false);
  const response = h.respond(); h.complete(response); await result;
});

test('rejects unapproved hostname before generation, DNS or connection', async () => {
  const h = harness(); await expectFailure(h.start({ ...subscription, endpoint: 'https://attacker.example/a' }), 'UNAPPROVED_HOST');
  expect(h.generateRequestDetails).not.toHaveBeenCalled(); expect(h.resolve).not.toHaveBeenCalled(); expect(h.connect).not.toHaveBeenCalled();
});
test.each([
  [{ address: '10.0.0.1', family: 4 }], [{ address: '198.18.0.1', family: 4 }],
  [{ address: '::ffff:8.8.8.8', family: 6 }], [...publicAnswers(), { address: '127.0.0.1', family: 4 }],
].map(answers => [answers]))('blocks forbidden or mixed DNS answers %#', async answers => {
  const h = harness({ resolve: jest.fn(async () => answers) });
  await expectFailure(h.start(), 'NON_PUBLIC_DNS_ANSWER'); expect(h.connect).not.toHaveBeenCalled();
});
test('supports pinned public IPv6 with canonical peer comparison', async () => {
  const h = harness({ resolve: async () => [{ address: '2606:4700:4700::1111', family: 6 }] });
  h.socket.remoteAddress = '2606:4700:4700:0:0:0:0:1111'; const result = h.start();
  await h.handshake(); const response = h.respond(); h.complete(response); await result;
});
test('resolves anew and blocks rebinding between deliveries', async () => {
  const resolve = jest.fn().mockResolvedValueOnce(publicAnswers()).mockResolvedValueOnce([{ address: '10.0.0.1', family: 4 }]);
  const h = harness({ resolve }); const first = h.start(); await h.handshake(); const response = h.respond(); h.complete(response); await first;
  await expectFailure(h.start(), 'NON_PUBLIC_DNS_ANSWER'); expect(h.connect).toHaveBeenCalledTimes(1); expect(resolve).toHaveBeenCalledTimes(2);
});
test.each(['proxy','agent','socketPath','port','rejectUnauthorized','ca','checkServerIdentity','lookup','headers','timeout'])(
  'rejects caller transport override %s', async key => { const h = harness(); await expectFailure(h.start(subscription, { [key]: false }), 'INVALID_OPTIONS'); expect(h.connect).not.toHaveBeenCalled(); });
test.each(['agent','proxy','socketPath','rejectUnauthorized'])(
  'rejects generated override %s', async key => { const h = harness({ generateRequestDetails: sub => ({ endpoint: sub.endpoint, method: 'POST', headers: {}, body: null, [key]: false }) }); await expectFailure(h.start(), 'INVALID_GENERATED_REQUEST'); expect(h.connect).not.toHaveBeenCalled(); });
test('rejects generated endpoint/path changes even to another approved host', async () => {
  const h = harness({ generateRequestDetails: () => ({ endpoint: 'https://updates.push.services.mozilla.com/a', method: 'POST', headers: {}, body: null }) });
  await expectFailure(h.start(), 'INVALID_GENERATED_REQUEST'); expect(h.connect).not.toHaveBeenCalled();
});
test.each(['host','Connection','Proxy-Authorization'])(
  'rejects generated routing header %s', async key => { const h = harness({ generateRequestDetails: sub => ({ endpoint: sub.endpoint, method: 'POST', headers: { [key]: 'secret' }, body: null }) }); await expectFailure(h.start(), 'INVALID_GENERATED_REQUEST'); });
test.each(['unauthorized','hostname','peer','port'])(
  'rejects TLS/peer failure %s before HTTP transmission', async mode => {
    const h = harness(); if (mode === 'unauthorized') h.socket.authorized = false;
    if (mode === 'hostname') h.socket.certificate = { subjectaltname: 'DNS:attacker.example' };
    if (mode === 'peer') h.socket.remoteAddress = '1.1.1.1'; if (mode === 'port') h.socket.remotePort = 8443;
    const result = h.start(); await h.handshake();
    await expectFailure(result, ['unauthorized','hostname'].includes(mode) ? 'TLS_VERIFICATION_FAILED' : 'PEER_MISMATCH');
    expect(h.request).not.toHaveBeenCalled(); expect(h.socket.destroyed).toBe(true);
  });
test('TLS handshake errors are sanitized and destroy the socket', async () => {
  const h = harness(); const result = h.start(); await jest.advanceTimersByTimeAsync(0); h.socket.emit('error', new Error('sensitive certificate detail'));
  await expectFailure(result, 'TLS_CONNECTION_FAILED'); expect(h.socket.destroyed).toBe(true);
});
test('DNS failure is sanitized without connecting', async () => {
  const h = harness({ resolve: async () => { throw new Error('sensitive DNS detail'); } });
  await expectFailure(h.start(), 'DNS_FAILURE'); expect(h.connect).not.toHaveBeenCalled();
});
test.each(['dns','total','abort'])(
  'cancellation during DNS prevents late connection: %s', async mode => {
    let done; const h = harness({ resolve: () => new Promise(resolve => { done = resolve; }) }, { dnsMs: 100, totalMs: mode === 'total' ? 20 : 200 });
    const controller = new AbortController(); const result = h.start(subscription, {}, { signal: controller.signal });
    await jest.advanceTimersByTimeAsync(0);
    if (mode === 'abort') controller.abort(); else await jest.advanceTimersByTimeAsync(mode === 'dns' ? 100 : 20);
    await expectFailure(result, mode === 'dns' ? 'DNS_TIMEOUT' : mode === 'total' ? 'DELIVERY_TIMEOUT' : 'ABORTED');
    done(publicAnswers()); await jest.advanceTimersByTimeAsync(0);
    expect(h.connect).not.toHaveBeenCalled();
  });
test('already-aborted calls perform no request generation or DNS', async () => {
  const h = harness(); const controller = new AbortController(); controller.abort();
  await expectFailure(h.start(subscription, {}, { signal: controller.signal }), 'ABORTED'); expect(h.generateRequestDetails).not.toHaveBeenCalled();
});
test('absolute deadline bounds slow drip despite resetting socket inactivity', async () => {
  const h = harness({}, { totalMs: 100, inactivityMs: 30 }); const result = h.start(); await h.handshake(); const response = h.respond();
  for (let i = 0; i < 4; i++) { await jest.advanceTimersByTimeAsync(20); h.socket.touch(); response.emit('data', Buffer.from('.')); }
  await jest.advanceTimersByTimeAsync(20); await expectFailure(result, 'DELIVERY_TIMEOUT'); expect(response.destroyed).toBe(true);
});
test('inactivity deadline closes a stalled handshake', async () => {
  const h = harness({}, { inactivityMs: 20 }); const result = h.start(); await jest.advanceTimersByTimeAsync(20);
  await expectFailure(result, 'INACTIVITY_TIMEOUT'); expect(h.socket.destroyed).toBe(true);
});
test.each(['declared','stream'])(
  'bounds response body size: %s', async mode => {
    const h = harness({}, { responseBytes: 4 }); const result = h.start(); await h.handshake();
    const response = h.respond(201, mode === 'declared' ? { 'content-length': '5' } : {});
    if (mode === 'stream') { response.emit('data', Buffer.from('1234')); response.emit('data', Buffer.from('5')); }
    await expectFailure(result, 'RESPONSE_TOO_LARGE'); expect(response.destroyed).toBe(true);
  });
test.each([301,302,307,308,404,410,500])('preserves status %s without following redirects or reading error bodies', async status => {
  const h = harness(); const result = h.start(); await h.handshake(); const response = h.respond(status, { location: 'https://127.0.0.1/secret' });
  await expectFailure(result, status < 400 ? 'REDIRECT_REJECTED' : 'HTTP_STATUS', status);
  expect(response.destroyed).toBe(true); expect(h.request).toHaveBeenCalledTimes(1); expect(response.listenerCount('data')).toBe(0);
});
test.each(['error','aborted','close','end'])(
  'settles and closes response failure: %s', async event => {
    const h = harness(); const result = h.start(); await h.handshake(); const response = h.respond();
    response.emit(event, ...(event === 'error' ? [new Error('sensitive body')] : []));
    await expectFailure(result, event === 'error' ? 'RESPONSE_ERROR' : 'RESPONSE_ABORTED');
    response.emit('error', new Error('late error')); h.req.emit('error', new Error('late error'));
    expect(h.socket.destroyed).toBe(true);
  });
test('abort after response starts releases socket, request and timers exactly once', async () => {
  const h = harness(); const controller = new AbortController(); const result = h.start(subscription, {}, { signal: controller.signal });
  await h.handshake(); const response = h.respond(); controller.abort(); controller.abort();
  await expectFailure(result, 'ABORTED'); response.complete = true; response.emit('end');
  expect(response.destroyed).toBe(true); expect(h.req.destroyed).toBe(true); expect(h.socket.destroyed).toBe(true);
});
test('fails closed for absent providers and invalid limits', () => {
  expect(() => createPushTransport()).toThrow();
  expect(() => createPushTransport(APPROVED_PROVIDERS, { totalMs: 0 })).toThrow();
  expect(() => createPushTransport(APPROVED_PROVIDERS, { responseBytes: DEFAULT_LIMITS.responseBytes + 1 })).toThrow();
  expect(() => createPushTransport(APPROVED_PROVIDERS, { proxy: 'unused' })).toThrow();
});
