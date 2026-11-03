'use strict';
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let data;
    try { data = event.data.json(); } catch { return; }
    if (data?.title !== 'OnzScore disposable interoperability test' ||
        typeof data.testId !== 'string' || !/^[a-f0-9-]{36}$/.test(data.testId)) return;
    await self.registration.showNotification('OnzScore - disposable test only', {
      body:'Synthetic owner-controlled interoperability check. ID: ' + data.testId,
      tag:'onz-test-' + data.testId,
    });
    for (const client of await self.clients.matchAll({type:'window'}))
      client.postMessage({type:'ONZ_TEST_DISPLAY_REQUESTED', testId:data.testId});
  })());
});
// No click navigation, external requests, subscription export, or background sync.
