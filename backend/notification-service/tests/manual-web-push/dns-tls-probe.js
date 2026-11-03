'use strict';
const tls = require('node:tls');
const { BlockList } = require('node:net');
const { performance } = require('node:perf_hooks');
const { requireGate, approveHost, policy, reportFailure } = require('./fixture-safety');
async function probe({hostname, confirmation}) {
  approveHost(hostname);
  requireGate(confirmation, 'ALLOW_ONE_DNS_TLS_PROBE:' + hostname);
  let socket, timer, cancelled = false;
  const started = performance.now();
  try {
    await Promise.race([
      (async () => {
        const destination = await policy.validateEndpoint('https://' + hostname + '/');
        if (cancelled) throw new Error('DEADLINE');
        const pinned = destination.addresses[0];
        const peer = new BlockList();
        peer.addAddress(pinned.address, pinned.family === 4 ? 'ipv4' : 'ipv6');
        await new Promise((resolve, reject) => {
          socket = tls.connect({host:pinned.address, family:pinned.family, port:443,
            servername:hostname, rejectUnauthorized:true,
            checkServerIdentity:tls.checkServerIdentity, ALPNProtocols:['http/1.1'],
            lookup:(_host, _options, callback) => callback(new Error('DNS_FALLBACK_REJECTED'))});
          socket.on('error', () => reject(new Error('TLS_FAILED')));
          socket.on('close', () => reject(new Error('TLS_CLOSED')));
          socket.setTimeout(5000, () => reject(new Error('INACTIVITY')));
          socket.once('secureConnect', () => {
            try {
              if (!socket.authorized || tls.checkServerIdentity(hostname, socket.getPeerCertificate()) ||
                  socket.remotePort !== 443 ||
                  !peer.check(socket.remoteAddress, pinned.family === 4 ? 'ipv4' : 'ipv6'))
                throw new Error('PEER_REJECTED');
              resolve();
            } catch { reject(new Error('TLS_FAILED')); }
          });
        });
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => { cancelled = true; reject(new Error('DEADLINE')); }, 10000);
      }),
    ]);
    return {ok:true, hostname, tlsVerified:true, httpSent:false,
      elapsedMs:Math.round(performance.now() - started)};
  } finally {
    cancelled = true; clearTimeout(timer); socket?.setTimeout(0); socket?.destroy();
  }
}
module.exports = { probe };
if (require.main === module) {
  probe({hostname:process.env.ONZ_PUSH_APPROVED_HOST, confirmation:process.env.ONZ_PUSH_PROBE_CONFIRM})
    .then(result => console.log(JSON.stringify(result)), reportFailure);
}
