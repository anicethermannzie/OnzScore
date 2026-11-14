const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const authRoutes = require('./routes/authRoutes');
const billingRoutes = require('./routes/billingRoutes');
const billingController = require('./controllers/billingController');
const mobileMoneyController = require('./controllers/mobileMoneyController');
const logger = require('./utils/logger');
const { healthRouter } = require('./health');
const { pool } = require('./config/database');

const app = express();

// ── Proxy awareness ──────────────────────────────────────────────────────────
// The service only ever receives connections from the nginx gateway, so req.ip
// was resolving to the gateway's address for every request. That made the rate
// limiter below a single global bucket shared by the entire user base (~7
// requests/minute for everyone combined) and made its brute-force protection
// meaningless. Trusting exactly one hop restores the real client IP from
// X-Forwarded-For without letting a client forge it — nginx overwrites the
// header it appends to.
app.set('trust proxy', 1);

// ── Security middleware ──────────────────────────────────────────────────────
app.use(helmet());

app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true,
}));

// ── Health / readiness ───────────────────────────────────────────────────────
// Mounted before the rate limiter: Docker's probes must never be throttled.
app.use(healthRouter({ service: 'auth-service', pgPool: pool }));

// Service-authenticated introspection has separate admission and database
// limits. Do not put server-to-server checks in the client-IP limiter:
// every connected socket would otherwise share and exhaust the same bucket.
app.use('/internal', require('./routes/sessionStatusRoutes'));

// ── Rate limiting ────────────────────────────────────────────────────────────
// Baseline for the whole service, per client IP.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});
app.use(limiter);

// Credential endpoints get a far tighter budget: 10 attempts per 15 minutes per
// IP. Successful logins are not counted, so a legitimate user who signs in on
// several devices is unaffected while online guessing is throttled to a crawl.
const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.' },
});

// ── Stripe webhook (raw body) ─────────────────────────────────────────────────
// Registered ahead of the global express.json() below: Stripe's signature
// covers the exact request bytes, so this route must read the body as a raw
// Buffer via express.raw() before anything JSON-parses (and thereby mutates)
// it. Express runs middleware/routes in registration order, and this handler
// always ends the response itself, so requests to this exact path never reach
// express.json() below it.
app.post(
  '/api/auth/billing/webhook',
  express.raw({ type: 'application/json', limit: '1mb' }),
  billingController.webhook
);

// ── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// ── Routes ───────────────────────────────────────────────────────────────────
// ── Mobile Money (CinetPay), unauthenticated parts ───────────────────────────
// The offer is shown on the public pricing page. CinetPay calls notify (GET to
// test the URL, POST form-encoded per payment event); it carries no token and
// is never trusted — the controller re-checks every transaction with CinetPay.
const notifyLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false });
app.get('/api/auth/billing/mobile-money/offer', mobileMoneyController.getOffer);
app.get('/api/auth/billing/pass/offer', billingController.getPassOffer);
app.get('/api/auth/billing/mobile-money/notify', notifyLimiter, mobileMoneyController.notify);
app.post('/api/auth/billing/mobile-money/notify', notifyLimiter, mobileMoneyController.notify);

app.use('/api/auth/login', credentialLimiter);
app.use('/api/auth/register', credentialLimiter);
// Entering a code is a guess at a secret, so it gets the same tight budget as a password. Asking for
// a new code counts every request (like forgot-password below): it sends an e-mail. The per-request
// and per-account limits (1 a minute, 6 per request, 10 an hour) are in challengeModel / challengeService.
app.use('/api/auth/verify-code', credentialLimiter);
const resendCodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.', code: 'too_many_attempts' },
});
app.use('/api/auth/resend-code', resendCodeLimiter);
// forgot-password always answers 200 (so it cannot reveal which addresses have
// an account). credentialLimiter skips successful responses, which would mean it
// never counted a single forgot-password request: this one counts every request.
// The per-address limit (3 e-mails per hour) lives in passwordResetController.
const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.' },
});
app.use('/api/auth/forgot-password', forgotPasswordLimiter);
app.use('/api/auth/reset-password', credentialLimiter);
// Only wrong current passwords count (successes are skipped); the per-account
// lock is in authController.changePassword.
app.use('/api/auth/change-password', credentialLimiter);
// Bearer-token-authenticated routers (billing, wellbeing) are mounted BEFORE
// authRoutes on purpose. authRoutes starts with router.use(sessionCookie.protect),
// a CSRF guard for the cookie-based session flow (login/refresh/logout). Express
// runs that router-level middleware for EVERY request under /api/auth, including
// ones the router has no route for, so mounting these routers after it made
// every POST (e.g. /billing/pass/checkout) fail with 403 "Invalid request origin".
// A Bearer token is never sent automatically by a browser the way a cookie is, so
// the CSRF guard does not apply to them; authenticate() (in each router) is the
// real guard.
// create-checkout-session, create-portal-session, pass/checkout, status, ...
app.use('/api/auth/billing', billingRoutes);
// Monthly budget reminder and self-chosen pause ("mode calme").
app.use('/api/auth/wellbeing', require('./routes/wellbeingRoutes'));
app.use('/api/auth', authRoutes);

// ── 404 handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// ── Global error handler ─────────────────────────────────────────────────────
// err.message can carry driver internals (connection strings, constraint names),
// so it is logged but never returned to the client.
app.use((err, req, res, _next) => {
  logger.error('Unhandled error', { error: err.message, path: req.originalUrl, stack: err.stack });
  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 ? 'Internal server error' : err.expose ? err.message : 'Request failed',
  });
});

module.exports = app;
