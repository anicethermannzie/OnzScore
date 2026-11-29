-- Existing accounts keep their access; verification is required only on new signups.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_required BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_email_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_device_hash TEXT;
CREATE INDEX IF NOT EXISTS users_trial_backfill_idx ON users(id)
  WHERE trial_ends_at IS NOT NULL AND trial_email_hash IS NULL;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS email_verification_user_idx ON email_verification_tokens(user_id);
-- No user foreign key: deleting/recreating an account must not reset eligibility.
CREATE TABLE IF NOT EXISTS trial_claims (
  kind TEXT NOT NULL CHECK (kind IN ('email', 'device')),
  identity_hash TEXT NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(kind, identity_hash)
);
