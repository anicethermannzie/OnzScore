-- =============================================================================
-- 012 — Wellbeing: monthly budget reminder and "mode calme" (self-pause)
--
-- MatchWise is a statistical analysis tool, but some users bet elsewhere.
-- These are tools the USER controls for themselves:
--   * monthly_budget_fcfa — the amount they allow themselves per month; they
--     note what they spend (budget_spend) and get reminded at 80 % and 100 %;
--   * calm_until — a pause they choose (1, 3, 7 or 30 days). While it runs the
--     app hides coupons, prices and the free pick. It can be extended, never
--     shortened: that is what makes a pause useful.
-- =============================================================================

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS monthly_budget_fcfa INTEGER
      CHECK (monthly_budget_fcfa IS NULL OR monthly_budget_fcfa BETWEEN 100 AND 10000000),
  ADD COLUMN IF NOT EXISTS calm_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS budget_spend (
  id          SERIAL       PRIMARY KEY,
  user_id     INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_fcfa INTEGER      NOT NULL CHECK (amount_fcfa BETWEEN 1 AND 10000000),
  note        VARCHAR(60),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS budget_spend_user_month_idx ON budget_spend (user_id, created_at DESC);
