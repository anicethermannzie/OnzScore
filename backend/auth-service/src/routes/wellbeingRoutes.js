'use strict';

const { Router } = require('express');
const wellbeingController = require('../controllers/wellbeingController');
const { authenticate } = require('../middleware/authMiddleware');

// Monthly budget reminder and "mode calme": tools a signed-in user sets for
// themselves. Mounted at /api/auth/wellbeing (app.js).
const router = Router();
router.use(authenticate);

router.get('/', wellbeingController.getWellbeing);
router.put('/budget', wellbeingController.setBudget);
router.post('/spend', wellbeingController.addSpend);
router.delete('/spend/:id', wellbeingController.deleteSpend);
router.post('/calm', wellbeingController.startCalm);

module.exports = router;
