'use strict';
// Importing this module never reads stdin, writes output, or approves anything.
function createTerminalApproval({input = process.stdin, output = process.stdout,
  interrupts = process, setTimer = setTimeout, clearTimer = clearTimeout,
  timeoutMs = 30000} = {}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000 ||
      typeof setTimer !== 'function' || typeof clearTimer !== 'function') throw new Error('APPROVAL_REJECTED');
  // Lazy ownership: no listeners until a valid request starts. Settlement
  // releases request resources, but errors remain owned until explicit handoff.
  // The caller must install successor error handlers on BOTH terminals before
  // dispose(). Arbitrarily delayed EventEmitter errors have no safe time limit.
  let used = false, disposed = false, ownsErrors = false, pendingCancel = null;
  function terminalError() { if (pendingCancel) pendingCancel(); }
  function approvePair(context) {
    if (used) return Promise.resolve(false);
    used = true; // Reserve before output or any asynchronous work; never retry.
    try {
      const {label,origin,signal} = context;
      const url = new URL(origin);
      if (typeof label !== 'string' || typeof origin !== 'string' ||
          !/^[a-f0-9]{16}$/.test(label) || url.origin !== origin ||
          url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port ||
          !signal || typeof signal.addEventListener !== 'function' ||
          typeof signal.removeEventListener !== 'function' || signal.aborted ||
          input?.isTTY !== true || output?.isTTY !== true ||
          input.readableEnded || input.destroyed || output.destroyed ||
          typeof input.on !== 'function' || typeof input.removeListener !== 'function' ||
          typeof input.resume !== 'function' || typeof input.pause !== 'function' ||
          typeof input.listenerCount !== 'function' || input.listenerCount('data') !== 0 ||
          typeof output.write !== 'function' || typeof output.on !== 'function' ||
          typeof output.removeListener !== 'function' ||
          typeof interrupts?.on !== 'function' || typeof interrupts.removeListener !== 'function') return Promise.resolve(false);
      return new Promise(resolve => {
        let done = false, text = '', timer;
        const wasFlowing = input.readableFlowing === true;
        const expected = 'APPROVE ' + label + ' ' + origin;
        function finish(approved) {
          if (done) return;
          done = true; text = ''; clearTimer(timer);
          pendingCancel = null;
          for (const event of ['end','close']) input.removeListener(event,cancel);
          input.removeListener('data',data);
          for (const event of ['SIGINT','SIGTERM']) interrupts.removeListener(event,cancel);
          signal.removeEventListener('abort',cancel);
          if (!wasFlowing) { try { input.pause(); } catch {} }
          resolve(approved === true && !signal.aborted);
        }
        function cancel() { finish(false); }
        function data(chunk) {
          try {
            if (!(typeof chunk === 'string' || Buffer.isBuffer(chunk)) ||
                Buffer.byteLength(chunk) + Buffer.byteLength(text) > 256) { cancel(); return; }
            const next = chunk.toString();
            if (!/^[\x20-\x7e\r\n]*$/.test(next)) { cancel(); return; }
            text += next;
            if (text.includes('\n')) finish(text === expected + '\n' || text === expected + '\r\n');
          } catch { cancel(); }
        }
        try {
          pendingCancel = cancel;
          input.on('error',terminalError);
          output.on('error',terminalError);
          ownsErrors = true;
          for (const event of ['end','close']) input.on(event,cancel);
          input.on('data',data);
          for (const event of ['SIGINT','SIGTERM']) interrupts.on(event,cancel);
          signal.addEventListener('abort',cancel,{once:true});
          timer = setTimer(cancel,timeoutMs);
          // Only non-secret, strictly validated selection data is displayed.
          output.write('Pairing origin: ' + origin + '\nChallenge: ' + label +
            '\nCompare both with the browser. To approve, type exactly:\n' + expected + '\n');
          if (signal.aborted) cancel();
          if (!done) input.resume();
        } catch { cancel(); }
      });
    } catch { return Promise.resolve(false); }
  }
  // Idempotent disposal is an ownership transfer, never an unguarded detach.
  // Reject an unsafe handoff without changing the pending authorization.
  approvePair.dispose = function dispose() {
    if (disposed) return;
    if (ownsErrors) {
      for (const stream of [input,output]) {
        if (typeof stream.listeners !== 'function' ||
            !stream.listeners('error').some(listener => listener !== terminalError)) {
          throw new Error('TERMINAL_ERROR_OWNER_REQUIRED');
        }
      }
    }
    used = true;
    if (pendingCancel) pendingCancel();
    if (ownsErrors) {
      input.removeListener('error',terminalError);
      output.removeListener('error',terminalError);
      ownsErrors = false;
    }
    disposed = true;
  };
  return approvePair;
}
module.exports = {createTerminalApproval};
