-- When the user confirmed being 18 or older at sign-up. MatchWise analyses
-- betting markets, so registration requires this confirmation (see
-- validators/authValidator.js). Nullable: accounts created before this column
-- never gave it, and inventing a date for them would be a false record.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS age_confirmed_at TIMESTAMPTZ;
