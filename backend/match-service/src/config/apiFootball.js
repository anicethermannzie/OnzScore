const axios = require('axios');
const logger = require('../utils/logger');

const apiFootball = axios.create({
  baseURL: 'https://v3.football.api-sports.io',
  headers: {
    // Direct api-sports.io access (dashboard.api-football.com), not the
    // RapidAPI marketplace — that would need x-rapidapi-key/x-rapidapi-host
    // instead, and a different key from a different dashboard.
    'x-apisports-key': process.env.RAPID_API_KEY,
  },
  timeout: 10000,
});

// ── Outbound throttle ────────────────────────────────────────────────────────
// A prediction for one fixture costs 5 upstream calls (fixture, two team-stats,
// H2H, odds), and prediction-service builds several fixtures concurrently. That
// fan-out can fire dozens of calls within the same second — well under this
// service's own per-client rate limit, but far over API-Football's per-minute
// subscription cap, which then 429s everything (including cheap, cached
// lookups like /matches/date) for the rest of that window. Concurrency limits
// upstream cap how many fixtures run at once; they don't cap the call *rate*,
// since each call tends to resolve or fail fast and immediately frees its slot.
//
// This spaces every outbound API-Football call at least MIN_INTERVAL_MS apart,
// globally, regardless of how many callers are waiting — so the account never
// exceeds its real per-minute budget no matter how much concurrent demand
// prediction-service or anything else throws at it. Callers queue; none are
// rejected.
const RATE_LIMIT_PER_MINUTE = Number(process.env.API_FOOTBALL_RATE_LIMIT_PER_MINUTE) || 30;
const SAFETY_FACTOR = 0.9; // margin below the stated plan limit
const MIN_INTERVAL_MS = Math.ceil(60000 / (RATE_LIMIT_PER_MINUTE * SAFETY_FACTOR));

let nextAvailableAt = 0;

function throttle() {
  const now = Date.now();
  const scheduledAt = Math.max(now, nextAvailableAt);
  nextAvailableAt = scheduledAt + MIN_INTERVAL_MS;
  const delay = scheduledAt - now;
  return delay > 0 ? new Promise((resolve) => setTimeout(resolve, delay)) : Promise.resolve();
}

// ── Request interceptor ──────────────────────────────────────────────────────
apiFootball.interceptors.request.use(async (config) => {
  await throttle();
  if (process.env.NODE_ENV === 'development') {
    const params = new URLSearchParams(config.params).toString();
    logger.debug('API-Football request', { method: config.method?.toUpperCase(), url: config.url, params });
  }
  return config;
});

// ── Response interceptor ─────────────────────────────────────────────────────
apiFootball.interceptors.response.use(
  (response) => {
    // Surface API-Football's own error field (status 200 with errors array)
    const { errors } = response.data;
    if (errors && Object.keys(errors).length > 0) {
      const message = Object.values(errors).join(', ');
      const err = new Error(`API-Football error: ${message}`);
      err.status = 502;
      return Promise.reject(err);
    }
    return response;
  },
  (error) => {
    const status = error.response?.status;
    const message = error.response?.data?.message || error.message;
    logger.error('API-Football error', { status, error: message });

    if (status === 429) {
      const rateLimitErr = new Error('API-Football rate limit exceeded');
      rateLimitErr.status = 429;
      return Promise.reject(rateLimitErr);
    }

    return Promise.reject(error);
  }
);

module.exports = apiFootball;
