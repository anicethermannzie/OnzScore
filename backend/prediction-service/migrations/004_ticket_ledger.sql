-- 004 — Coupons (tickets) become verifiable like the 1X2 predictions.
--
-- Until now the day's coupons were regenerated every 30 minutes, could
-- include matches already under way, and were never graded. Each tier's
-- coupon is now stored per day; once its first match kicks off it can no
-- longer change, and after the matches it is graded from the final and
-- half-time scores the prediction ledger already collects.

ALTER TABLE prediction_ledger
  ADD COLUMN IF NOT EXISTS ht_home_goals SMALLINT,
  ADD COLUMN IF NOT EXISTS ht_away_goals SMALLINT;

CREATE TABLE IF NOT EXISTS ticket_ledger (
  ticket_date    DATE         NOT NULL,
  tier           VARCHAR(20)  NOT NULL,
  ticket         JSONB        NOT NULL,
  first_kickoff  TIMESTAMPTZ  NOT NULL,
  status         VARCHAR(10)  NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'won', 'lost', 'void')),
  leg_results    JSONB,
  graded_at      TIMESTAMPTZ,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  PRIMARY KEY (ticket_date, tier)
);

CREATE INDEX IF NOT EXISTS ticket_ledger_open_idx ON ticket_ledger (ticket_date) WHERE status = 'pending';
