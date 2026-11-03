'use strict';
const https = require('node:https');
const tls = require('node:tls');
const { once } = require('node:events');
const { createAuthenticatedSocketAgent } = require('../src/services/internal/authenticatedSocketAgent');
// Public synthetic fixture material only; never use this key outside this test.
const KEY = "-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQDJ9IRRnpAPKVDG\nZYx56p0GWZ4SEHhjGH8PzqpjIUKdTsey/4bTimbgWVeigBC/GPSJ3ZRIFXo2iE2t\niGkaXDSVkAGRJmTEx9UE1EEE1UstSpbZb+r9FX31Th4EJX7v0TM+Li8q20votZjt\nxirTOZfhIW8FEshRug0OHWSNwWWjbAytaZNFpJ7kFhdIJmcnOPDZqbzVO1v2EjAr\nkiHEuAhlViByM3W0yny43W7vO0RqCMSNo0KTCPER5BiRIBFMH8bP6rJaUexpbtkX\nqTjV5U61P/0uUegYTPz0J/d8kmIae46EEDw4DM2J2E8N3QmjIltPLkEuMB+ywRgC\njXFbing1AgMBAAECggEAKcQFR2Hs9g271EP1ENOZ5NHM1HyOgSP0Rx8c8sJSpfjA\naP7acc46J2SisIseq36sOATYoS276CI5Ok2vOtHd2B5/jHatuVqAbe69gZPg5714\nxAAWz39N3NjqcT4V6d/QYqgnfgv7P2Wq+mWUvrk29Uq2TIzNW8WH5KbkgEKCVBDq\ndFog3FH+XxP6a2BvbNsFBB7K+Pc2nP9xiA9DGdiMXZSlfm31YB1BEmSV7F1k+Air\nz+6jz+Dj+DifJXatlGlsBK09v7Nh6DnG8Jlq0P4iz8zpWtShnG5ToehJFji/0L8L\n4hfRJtqXTDXNr9k1bXSgl6P92Tld3AZuYn9eOgjqgwKBgQD6WykWGsqcIgEeH3Cv\nq/pOT8KQ943lx5MMFqDO+Kk/Gt4YN52dai/LzNIbBAoqJYyG9CTHFeWymPbyBNxH\nykI3/IDmUToSxO+UC/2BrTzrkF4j1TepubuKGfIZir2KRQ2H0Vym32ZBoro/uskO\nBhE6CYE8aXGVlQDQI+0PIxZU7wKBgQDOggcfKYg9kwjUCYTUHqf8W8NR6UCi5S5u\ndo9xNHV+73c6Xau/1HdUPD19GIIA5vLhN0RxrRTQ/qly2rEI/3sWCNVY6eDKDs4u\nXQFzP5HnmR/4FXlRarlNJbUusPHFAJnmmsHNL44OIXEmjdTc76d1o+qfVda0jOby\nR437f9atGwKBgQCSoDdlAdXuMaAz8zf9Ox0DJoWOf940WHmP1+TgsxP0qJiw2EnQ\nevN5SgE331rQqmMuWuj7TKDVw+7FegFFbnjv70vTGHmJqpuiOo+DlmGamVf5ZpQO\nLIBg9qcrPG2cAKtXA1BfT3HFOTgZwRylwPnv4sc1CZCDidwLCy948RTQMwKBgQCN\nI+GqMsCjFPNbuIXIVIuLt0vvl/RNYUYyyWWQgcIsV46tnYfdPGGyeNmtvipcY3xs\n4VEuQJWRofw+O6nz9GkzziXC91Zjw2q31WlAU5ptKALplAOu2bp8N+F1YApeEuMc\n8XizvGTi04h6SUXLGyDhDn81F33/OK4/uRgZZG5dMQKBgC5yA08vsppvE/A1hvMx\ntrQy7ahAE3ZUS+egL4VoM+sMPPZVG4SgLgwWukALKGzv8iHU2vOQleZTb0N9zNpk\nNw6o3GLzWqi8B8zzVsOoeJrlbCAi7mUbM3J0ITe6kYDXj+OLaQIOB5nbISZTeFme\nIAGCnFjF1HLbsE6ws9jHHGRh\n-----END PRIVATE KEY-----\n";
const CERT = "-----BEGIN CERTIFICATE-----\nMIIDQDCCAiigAwIBAgIUNatm5mJ9cyLXUbuDZFBnX4mzJd8wDQYJKoZIhvcNAQEL\nBQAwHzEdMBsGA1UEAwwUcHVzaC1maXh0dXJlLmludmFsaWQwHhcNMjYxMDIxMDEz\nMjI0WhcNMzYxMDE4MDEzMjI0WjAfMR0wGwYDVQQDDBRwdXNoLWZpeHR1cmUuaW52\nYWxpZDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAMn0hFGekA8pUMZl\njHnqnQZZnhIQeGMYfw/OqmMhQp1Ox7L/htOKZuBZV6KAEL8Y9IndlEgVejaITa2I\naRpcNJWQAZEmZMTH1QTUQQTVSy1Kltlv6v0VffVOHgQlfu/RMz4uLyrbS+i1mO3G\nKtM5l+EhbwUSyFG6DQ4dZI3BZaNsDK1pk0WknuQWF0gmZyc48NmpvNU7W/YSMCuS\nIcS4CGVWIHIzdbTKfLjdbu87RGoIxI2jQpMI8RHkGJEgEUwfxs/qslpR7Glu2Rep\nONXlTrU//S5R6BhM/PQn93ySYhp7joQQPDgMzYnYTw3dCaMiW08uQS4wH7LBGAKN\ncVuKeDUCAwEAAaN0MHIwHQYDVR0OBBYEFKsAfQBZExRC4WgoMhh/oy2Rc/h6MB8G\nA1UdIwQYMBaAFKsAfQBZExRC4WgoMhh/oy2Rc/h6MA8GA1UdEwEB/wQFMAMBAf8w\nHwYDVR0RBBgwFoIUcHVzaC1maXh0dXJlLmludmFsaWQwDQYJKoZIhvcNAQELBQAD\nggEBAKsxuhuFYC7OPm498hEM9ZF+bkasDkzSIfJbIxa1JxtAPXzftTf1JRlx+4DT\nULRUWZjAPCcL2uza/pzr/j+LOZpKd14/eOLQKlMeokpghCamDNmbVRDD1LQsMvv8\nrXqCE9kK1I3L6Uw4+BtGZBnKyi+4v1/bbGTZ1AnDK2sKfnbpQvw89BvmS/vWtomu\nqZiQ4KDndIsCxQz/4h1mNmf38CAJVrVrog1wknN+yW3ZxemuXy42btqVWrsaJkbK\nujoDobeOPF6Ya4LAkVXea+ceus7lV5leN/YG7PW6PxjUThdQkxeV8falAU367wfR\nHZViuQgrGzjUox0VD2pnmuayVbk=\n-----END CERTIFICATE-----\n";
const HOSTNAME = 'push-fixture.invalid';
const makeError = code => Object.assign(new Error(code), {code});
let server, port, received, clients, peers, agents, requests, noDns;

