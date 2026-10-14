import { tk } from './translate';

/**
 * Messages written by the backend services (auth-service errors and
 * validators) and by the stores' fallbacks. Components render them through
 * t(), so listing them here is what gives them a French version.
 */
export const SERVER_MESSAGES = [
  tk('An account with this email already exists'),
  tk('An account with this email or username already exists'),
  tk('Billing is temporarily unavailable'),
  tk('Could not cancel your active subscription. Please try again, or manage your subscription first.'),
  tk('Could not load billing status'),
  tk('Could not open billing management. Please try again.'),
  tk('Could not reset your password. Please try again.'),
  tk('Could not start checkout. Please try again.'),
  tk('Could not delete account. Please try again.'),
  tk('Could not send the reset email. Please try again.'),
  tk('Failed to create account'),
  tk('Failed to delete account'),
  tk('Incorrect password'),
  tk('Invalid email or password'),
  tk('Login failed'),
  tk('Login failed. Please try again.'),
  tk('Registration failed. Please try again.'),
  tk('Session revoked or expired'),
  tk('This reset link is invalid or has expired.'),
  tk('Too many attempts. Please wait 15 minutes and try again.'),
  tk('Too many requests, please try again later.'),
  tk('If that email is registered, a password reset link has been sent.'),
  tk('Your password has been reset. Please sign in.'),
  tk('Email is required'),
  tk('Enter your password to confirm account deletion'),
  tk('Password is required'),
  tk('Password must be at least 8 characters'),
  tk('Password must contain at least one uppercase letter, one lowercase letter, and one number'),
  tk('Password must not exceed 128 characters'),
  tk('Please provide a valid email address'),
  tk('Username is required'),
  tk('Username must be at least 3 characters'),
  tk('Username must not exceed 30 characters'),
  tk('Username must only contain alphanumeric characters'),
  tk('Validation failed'),
] as const;
