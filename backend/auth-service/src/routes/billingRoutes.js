'use strict';

const { Router } = require('express');
const billingController = require('../controllers/billingController');
const mobileMoneyController = require('../controllers/mobileMoneyController');
const referralController = require('../controllers/referralController');
const { authenticate } = require('../middleware/authMiddleware');

const router = Router();

// NOTE: POST /webhook is NOT mounted here — it needs the raw request body for
// Stripe signature verification, which must be parsed before the global
// express.json() body parser runs. It is registered directly in app.js,
// ahead of that parser. See the comment there.

// All routes below require a valid access token — the same Bearer-token
// authentication every other client-facing endpoint in this service uses.
// Nothing billing-specific here: a future mobile client authenticates and
// calls GET /status exactly the same way the web frontend does.
router.use(authenticate);

router.post('/create-checkout-session', billingController.createCheckoutSession);
router.post('/create-portal-session', billingController.createPortalSession);
router.get('/status', billingController.getStatus);
// Card VIP pass (one-off payment). Its public offer is mounted in app.js.
router.post('/pass/checkout', billingController.createPassCheckoutSession);
// Mobile Money (CinetPay): a one-off payment buys a VIP pass. The public
// offer and CinetPay's notification URL are mounted in app.js, before this
// authenticated router.
router.post('/mobile-money/checkout', mobileMoneyController.createCheckout);
router.get('/mobile-money/:transactionId', mobileMoneyController.getPayment);
// Referral (parrainage): code, invite link and results.
router.get('/referral', referralController.getReferral);

module.exports = router;