beforeEach(async () => {
  clients = new Set(); peers = new Set(); agents = new Set(); requests = new Set();
  received = [];
  noDns = jest.fn((host, options, callback) => callback(new Error('Unexpected DNS')));
  server = https.createServer({key: KEY, cert: CERT}, (req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      received.push({method:req.method, url:req.url, headers:req.headers,
        body:Buffer.concat(chunks), servername:req.socket.servername});
      res.writeHead(201, {'Connection':'close'}); res.end('synthetic response');
    });
  });
  server.on('connection', socket => {
    peers.add(socket); socket.on('error', () => {});
  });
  server.on('tlsClientError', (err, socket) => socket.destroy());
  const ready = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await ready;
  expect(server.address().address).toBe('127.0.0.1');
  port = server.address().port;
});
afterEach(async () => {
  for (const request of requests) request.destroy();
  for (const agent of agents) agent.destroy();
  for (const socket of clients) socket.destroy();
  for (const socket of peers) socket.destroy();
  if (server.listening) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  await new Promise(resolve => setImmediate(resolve));
  expect(server.listening).toBe(false);
  for (const socket of clients) expect(socket.destroyed).toBe(true);
  for (const socket of peers) expect(socket.destroyed).toBe(true);
  expect(noDns).not.toHaveBeenCalled();
});
function openSocket(overrides = {}) {
  const socket = tls.connect({host:'127.0.0.1', port, servername:HOSTNAME, ca:CERT,
    rejectUnauthorized:true, checkServerIdentity:tls.checkServerIdentity,
    ALPNProtocols:['http/1.1'], lookup:noDns, ...overrides});
  clients.add(socket); socket.on('error', () => {});
  socket.setTimeout(2000, () => socket.destroy(new Error('Fixture socket timeout')));
  return socket;
}
async function authenticatedSocket() {
  const socket = openSocket();
  await once(socket, 'secureConnect');
  socket.setTimeout(0);
  expect(socket.authorized).toBe(true);
  expect(socket.remoteAddress).toBe('127.0.0.1');
  expect(tls.checkServerIdentity(HOSTNAME, socket.getPeerCertificate())).toBeUndefined();
  return socket;
}
function agentFor(socket, overrides = {}) {
  const agent = createAuthenticatedSocketAgent({socket, hostname:HOSTNAME, port, makeError, ...overrides});
  agents.add(agent); return agent;
}

