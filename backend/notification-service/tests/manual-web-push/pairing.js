'use strict';
(() => {
  const originView = document.getElementById('origin');
  const challengeView = document.getElementById('challenge');
  const status = document.getElementById('status');
  const pairButton = document.getElementById('pair');
  const closeButton = document.getElementById('close');
  let capability, requestId, controller, timer, started = false, stopped = false;
  const origin = window.location.origin;
  function discard(message) {
    stopped = true; capability = undefined; requestId = undefined;
    clearTimeout(timer); controller?.abort();
    pairButton.disabled = true; closeButton.disabled = true;
    status.textContent = message;
  }
  try {
    const parsed = new URL(origin);
    if (window.top !== window.self || !window.isSecureContext ||
        parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' ||
        !parsed.port || parsed.origin !== origin || window.location.href !== origin + '/') throw new Error();
    originView.textContent = origin;
  } catch { discard('Pairing unavailable.'); return; }
  window.addEventListener('pagehide',() => discard('Session abandoned.'),{once:true});
  async function post(route, body, extra = {}) {
    const response = await fetch(origin + route,{
      method:'POST', mode:'same-origin', credentials:'omit', redirect:'error',
      cache:'no-store', referrerPolicy:'no-referrer',
      headers:{'Content-Type':'application/json',...extra},
      body:JSON.stringify(body), signal:controller.signal,
    });
    if (stopped || !response.ok || response.redirected || response.url !== origin + route) throw new Error();
    const value = await response.json();
    if (stopped || !value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  }
  pairButton.addEventListener('click',async event => {
    if (event.isTrusted !== true || started || stopped) return;
    started = true; pairButton.disabled = true;
    controller = new AbortController();
    timer = setTimeout(() => discard('Pairing timed out. Start a separately authorized new session.'),35000);
    try {
      // This nonce only binds stage B to the browser that requested stage A.
      requestId = Array.from(crypto.getRandomValues(new Uint8Array(32)),b => b.toString(16).padStart(2,'0')).join('');
      const challenge = await post('/pair/challenge',{requestId});
      if (Object.keys(challenge).join(',') !== 'label' || typeof challenge.label !== 'string' ||
          !/^[a-f0-9]{16}$/.test(challenge.label)) throw new Error();
      challengeView.textContent = challenge.label;
      status.textContent = 'Waiting for explicit terminal approval. Compare the exact origin and challenge.';
      const result = await post('/pair',{label:challenge.label,requestId});
      requestId = undefined;
      if (Object.keys(result).sort().join(',') !== 'capability,operation' ||
          result.operation !== 'close' || typeof result.capability !== 'string' ||
          !/^[a-f0-9]{64}$/.test(result.capability)) throw new Error();
      capability = result.capability;
      closeButton.disabled = false;
      status.textContent = 'Paired. Only local session closure is enabled.';
    } catch { if (!stopped) discard('Pairing denied, disconnected, or expired. No retry in this session.'); }
    finally { clearTimeout(timer); }
  });
  closeButton.addEventListener('click',async event => {
    if (event.isTrusted !== true || stopped || !capability) return;
    const value = capability; capability = undefined; closeButton.disabled = true;
    controller = new AbortController();
    timer = setTimeout(() => discard('Local closure timed out.'),5000);
    try {
      const result = await post('/close',{}, {'X-Onz-Capability':value});
      if (Object.keys(result).join(',') !== 'closed' || result.closed !== true) throw new Error();
      discard('Local session closed.');
    } catch { if (!stopped) discard('Local closure failed. No retry.'); }
    finally { clearTimeout(timer); }
  });
})();
