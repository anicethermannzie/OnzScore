const { Router } = require('express');
const authController = require('../controllers/authController');
const passwordResetController = require('../controllers/passwordResetController');
const { authenticate } = require('../middleware/authMiddleware');
const {
  validateRegister,
  validateLogin,
  validateDeleteAccount,
  validateChangePassword,
  validateForgotPassword,
  validateResetPassword,
  validateVerifyCode,
  validateResendCode,
} = require('../validators/authValidator');

const router = Router();
router.use(require('../utils/sessionCookie').protect);
router.get('/session', authController.session);
router.post('/logout', authController.logout);

// POST /api/auth/register
router.post('/register', validateRegister, authController.register);

// POST /api/auth/login
router.post('/login', validateLogin, authController.login);

// POST /api/auth/verify-code  (finishes a registration or a sign-in from a new device)
router.post('/verify-code', validateVerifyCode, authController.verifyCode);

// POST /api/auth/resend-code  ("Renvoyer le code")
router.post('/resend-code', validateResendCode, authController.resendCode);

// POST /api/auth/refresh-token
router.post('/refresh-token', authController.refreshToken);

// GET /api/auth/profile  (protected)
router.get('/profile', authenticate, authController.getProfile);

// DELETE /api/auth/account  (protected)
router.delete('/account', authenticate, validateDeleteAccount, authController.deleteAccount);

// POST /api/auth/change-password  (protected)
router.post('/change-password', authenticate, validateChangePassword, authController.changePassword);

// Devices signed in to the account (profile): list, sign one out, sign all the others out  (protected)
router.get('/sessions', authenticate, authController.listSessions);
router.post('/sessions/revoke-others', authenticate, authController.revokeOtherSessions);
router.delete('/sessions/:id', authenticate, authController.revokeSession);

// POST /api/auth/forgot-password
router.post('/forgot-password', validateForgotPassword, passwordResetController.forgotPassword);

// POST /api/auth/reset-password
router.post('/reset-password', validateResetPassword, passwordResetController.resetPassword);

module.exports = router;