test('real authenticated TLS socket hands off to native HTTPS with request preservation', async () => {
  const agent = agentFor(await authenticatedSocket());
  const body = Buffer.from([0,1,2,127,128,255]);
  const path = '/opaque%2Ftoken?x=%2B&empty=';
  const result = await new Promise((resolve, reject) => {
    const request = https.request({hostname:HOSTNAME, port, path, method:'POST', agent, lookup:noDns,
      headers:{TTL:'21600', Urgency:'normal', Authorization:'synthetic-fixture-only',
        'Content-Type':'application/octet-stream', 'Content-Length':body.length}},
    response => {
      const chunks = []; response.on('data', chunk => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({status:response.statusCode, body:Buffer.concat(chunks).toString()}));
    });
    requests.add(request); request.on('error', reject);
    request.setTimeout(2000, () => request.destroy(new Error('Fixture request timeout')));
    request.end(body);
  });
  expect(result).toEqual({status:201, body:'synthetic response'});
  expect(received).toHaveLength(1);
  expect(received[0]).toMatchObject({method:'POST', url:path, body, servername:HOSTNAME,
    headers:{ttl:'21600', urgency:'normal', authorization:'synthetic-fixture-only',
      'content-type':'application/octet-stream', 'content-length':String(body.length)}});
  expect(agent.keepAlive).toBe(false);
  expect(agent.maxCachedSessions).toBe(0);
});
test('native TLS rejects untrusted certificate', async () => {
  const socket = openSocket({ca:[]});
  await expect(once(socket, 'secureConnect')).rejects.toMatchObject({code:'DEPTH_ZERO_SELF_SIGNED_CERT'});
  expect(received).toHaveLength(0);
});
test('native TLS rejects hostname mismatch', async () => {
  const socket = openSocket({servername:'wrong-fixture.invalid'});
  await expect(once(socket, 'secureConnect')).rejects.toMatchObject({code:'ERR_TLS_CERT_ALTNAME_INVALID'});
  expect(received).toHaveLength(0);
});
test('helper rejects authenticated identity for another hostname', async () => {
  const socket = await authenticatedSocket();
  expect(() => agentFor(socket, {hostname:'wrong-fixture.invalid'})).toThrow('TLS_VERIFICATION_FAILED');
});
test('socket is supplied once with no connection fallback', async () => {
  const socket = await authenticatedSocket();
  const agent = agentFor(socket);
  expect(agent.createConnection({host:HOSTNAME, port})).toBe(socket);
  expect(() => agent.createConnection({host:HOSTNAME, port})).toThrow('INVALID_CONNECTION_REUSE');
  expect(clients.size).toBe(1);
});
test('destroyed socket is rejected', async () => {
  const socket = await authenticatedSocket(); socket.destroy();
  expect(() => agentFor(socket)).toThrow('INVALID_AUTHENTICATED_SOCKET');
});
test('socket before authentication is rejected', () => {
  const socket = openSocket();
  expect(socket.authorized).toBe(false);
  expect(() => agentFor(socket)).toThrow('INVALID_AUTHENTICATED_SOCKET');
});
test('objects pretending to be TLS sockets are rejected', () => {
  expect(() => agentFor({encrypted:true, authorized:true, destroyed:false, remotePort:port}))
    .toThrow('INVALID_AUTHENTICATED_SOCKET');
});
test.each(['hostname','port'])('handoff rejects changed %s', async field => {
  const agent = agentFor(await authenticatedSocket());
  const options = {host:HOSTNAME, port};
  if (field === 'hostname') options.host = 'wrong-fixture.invalid';
  else options.port = port + 1;
  expect(() => agent.createConnection(options)).toThrow('INVALID_AGENT_DESTINATION');
});
test('handoff rechecks socket authentication', async () => {
  const socket = await authenticatedSocket(); const agent = agentFor(socket);
  socket.authorized = false;
  expect(() => agent.createConnection({host:HOSTNAME, port})).toThrow('INVALID_AUTHENTICATED_SOCKET');
});
