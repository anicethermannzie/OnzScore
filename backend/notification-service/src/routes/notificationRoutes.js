'use strict';

const { Router } = require('express');
const { sendMatchEvent, getStats } = require('../controllers/notificationController');
const { requireInternalKey } = require('../middleware/internalAuth');
const { getPublicKey, subscribe, unsubscribe } = require('../controllers/pushController');

const router = Router();

// ── Internal notification endpoint ────────────────────────────────────────────
// Called by other microservices to push events to Socket.io clients.
// Requires the X-Internal-Api-Key header — see middleware/internalAuth.js.
router.post('/notify/match-event', requireInternalKey, sendMatchEvent);

// ── Stats ─────────────────────────────────────────────────────────────────────
// Internal-only: exposes room membership and connected-client counts.
router.get('/stats', requireInternalKey, getStats);

// ── Web Push (public: anyone can opt in to the daily free pick) ─────────────
// A subscription is an anonymous browser endpoint; no account is needed.
router.get('/push/public-key', getPublicKey);
router.post('/push/subscribe', subscribe);
router.post('/push/unsubscribe', unsubscribe);

module.exports = router;
