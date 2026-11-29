const Joi = require('joi');

// Shared by register and reset-password — one policy, so the two can't drift
// (e.g. registration requiring 8+ characters while a reset would accept 6).
const passwordRule = Joi.string()
  .min(8)
  .max(128)
  .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
  .required()
  .messages({
    'string.min': 'Password must be at least 8 characters',
    'string.max': 'Password must not exceed 128 characters',
    'string.pattern.base':
      'Password must contain at least one uppercase letter, one lowercase letter, and one number',
    'any.required': 'Password is required',
  });

const registerSchema = Joi.object({
  username: Joi.string().alphanum().min(3).max(30).required().messages({
    'string.alphanum': 'Username must only contain alphanumeric characters',
    'string.min': 'Username must be at least 3 characters',
    'string.max': 'Username must not exceed 30 characters',
    'any.required': 'Username is required',
  }),
  email: Joi.string().email().lowercase().required().messages({
    'string.email': 'Please provide a valid email address',
    'any.required': 'Email is required',
  }),
  password: passwordRule,
  // OnzScore analyses betting markets, so it is 18+ only. The client sends
  // true only after the user ticks the age box; anything else is refused.
  ageConfirmed: Joi.boolean().valid(true).required().messages({
    'any.only': 'You must be 18 or older to use OnzScore.',
    'any.required': 'You must be 18 or older to use OnzScore.',
    'boolean.base': 'You must be 18 or older to use OnzScore.',
  }),
  // Optional referral code from an invite link. Unknown codes are ignored by
  // the controller rather than blocking the signup.
  referralCode: Joi.string().trim().max(32).allow('', null).optional(),
  // Language of the e-mails sent to the account (codes, verification link, password reset). Defaults to French.
  locale: Joi.string().valid('fr', 'en').optional(),
  // Cloudflare Turnstile answer, checked by middleware/signupGuard before the controller runs.
  turnstileToken: Joi.string().max(2048).allow('', null).optional(),
});

const loginSchema = Joi.object({
  email: Joi.string().email().lowercase().required().messages({
    'string.email': 'Please provide a valid email address',
    'any.required': 'Email is required',
  }),
  password: Joi.string().required().messages({
    'any.required': 'Password is required',
  }),
});

// The code is exactly 6 digits; the request id is the UUID the server handed out.
const verifyCodeSchema = Joi.object({
  challengeId: Joi.string().guid({ version: 'uuidv4' }).required().messages({
    'any.required': 'Request id is required',
    'string.guid': 'Request id is invalid',
  }),
  code: Joi.string().pattern(/^\d{6}$/).required().messages({
    'string.pattern.base': 'The code has 6 digits',
    'any.required': 'Enter the 6-digit code',
  }),
  rememberDevice: Joi.boolean().optional(),
});

const resendCodeSchema = Joi.object({
  challengeId: Joi.string().guid({ version: 'uuidv4' }).required().messages({
    'any.required': 'Request id is required',
    'string.guid': 'Request id is invalid',
  }),
});

const refreshTokenSchema = Joi.object({
  refreshToken: Joi.string().required().messages({
    'any.required': 'Refresh token is required',
  }),
});

const deleteAccountSchema = Joi.object({
  password: Joi.string().required().messages({
    'any.required': 'Enter your password to confirm account deletion',
  }),
});

const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().required().messages({
    'any.required': 'Enter your current password',
  }),
  // Same policy as register and reset, and it must actually be a change.
  newPassword: passwordRule.invalid(Joi.ref('currentPassword')).messages({
    'any.invalid': 'The new password must be different from the current one',
    'any.required': 'Enter a new password',
  }),
});

const forgotPasswordSchema = Joi.object({
  email: Joi.string().email().lowercase().required().messages({
    'string.email': 'Please provide a valid email address',
    'any.required': 'Email is required',
  }),
});

const resetPasswordSchema = Joi.object({
  token: Joi.string().required().messages({
    'any.required': 'Reset token is required',
  }),
  password: passwordRule,
});

/**
 * Returns an Express middleware that validates req.body against a Joi schema.
 */
function validate(schema) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const messages = error.details.map((d) => d.message);
      return res.status(400).json({ error: 'Validation failed', details: messages });
    }
    req.body = value; // use sanitized/coerced values
    next();
  };
}

module.exports = {
  validateVerifyEmail: validate(Joi.object({ token: Joi.string().hex().length(64).required() })),
  validateResendVerification: validate(Joi.object({ email: Joi.string().email().lowercase().required(), locale: Joi.string().valid('en', 'fr').default('en') })),
  validateRegister: validate(registerSchema),
  validateLogin: validate(loginSchema),
  validateRefreshToken: validate(refreshTokenSchema),
  validateDeleteAccount: validate(deleteAccountSchema),
  validateChangePassword: validate(changePasswordSchema),
  validateForgotPassword: validate(forgotPasswordSchema),
  validateResetPassword: validate(resetPasswordSchema),
  validateVerifyCode: validate(verifyCodeSchema),
  validateResendCode: validate(resendCodeSchema),
};
