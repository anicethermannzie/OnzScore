const { classifyEvent, publicPayload, predictionPayload, PUBLIC_MATCH_EVENT } = require('../src/services/realtimePolicy');

test.each([
  ['match:started', { homeTeam: 'Home', awayTeam: 'Away', league: 'League' }],
  ['match:goal', { team: 'Home', scorer: 'Player', minute: 10, newScore: { home: 1, away: 0 } }],
  ['match:halftime', { score: { home: 1, away: 0 } }],
  ['match:ended', { finalScore: { home: 1, away: 0 } }],
  ['match:redcard', { team: 'Home', player: 'Player', minute: null }],
  ['live:score', { score: { home: 1, away: 0 }, minute: 10, status: '1H' }],
])('%s preserves public fields and excludes unknown nested context', (event, expected) => {
  const input = structuredClone(expected);
  input.reasoning = { private: true };
  for (const key of ['score', 'newScore', 'finalScore']) if (input[key]) input[key].analysis = { private: true };
  const before = structuredClone(input);
  expect(classifyEvent(event)).toBe(PUBLIC_MATCH_EVENT);
  expect(publicPayload(event, input, 1)).toEqual({ matchId: 1, ...expected });
  expect(input).toEqual(before);
});
test.each(['unknown:event', 'toString', '__proto__'])('unknown event %s is rejected, never broadcast', event => {
  expect(() => classifyEvent(event)).toThrow();
});
test('invalid public schema values cannot carry nested private objects', () => {
  expect(() => publicPayload('match:started', { homeTeam: { private: true }, awayTeam: 'Away', league: 'League' }, 1)).toThrow();
  expect(() => publicPayload('live:score', { score: { home: '1', away: 0 }, minute: 1, status: '1H' }, 1)).toThrow();
  // Existing pollers invoke public helpers synchronously. Validation errors
  // must be catchable by their fixture boundary, not unhandled rejections.
  const { emitToMatchRoom } = require('../src/services/socketService');
  expect(() => emitToMatchRoom({}, 1, 'live:score', {})).toThrow();
});
test('unwrapped free predictions use the same allowlist and never mutate the VIP source', () => {
  const input = { fixture_id: 1, home_win: 0.5, reasoning: 'private',
    markets: { btts: { btts_yes: 0.6, btts_no: 0.4, reasoning: 'private' }, handicap: { private: true } } };
  expect(predictionPayload(input, 'free', 1)).toEqual({ fixture_id: 1, home_win: 0.5,
    markets: { btts: { btts_yes: 0.6, btts_no: 0.4 } }, matchId: 1, plan: 'free', limited: true });
  const vip = predictionPayload(input, 'vip', 1); expect(vip).toEqual(input); expect(vip).not.toBe(input);
  vip.markets.btts.btts_yes = 0; expect(input.markets.btts.btts_yes).toBe(0.6);
});
