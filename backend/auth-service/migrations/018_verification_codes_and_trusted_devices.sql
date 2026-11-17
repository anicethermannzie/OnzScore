-- =============================================================================
-- 018 — e-mail codes and remembered devices
--
-- auth_challenges: one row per pending code (verify the e-mail address, or
--   approve a sign-in from a new device). Only a keyed hash of the code is kept
--   (utils/otp.js), never the code itself. A code is valid for 15 minutes, allows
--   5 wrong attempts and works once (consumed_at).
-- auth_trusted_devices: devices the user chose to remember for 30 days. The
--   browser holds a random token in an HttpOnly cookie; only its SHA-256 is stored.
--
-- Safe to run twice.
-- =============================================================================

CREATE TABLE IF NOT EXISTS auth_challenges (
  id           UUID        PRIMARY KEY,
  user_id      INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose      TEXT        NOT NULL CHECK (purpose IN ('verify_email', 'new_device')),
  code_hash    TEXT        NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  attempts     INTEGER     NOT NULL DEFAULT 0,
  sends        INTEGER     NOT NULL DEFAULT 1,
  last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  consumed_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS auth_challenges_user_idx ON auth_challenges (user_id, created_at DESC);
-- Serves the periodic purge of old rows.
CREATE INDEX IF NOT EXISTS auth_challenges_created_idx ON auth_challenges (created_at);

CREATE TABLE IF NOT EXISTS auth_trusted_devices (
  id           UUID        PRIMARY KEY,
  user_id      INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT        NOT NULL UNIQUE,
  device_label TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS auth_trusted_devices_user_idx ON auth_trusted_devices (user_id);
