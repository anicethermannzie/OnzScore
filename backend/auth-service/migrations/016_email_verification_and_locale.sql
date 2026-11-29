-- =============================================================================
-- 016 — e-mail verification and the account language
--
-- email_verified_at: NULL until the owner proves they can read the mailbox with
-- the 6-digit code. Every account that exists when this runs starts NULL, so
-- existing users are asked to verify at their next sign-in (nothing blocks them
-- before that).
-- locale: the language of the e-mails sent to the account ('fr' or 'en').
--
-- Safe to run twice: every statement is guarded.
-- =============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'fr';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_locale_check' AND conrelid = 'users'::regclass
  ) THEN
    ALTER TABLE users ADD CONSTRAINT users_locale_check CHECK (locale IN ('fr', 'en'));
  END IF;
END $$;
