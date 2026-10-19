-- 005 — "Mes coupons": a signed-in user's own coupon, saved on the account.
--
-- Until now a coupon built by the user stayed in one browser (localStorage),
-- was lost with the phone and was never checked. It is now stored here,
-- locked once its first match kicks off (database clock), and graded from the
-- scores prediction_ledger already collects, like the day's coupons.
--
-- user_id is the auth-service users.id. No cross-service foreign key: the
-- services migrate independently. auth-service deletes these rows when the
-- account is deleted (models/userModel.js remove()).
CREATE TABLE IF NOT EXISTS user_coupons (
  id                    BIGSERIAL    PRIMARY KEY,
  user_id               INTEGER      NOT NULL,
  -- [{fixture_id, match, market, selection, market_key, odds, kickoff}]
  legs                  JSONB        NOT NULL,
  first_kickoff         TIMESTAMPTZ  NOT NULL,
  combined_odds         REAL         NOT NULL,
  combined_probability  REAL         NOT NULL,
  status                VARCHAR(10)  NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'won', 'lost', 'void')),
  leg_results           JSONB,
  graded_at             TIMESTAMPTZ,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_coupons_user_idx ON user_coupons (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS user_coupons_open_idx ON user_coupons (first_kickoff) WHERE status = 'pending';
