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

const { emailCodesEnabled } = require('../config/features');

// While the codes are switched off no request can be waiting for one, and "Resend" would try to send an
// e-mail the deployment may not be able to send.
function requireEmailCodes(req, res, next) {
  if (emailCodesEnabled()) return next();
  return res.status(404).json({ error: 'E-mailed codes are not enabled.', code: 'email_codes_disabled' });
}

const router = Router();
router.use(require('../utils/sessionCookie').protect);
const signupGuard = require('../middleware/signupGuard');
const emailVerification = require('../controllers/emailVerificationController');
router.get('/registration-security', signupGuard.configuration);
router.post('/verify-email', require('../validators/authValidator').validateVerifyEmail, emailVerification.verify);
router.post('/resend-verification', require('../validators/authValidator').validateResendVerification, emailVerification.resend);
router.get('/session', authController.session);
router.post('/logout', authController.logout);

// POST /api/auth/register
router.post('/register', validateRegister, signupGuard.guard, authController.register);

// POST /api/auth/login
router.post('/login', validateLogin, authController.login);

// POST /api/auth/verify-code  (finishes a registration or a sign-in from a new device)
router.post('/verify-code', requireEmailCodes, validateVerifyCode, authController.verifyCode);

// POST /api/auth/resend-code  ("Renvoyer le code")
router.post('/resend-code', requireEmailCodes, validateResendCode, authController.resendCode);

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
