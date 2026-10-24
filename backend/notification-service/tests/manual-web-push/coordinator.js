'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {createSession} = require('./coordinator-session');
const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer', 'X-Frame-Options':'DENY',
  'Cross-Origin-Opener-Policy':'same-origin', 'Connection':'close',
});
const ASSETS = Object.freeze({'/':'enrollment.html', '/pairing.js':'pairing.js', '/service-worker.js':'service-worker.js'});
function parseBody(text, route) {
  const value = JSON.parse(text);
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Array.isArray(value))
    throw new Error('BODY_REJECTED');
  const expected = route === '/close' ? [] : route === '/pair/challenge' ? ['requestId'] : ['label','requestId'];
  const keys = Object.keys(value);
  if (keys.length !== expected.length || expected.some(key => !Object.hasOwn(value,key)) ||
      (route !== '/close' && (typeof value.requestId !== 'string' || !/^[a-f0-9]{64}$/.test(value.requestId))) ||
      (route === '/pair' && (typeof value.label !== 'string' || !/^[a-f0-9]{16}$/.test(value.label))))
    throw new Error('BODY_REJECTED');
  // Native JSON.parse validates syntax but discards duplicate members. These routes
  // accept only flat string fields. Scan that bounded grammar too, decoding names
  // with JSON.parse so escaped duplicates cannot hide behind different spellings.
  const string = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
  const seen = new Set(); let offset = 0;
  const whitespace = () => { while (' \t\r\n'.includes(text[offset]) && offset < text.length) offset++; };
  const token = () => {
    whitespace(); string.lastIndex = offset;
    const match = string.exec(text);
    if (!match) throw new Error('BODY_REJECTED');
    offset = string.lastIndex; return JSON.parse(match[0]);
  };
  whitespace(); if (text[offset++] !== '{') throw new Error('BODY_REJECTED');
  whitespace();
  if (text[offset] !== '}') {
    while (true) {
      const key = token();
      if (seen.has(key)) throw new Error('BODY_REJECTED');
      seen.add(key); whitespace();
      if (text[offset++] !== ':') throw new Error('BODY_REJECTED');
      token(); whitespace();
      if (text[offset] !== ',') break;
      offset++;
    }
  }
  if (text[offset++] !== '}') throw new Error('BODY_REJECTED');
  whitespace(); if (offset !== text.length || seen.size !== keys.length) throw new Error('BODY_REJECTED');
  return value;
}
function createCoordinator({approvePair, createServer = http.createServer,
  randomBytes, now, setTimer = setTimeout, clearTimer = clearTimeout, limits = {}} = {}) {
  if (typeof approvePair !== 'function') throw new Error('OWNER_APPROVAL_REQUIRED');
  const defaults = {connections:8, requests:8, readers:4};
  if (!limits || typeof limits !== 'object' || Array.isArray(limits) ||
      Object.keys(limits).some(key => !Object.hasOwn(defaults,key))) throw new Error('INVALID_LIMITS');
  const bounds = {...defaults,...limits};
  for (const [key,value] of Object.entries(bounds))
    if (!Number.isInteger(value) || value < 1 || value > defaults[key]) throw new Error('INVALID_LIMITS');
  let server, session, origin, host, lifetimeTimer, shutdown, startComplete;
  let starting = false, stopped = false, activeRequests = 0, activeReaders = 0;
  const bodyCancellations = new Set();
  const sockets = new Set();
  const rejectedClientSockets = new WeakSet();
  const responses = new WeakMap(), observedSockets = new WeakSet(), handlers = new Set();
  function destroy(value) { try { if (value && !value.destroyed) value.destroy(); } catch {} }
  function observeSocket(socket) {
    if (!socket || observedSockets.has(socket)) return;
    observedSockets.add(socket);
    // Retain the sanitized sink for repeated/late errors, including after close.
    // Run before Node's HTTP socket listener forwards transport errors to
    // clientError. Parser rejection reaches clientError directly and marks the
    // socket first; a genuine socket error must initiate fatal shutdown first.
    socket.prependListener('error', () => {
      destroy(socket);
      if (!rejectedClientSockets.has(socket)) void stop();
    });
    socket.on('close', () => {
      for (const context of [...handlers]) if (context.req.socket === socket) context.abort();
    });
  }
  function responseContext(req, res) {
    if (responses.has(res)) return responses.get(res);
    let cancelWait;
    const cancelled = new Promise(resolve => { cancelWait = resolve; });
    const context = {req,res,active:false,failed:false,attempted:false,finished:false,
      cancelled:false,waitingPair:false,pairingResponse:false,timer:undefined,cancelBody:undefined};
    context.release = () => {
      if (!context.active) return;
      context.active = false; activeRequests--; handlers.delete(context); clearTimer(context.timer);
    };
    context.abort = () => {
      if (context.cancelled) return;
      context.cancelled = true; context.failed = true;
      context.cancelBody?.(); cancelWait();
      if (context.waitingPair || context.pairingResponse) session?.close();
      context.release();
    };
    context.wait = async promise => {
      const result = await Promise.race([
        Promise.resolve(promise).then(value => ({value})),
        cancelled.then(() => ({cancelled:true})),
      ]);
      if (context.cancelled || result.cancelled) throw new Error('REQUEST_REJECTED');
      return result.value;
    };
    responses.set(res,context);
    // These listeners never receive an error argument to log or return to a client.
    res.on('error', () => failResponse(res));
    res.on('close', () => {
      if (!context.finished && !res.writableFinished) { context.abort(); destroy(res); }
      else context.release();
    });
    res.on('finish', () => { context.finished = true; context.release(); });
    req.on('error', () => {}); // The body reader separately handles errors while reading.
    observeSocket(req.socket);
    return context;
  }
  function failResponse(res) {
    const context = responses.get(res);
    if (context?.cancelled) { void stop(); return; }
    if (context) { context.failed = true; context.abort(); }
    destroy(res);
    void stop(); // Fatal I/O failure invalidates this disposable coordinator session.
  }
  function respond(res, status, body, type = 'application/json') {
    const context = responses.get(res);
    if (!context || context.failed || context.attempted || context.finished ||
        res.destroyed || res.writableEnded) return false;
    context.attempted = true; // Reserve the single write attempt before invoking I/O.
    try {
      if (res.headersSent) throw new Error('RESPONSE_REJECTED');
      const payload = type === 'application/json' ? JSON.stringify(body) : body;
      res.writeHead(status,{...SECURITY_HEADERS,'Content-Type':type,'Content-Length':Buffer.byteLength(payload)});
      if (context.failed || context.cancelled || res.destroyed || res.writableEnded) return false;
      res.write(payload);
      if (context.failed || context.cancelled || res.destroyed || res.writableEnded) return false;
      res.end();
      return !context.failed;
    } catch { failResponse(res); return false; }
  }
  function validHeaders(req) {
    if (!req.headers || Object.values(req.headers).some(v => typeof v !== 'string')) return false;
    const raw = req.rawHeaders || Object.entries(req.headers).flat();
    if (raw.length % 2 || raw.some(v => typeof v !== 'string') ||
        raw.reduce((n,v) => n + Buffer.byteLength(v) + 4, 0) > 8192) return false;
    const names = raw.filter((_,i) => i % 2 === 0).map(v => v.toLowerCase());
    if (new Set(names).size !== names.length) return false;
    return req.headers.host === host;
  }
  function readJson(req, route, context) {
    if (stopped || activeReaders >= bounds.readers) return Promise.reject(new Error('BODY_REJECTED'));
    activeReaders++; // Reserve before allocating any body buffers.
    return new Promise((resolve, reject) => {
      let chunks = [], bytes = 0, done = false;
      const timer = setTimer(() => finish(new Error('BODY_REJECTED')), 5000);
      function finish(error, value) {
        if (done) return;
        done = true; activeReaders--; bodyCancellations.delete(cancel); clearTimer(timer);
        if (context.cancelBody === cancel) context.cancelBody = undefined;
        req.removeListener('data', data); req.removeListener('end', end);
        req.removeListener('error', errorEvent); req.removeListener('aborted', errorEvent);
        chunks = [];
        if (error) { req.pause(); req.on('error', () => {}); reject(error); } else resolve(value);
      }
      function data(chunk) {
        bytes += Buffer.byteLength(chunk);
        if (bytes > 4096) { finish(new Error('BODY_REJECTED')); return; }
        chunks.push(Buffer.from(chunk));
      }
      function end() {
        try {
          const value = parseBody(Buffer.concat(chunks).toString('utf8'),route);
          finish(null, value);
        } catch { finish(new Error('BODY_REJECTED')); }
      }
      function errorEvent() { finish(new Error('BODY_REJECTED')); }
      const cancel = () => finish(new Error('BODY_REJECTED'));
      bodyCancellations.add(cancel); context.cancelBody = cancel;
      req.on('data', data); req.once('end', end);
      req.once('error', errorEvent); req.once('aborted', errorEvent);
    });
  }
  async function handle(req, res) {
    let context;
    try {
      context = responseContext(req,res);
      if (context.failed || context.finished || res.destroyed || res.writableEnded) return;
      if (stopped || activeRequests >= bounds.requests) {
        req.pause(); respond(res,503,{error:'REQUEST_REJECTED'}); return;
      }
      activeRequests++; context.active = true; handlers.add(context);
      let expired = false;
      context.timer = setTimer(() => {
        expired = true; req.pause(); session?.close();
        respond(res,503,{error:'REQUEST_REJECTED'});
        context.abort(); destroy(req.socket);
      },35000);
      req.socket?.setTimeout(35000);
      if (!origin || stopped || !validHeaders(req)) { respond(res,403,{error:'REQUEST_REJECTED'}); return; }
      const route = req.url;
      if (Object.hasOwn(ASSETS,route) && req.method === 'GET') {
        if ((req.headers.origin && req.headers.origin !== origin) ||
            !['none','same-origin'].includes(req.headers['sec-fetch-site'])) {
          respond(res,403,{error:'REQUEST_REJECTED'}); return;
        }
        const asset = fs.readFileSync(path.join(__dirname,ASSETS[route]));
        respond(res,200,asset,route === '/' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8');
        return;
      }
      if (req.method !== 'POST') { respond(res,405,{error:'REQUEST_REJECTED'}); return; }
      if (req.headers.origin !== origin || req.headers['sec-fetch-site'] !== 'same-origin' ||
          req.headers['content-type'] !== 'application/json' ||
          req.headers['content-encoding'] !== undefined ||
          (req.headers['content-length'] !== undefined &&
           (!/^\d+$/.test(req.headers['content-length']) || Number(req.headers['content-length']) > 4096)) ||
          (req.headers['content-length'] && req.headers['transfer-encoding'])) {
        respond(res,403,{error:'REQUEST_REJECTED'}); return;
      }
      if (!['/pair/challenge','/pair','/close'].includes(route)) {
        respond(res,403,{error:'OPERATION_DISABLED'}); return;
      }
      const body = await context.wait(readJson(req,route,context));
      if (stopped || expired || context.cancelled || req.aborted || res.destroyed) throw new Error('REQUEST_REJECTED');
      if (route === '/close') {
        const result = session.consumeClose(req.headers['x-onz-capability'],req.headers.origin);
        const closing = stop(res); // Invalidate before writing; preserve closing-response grace.
        respond(res,200,result);
        await context.wait(closing);
        return;
      }
      if (route === '/pair/challenge') {
        respond(res,200,session.createChallenge(body.requestId,req.headers.origin));
        return;
      }
      context.waitingPair = true;
      try {
        const result = await context.wait(session.pair(body.label,body.requestId,req.headers.origin));
        context.pairingResponse = true;
        respond(res,200,result);
      }
      finally { context.waitingPair = false; }
    } catch { respond(res,403,{error:'REQUEST_REJECTED'}); }
    finally { context?.release(); }
  }
  async function start(confirmation) {
    if (confirmation !== 'ALLOW_LOOPBACK_COORDINATOR_FOUNDATION' || starting || stopped)
      throw new Error('START_REJECTED');
    starting = true;
    try {
      await new Promise((resolve,reject) => {
        let completed = false;
        const timer = setTimer(() => complete(true),5000);
        function complete(error) {
          if (completed) return;
          completed = true; clearTimer(timer); startComplete = undefined;
          error ? reject(new Error('START_REJECTED')) : resolve();
        }
        startComplete = complete;
        try {
          server = createServer({maxHeaderSize:8192},(req,res) =>
            handle(req,res).catch(() => { failResponse(res); }));
          server.requestTimeout = 5000; server.headersTimeout = 5000;
          server.keepAliveTimeout = 1000; server.maxRequestsPerSocket = 1;
          // Retain this sanitized sink through shutdown and late startup events.
          server.on('error', () => {
            if (startComplete) startComplete(true);
            void stop();
          });
          // Parser failures belong to this client, not the listener. Override Node's
          // default rejection, which can destroy the socket with the parser error.
          // Do not inspect, log or return the error (it may contain raw request bytes).
          server.on('clientError', (_error, socket) => {
            rejectedClientSockets.add(socket);
            destroy(socket);
          });
          server.on('connection', socket => {
            observeSocket(socket);
            if (stopped || sockets.size >= bounds.connections) { destroy(socket); return; }
            sockets.add(socket);
            socket.once('close', () => sockets.delete(socket));
            socket.setTimeout(5000, () => destroy(socket));
          });
          server.listen({host:'127.0.0.1',port:0,exclusive:true}, () => {
            if (stopped || completed) {
              // close() before an eventual listen may not have closed that listener.
              try { server.close(() => {}); } catch {}
              return;
            }
            try {
              const address = server.address();
              if (!address || address.address !== '127.0.0.1' ||
                  !Number.isInteger(address.port) || address.port < 1 || address.port > 65535)
                throw new Error('START_REJECTED');
              host = '127.0.0.1:' + address.port; origin = 'http://' + host;
              session = createSession({origin,approvePair,randomBytes,now,setTimer,clearTimer});
              lifetimeTimer = setTimer(() => { void stop(); },600000);
              complete(false);
            } catch { complete(true); }
          });
        } catch { complete(true); }
      });
      if (stopped) throw new Error('START_REJECTED');
      return Object.freeze({origin});
    } catch {
      await stop(); throw new Error('START_REJECTED');
    }
  }
  function stop(closingResponse) {
    if (shutdown) return shutdown;
    // Publish before cancellation callbacks: recursive shutdown shares this promise.
    let resolveShutdown;
    shutdown = new Promise(resolve => { resolveShutdown = resolve; });
    stopped = true; clearTimer(lifetimeTimer); session?.close(); startComplete?.(true);
    for (const context of [...handlers]) if (context.res !== closingResponse) context.abort();
    for (const cancel of [...bodyCancellations]) cancel();
    let finished = false, serverClosed = !server;
    let responseDone = !closingResponse || closingResponse.writableFinished || closingResponse.destroyed ||
      responses.get(closingResponse)?.failed;
    const finish = () => {
      if (finished) return;
      finished = true; clearTimer(timer);
      closingResponse?.removeListener('finish',responseFinished);
      closingResponse?.removeListener('close',responseFinished);
      closingResponse?.removeListener('error',responseFinished);
      const context = closingResponse && responses.get(closingResponse);
      if (context?.active && !context.finished) context.abort();
      for (const socket of [...sockets]) destroy(socket);
      resolveShutdown();
    };
    const maybeFinish = () => { if (serverClosed && responseDone) finish(); };
    const responseFinished = () => { responseDone = true; maybeFinish(); };
    const timer = setTimer(finish,2000);
    if (!responseDone) {
      closingResponse.once('finish',responseFinished);
      closingResponse.once('close',responseFinished);
      closingResponse.once('error',responseFinished);
    }
    if (server) {
      try { server.close(() => { serverClosed = true; maybeFinish(); }); }
      catch { serverClosed = true; }
    }
    maybeFinish();
    return shutdown;
  }
  return Object.freeze({start, stop, handle});
}
module.exports = {createCoordinator};
