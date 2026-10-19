'use strict';

const { Router } = require('express');
const { sendMatchEvent, getStats } = require('../controllers/notificationController');
const { requireInternalKey } = require('../middleware/internalAuth');

const router = Router();

// ── Internal notification endpoint ────────────────────────────────────────────
// Called by other microservices to push events to Socket.io clients.
// Requires the X-Internal-Api-Key header — see middleware/internalAuth.js.
router.post('/notify/match-event', requireInternalKey, sendMatchEvent);

// ── Stats ─────────────────────────────────────────────────────────────────────
// Internal-only: exposes room membership and connected-client counts.
router.get('/stats', requireInternalKey, getStats);

module.exports = router;
