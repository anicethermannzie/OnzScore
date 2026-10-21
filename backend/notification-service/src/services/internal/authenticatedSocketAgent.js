'use strict';

const https = require('node:https');
const tls = require('node:tls');
const { isIP } = require('node:net');

// Internal mechanism only: the production caller must first enforce endpoint,
// public-IP, pinning and peer checks. This helper never opens a connection.
function createAuthenticatedSocketAgent({ socket, hostname, port, makeError }) {
  if (typeof makeError !== 'function') throw new Error('Invalid internal agent configuration');
  const fail = code => { throw makeError(code); };
  if (typeof hostname !== 'string' || hostname.length > 253 || isIP(hostname) ||
      !hostname.split('.').every(label => label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label)) ||
      !Number.isInteger(port) || port < 1 || port > 65535) fail('INVALID_AGENT_DESTINATION');
  function authenticate() {
    if (!(socket instanceof tls.TLSSocket) || socket.destroyed || socket.encrypted !== true ||
        socket.authorized !== true) fail('INVALID_AUTHENTICATED_SOCKET');
    let identityError;
    try { identityError = tls.checkServerIdentity(hostname, socket.getPeerCertificate()); }
    catch { fail('TLS_VERIFICATION_FAILED'); }
    if (identityError) fail('TLS_VERIFICATION_FAILED');
    if (socket.remotePort !== port) fail('INVALID_AGENT_DESTINATION');
  }
  authenticate();
  const agent = new https.Agent({ keepAlive: false, maxSockets: 1, maxCachedSessions: 0 });
  let handedOut = false;
  agent.createConnection = connectionOptions => {
    if (handedOut) fail('INVALID_CONNECTION_REUSE');
    if (!connectionOptions || connectionOptions.host !== hostname || Number(connectionOptions.port) !== port ||
        connectionOptions.socketPath || connectionOptions.rejectUnauthorized === false ||
        (connectionOptions.servername && connectionOptions.servername !== hostname)) fail('INVALID_AGENT_DESTINATION');
    authenticate();
    handedOut = true;
    return socket;
  };
  return agent;
}

module.exports = { createAuthenticatedSocketAgent };
