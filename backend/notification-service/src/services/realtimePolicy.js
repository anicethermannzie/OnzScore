'use strict';

const { SERVER_EVENTS } = require('./notificationTypes');
const PUBLIC_MATCH_EVENT = 'PUBLIC_MATCH_EVENT';
const PROTECTED_PREDICTION_EVENT = 'PROTECTED_PREDICTION_EVENT';
const PUBLIC_FIELDS = {
  'match:started': { homeTeam: 'text', awayTeam: 'text', league: 'text' },
  'match:goal': { team: 'text', scorer: 'text', minute: 'minute', newScore: 'score' },
  'match:halftime': { score: 'score' },
  'match:ended': { finalScore: 'score' },
  'match:redcard': { team: 'text', player: 'text', minute: 'minute' },
  'live:score': { score: 'score', minute: 'minute', status: 'text' },
};
// Mirrors prediction-service/models/prediction.py and FREE_MARKET_FIELDS.
const FREE_MARKETS = {
  one_x_two: ['home_win', 'draw', 'away_win'],
  over_under: ['over_1_5', 'under_1_5', 'over_2_5', 'under_2_5', 'over_3_5', 'under_3_5'],
  btts: ['btts_yes', 'btts_no'],
  corners: ['over_8_5', 'under_8_5', 'over_9_5', 'under_9_5', 'over_10_5', 'under_10_5'],
  double_chance: ['dc_1x', 'dc_12', 'dc_x2'],
  clean_sheet: ['home_clean_sheet', 'away_clean_sheet'],
};
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.length <= 256;
const probability = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

function identifier(value) {
  if (typeof value === 'string' && /^[1-9][0-9]{0,9}$/.test(value)) value = Number(value);
  if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647) throw new Error('Invalid event identifier');
  return value;
}
function classifyEvent(event) {
  if (event === SERVER_EVENTS.PREDICTION_UPDATED) return PROTECTED_PREDICTION_EVENT;
  if (Object.hasOwn(PUBLIC_FIELDS, event)) return PUBLIC_MATCH_EVENT;
  throw new Error('Unknown realtime event');
}
function publicPayload(event, data, matchId) {
  if (classifyEvent(event) !== PUBLIC_MATCH_EVENT || !object(data)) throw new Error('Invalid public event');
  const output = { matchId: identifier(matchId) };
  for (const [field, kind] of Object.entries(PUBLIC_FIELDS[event])) {
    const value = data[field];
    if (kind === 'text' && text(value)) output[field] = value;
    else if (kind === 'minute' && (value === null || (Number.isInteger(value) && value >= 0 && value <= 300))) output[field] = value;
    else if (kind === 'score' && object(value) && ['home', 'away'].every(key => Number.isInteger(value[key]) && value[key] >= 0 && value[key] <= 100)) {
      output[field] = { home: value.home, away: value.away };
    } else throw new Error('Invalid public event payload');
  }
  return output;
}
function freePrediction(data) {
  const result = {};
  if (!object(data)) return result;
  for (const field of ['fixture_id', 'home_team_id', 'away_team_id', 'league_id', 'season']) {
    if (Number.isInteger(data[field]) && data[field] > 0) result[field] = data[field];
  }
  for (const field of ['home_team', 'away_team', 'league_name', 'generated_at', 'kickoff']) {
    if (text(data[field])) result[field] = data[field];
  }
  for (const field of ['home_win', 'draw', 'away_win']) if (probability(data[field])) result[field] = data[field];
  for (const field of ['home_market_odds', 'draw_market_odds', 'away_market_odds']) {
    if (typeof data[field] === 'number' && Number.isFinite(data[field]) && data[field] > 1) result[field] = data[field];
  }
  if (['HOME_WIN', 'DRAW', 'AWAY_WIN'].includes(data.prediction)) result.prediction = data.prediction;
  if (['high', 'medium', 'low'].includes(data.confidence)) result.confidence = data.confidence;
  if (typeof data.cached === 'boolean') result.cached = data.cached;
  if (object(data.markets)) {
    result.markets = {};
    for (const [family, fields] of Object.entries(FREE_MARKETS)) {
      const key = family === 'one_x_two' && Object.hasOwn(data.markets, '1x2') ? '1x2' : family;
      const market = data.markets[key];
      if (!object(market)) continue;
      const shaped = {};
      for (const field of fields) if (probability(market[field])) shaped[field] = market[field];
      if (Object.keys(shaped).length) result.markets[key] = shaped;
    }
  }
  return result;
}
function predictionPayload(data, plan, matchId) {
  if (!object(data) || !['free', 'vip'].includes(plan)) throw new Error('Invalid prediction authorization');
  if (plan === 'vip') return structuredClone(data);
  const wrapped = object(data.prediction);
  return { ...(wrapped ? { prediction: freePrediction(data.prediction) } : freePrediction(data)),
    matchId: identifier(matchId), plan, limited: true };
}
module.exports = { PUBLIC_MATCH_EVENT, PROTECTED_PREDICTION_EVENT, FREE_MARKETS,
  identifier, classifyEvent, publicPayload, predictionPayload };
