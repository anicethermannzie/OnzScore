// Run normally for a passing regression; --baseline loads the audited sources
// from Git into memory and is expected to fail the same security assertion.
const assert = require('node:assert/strict');
const path = require('node:path'), vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const Module = require('node:module'), http = require('node:http');
const { randomBytes, randomUUID } = require('node:crypto');
const root = path.resolve(__dirname, '../../..');
const baseline = process.argv.includes('--baseline');
const sha = 'e041bca4b1222f9267cd6b6024359edf7bbcd825';
function source(relative) { return execFileSync('git', ['show', `${sha}:${relative}`], { cwd: root, encoding: 'utf8' }); }
function loadBaseline(relative) {
  const filename = path.join(root, relative), mod = new Module(filename, module);
  mod.filename = filename; mod.paths = Module._nodeModulePaths(path.dirname(filename));
  require.cache[filename] = mod; mod._compile(source(relative), filename);
}
const logger = require('../src/utils/logger');
for (const level of ['info', 'warn', 'error', 'debug']) logger[level] = () => {};
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.INTERNAL_API_KEY = randomBytes(32).toString('hex');
if (baseline) for (const relative of ['src/services/sessionValidation.js', 'src/services/socketService.js', 'src/controllers/notificationController.js']) {
  loadBaseline('backend/notification-service/' + relative);
}
const jwt = require('jsonwebtoken'), { io: connect } = require('../../../frontend/node_modules/socket.io-client');
const types = require('../src/services/notificationTypes'), service = require('../src/services/socketService');
const { FREE_MARKETS } = require('../src/services/realtimePolicy');
const { httpServer, io } = require('../src/app');
let plan = 'free';
const authority = http.createServer((req, res) => {
  let body = ''; req.on('data', chunk => { body += chunk; });
  req.on('end', () => {
    assert.equal(req.headers['x-internal-api-key'], process.env.INTERNAL_API_KEY);
    const tokens = JSON.parse(body).tokens;
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ active: tokens.map(() => true), plans: tokens.map(() => plan) }));
  });
});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(predicate) {
  const start = Date.now();
  while (!predicate()) { if (Date.now() - start > 2000) throw new Error('Synthetic condition timed out'); await delay(5); }
}
async function main() {
  const clients = new Set();
  let restLeaks = 0, redisLeaks = 0, publicLeaks = 0, freeShaped = 0, vipFull = 0;
  try {
    await new Promise(resolve => authority.listen(0, '127.0.0.1', resolve));
    process.env.AUTH_SERVICE_URL = `http://127.0.0.1:${authority.address().port}`;
    service.initSocketService(io); await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${httpServer.address().port}`;
    let forward;
    if (baseline) {
      const code = source('backend/notification-service/src/server.js');
      forward = vm.runInNewContext(code.slice(code.indexOf('function handleRedisMessage'), code.indexOf('async function start()')) + ';handleRedisMessage',
        { io, ...types, ...service, logger });
    } else forward = (channel, raw) => require('../src/services/redisForwarding').forwardRedisMessage(io, channel, raw);
    for (const profile of ['anonymous', 'free', 'registration-trial', 'expired-trial', 'vip', 'stripe-trial', 'downgraded', 'expired-vip']) {
      plan = ['vip', 'stripe-trial'].includes(profile) ? 'vip' : 'free';
      const token = profile === 'anonymous' ? null : jwt.sign({ id: 7, sid: randomUUID(), plan: ['downgraded', 'expired-vip'].includes(profile) ? 'vip' : plan,
        trial_ends_at: profile === 'registration-trial' ? '2099-01-01' : '2000-01-01' }, process.env.JWT_ACCESS_SECRET, { expiresIn: 600 });
      const client = connect(base, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false }); clients.add(client);
      await new Promise((resolve, reject) => { client.once('connect', resolve); client.once('connect_error', reject); });
      client.emit('subscribe:match', { matchId: 1 }); client.emit('subscribe:league', { leagueId: 9 });
      client.emit('subscribe:predictions', { matchId: 1 });
      await waitFor(() => io.sockets.sockets.get(client.id)?.rooms.has('league:9') && (!token || io.sockets.sockets.get(client.id)?.rooms.has('predictions:1')));
      const payload = { markets: Object.fromEntries(Object.entries(FREE_MARKETS).map(([name, fields]) => [name, Object.fromEntries(fields.map(field => [field, 0.5]))])),
        reasoning: 'SYNTHETIC_PRIVATE', factors: { private: true }, all_markets: ['private'], unknown: { raw_match: true } };
      for (let index = 0; index < 12; index++) payload.markets[`synthetic_vip_market_${index}`] = { probability: 0.7 };
      const packets = []; client.on('prediction:updated', packet => packets.push(packet));
      for (const transport of ['REST', 'Redis']) {
        packets.length = 0;
        if (transport === 'REST') {
          const response = await fetch(base + '/notify/match-event', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Internal-Api-Key': process.env.INTERNAL_API_KEY },
            body: JSON.stringify({ type: 'prediction:updated', matchId: 1, leagueId: 9, data: { prediction: payload } }) }); assert.equal(response.status, 200);
        } else await forward(types.REDIS_CHANNELS.NOTIFICATIONS, JSON.stringify({ type: 'prediction:updated', matchId: 1, data: payload }));
        await delay(40);
        const premium = packets.some(packet => packet.prediction?.reasoning === 'SYNTHETIC_PRIVATE');
        if (plan === 'free' && premium) { if (transport === 'REST') restLeaks++; else redisLeaks++; }
        if (token && plan === 'free' && packets.some(packet => packet.limited === true && Object.keys(packet.prediction.markets).length === 6)) freeShaped++;
        if (plan === 'vip' && premium) vipFull++;
        if (!token) assert.equal(packets.length, 0);
      }
      if (!token) {
        client.on('match:goal', packet => { if (packet.reasoning === 'SYNTHETIC_PRIVATE') publicLeaks++; });
        await forward(types.REDIS_CHANNELS.NOTIFICATIONS, JSON.stringify({ type: 'match:event', matchId: 1,
          data: { event: 'match:goal', eventData: { team: 'Home', scorer: 'Player', minute: 1, newScore: { home: 1, away: 0 }, reasoning: 'SYNTHETIC_PRIVATE' } } }));
        await delay(40);
      }
      client.disconnect(); await waitFor(() => io.sockets.sockets.size === 0);
    }
  } finally {
    for (const client of clients) client.disconnect();
    await new Promise(resolve => io.close(resolve)); await new Promise(resolve => authority.close(resolve));
  }
  console.log(JSON.stringify({ implementation: baseline ? sha : 'working-tree', profiles: 8, predictionCases: 16,
    restPremiumExposures: restLeaks, redisPremiumExposures: redisLeaks, anonymousPublicLabelExposures: publicLeaks,
    freeShapedResponses: freeShaped, vipFullResponses: vipFull }));
  assert.equal(restLeaks + redisLeaks + publicLeaks, 0, 'Premium disclosure regression');
  assert.equal(freeShaped, 10); assert.equal(vipFull, 4);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
