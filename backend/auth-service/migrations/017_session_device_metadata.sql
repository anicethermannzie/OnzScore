-- =============================================================================
-- 017 — what the profile needs to know about a session
--
-- created_at      lets "at most 2 active sessions" find the oldest one.
-- last_seen_at    the "last activity" shown in the profile (updated whenever the
--                 refresh credential rotates).
-- device_label    "iPhone · Safari": a label derived from the User-Agent, never
--                 the raw header.
-- revoked_reason  why a session ended: 'replaced' (a third sign-in pushed it out),
--                 'logout', 'user' (revoked from the profile), 'password'
--                 (password change or reset), 'reuse' (stolen-token reuse).
--                 The client shows a clear message only for 'replaced'.
--
-- Safe to run twice. The backfill is exact because a session expires exactly 7
-- days after it was created (sessionModel.create), so re-running it changes nothing.
-- =============================================================================

ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS device_label TEXT;
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS revoked_reason TEXT;

UPDATE auth_sessions SET created_at = expires_at - INTERVAL '7 days', last_seen_at = expires_at - INTERVAL '7 days'
 WHERE created_at <> expires_at - INTERVAL '7 days' AND last_seen_at = created_at;

-- "Which sessions of this user are still active, oldest first".
CREATE INDEX IF NOT EXISTS auth_sessions_user_active_idx ON auth_sessions (user_id, created_at)
  WHERE revoked = FALSE;
