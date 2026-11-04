-- Per-key attempt counters for brute-force and abuse limits.
--
-- The IP limiters (express-rate-limit, in memory) cannot stop an attacker who
-- rotates addresses against one account, and they restart empty on every
-- deploy. These counters live in Postgres because auth-service has no Redis
-- client or Redis credentials today; they are keyed by what is being protected:
--   login:<email>      failed sign-ins for an address (known or not, so a lock
--                      never reveals whether the account exists)
--   change:<user id>   wrong "current password" on password change
--   forgot:<email>     forgot-password requests for an address
CREATE TABLE IF NOT EXISTS auth_attempts (
  key               TEXT        PRIMARY KEY,
  count             INTEGER     NOT NULL DEFAULT 0,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until      TIMESTAMPTZ
);

-- Serves the periodic purge of stale rows.
CREATE INDEX IF NOT EXISTS auth_attempts_window_idx ON auth_attempts (window_started_at);
