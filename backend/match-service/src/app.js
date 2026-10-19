const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const matchRoutes = require('./routes/matchRoutes');
const logger = require('./utils/logger');
const redis = require('./config/redis');
const { healthRouter } = require('./health');

const app = express();

// ── Proxy awareness ──────────────────────────────────────────────────────────
// Requests arrive only from the nginx gateway, so req.ip was the gateway's
// address for every caller. That turned the limiter below into one global bucket
// shared by the entire user base — roughly 7 requests per minute for everyone
// combined, after which every customer got a 429. Trusting exactly one hop
// restores the real client IP without letting a client forge it.
app.set('trust proxy', 1);

// ── Security middleware ──────────────────────────────────────────────────────
app.use(helmet());

app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true,
}));

// ── Health / readiness ───────────────────────────────────────────────────────
// Mounted before the rate limiter: Docker's probes must never be throttled.
// redis here is the cache wrapper, whose ping() answers PONG even while it
// serves from the in-memory fallback, so /ready reports the service as
// usable in that degraded mode rather than taking it out of rotation.
app.use(healthRouter({ service: 'match-service', redis }));

// ── Rate limiting: 100 requests / 15 min per client IP ───────────────────────
// This exists to stop one abusive *external* caller from hammering the API.
// It was also catching prediction-service, which calls match-service directly
// over the Docker network (not through nginx) for every sub-call a prediction
// needs — team stats, odds, H2H, fixture lookup. A single batch of ~28
// fixtures is well over 100 of those calls, all from prediction-service's one
// container IP, so match-service started 429ing its own internal caller and
// the Predictions page went down with "quota may be exhausted" even though
// API-Football itself was fine. Real external traffic always arrives via
// nginx, which sets X-Forwarded-For; direct container-to-container calls
// never have it, so that header reliably tells the two apart.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
  skip: (req) => req.path === '/health' || !req.headers['x-forwarded-for'],
});
app.use(limiter);

// ── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10kb' }));

// ── Routes ───────────────────────────────────────────────────────────────────
app.use('/', matchRoutes);

// ── 404 handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// ── Global error handler ─────────────────────────────────────────────────────
// err.message can carry upstream URLs and driver internals, so it is logged but
// never returned to the client.
app.use((err, req, res, _next) => {
  logger.error('Unhandled error', { error: err.message, path: req.originalUrl, stack: err.stack });
  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 ? 'Internal server error' : 'Request failed',
  });
});

module.exports = app;
