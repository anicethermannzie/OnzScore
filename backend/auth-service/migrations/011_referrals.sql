-- =============================================================================
-- 011 — Referrals (parrainage)
--
-- Every user gets a short code to share. A new account created with a code
-- records who referred it (users.referred_by). When that new user makes their
-- FIRST real payment (Mobile Money pass or Stripe subscription becoming
-- active), the referrer earns VIP days as a pass. Rewarding a payment, not a
-- signup or an install, keeps fake accounts worthless and stays within the app
-- stores' rules on incentives.
-- =============================================================================

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS referral_code VARCHAR(12),
  ADD COLUMN IF NOT EXISTS referred_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS users_referral_code_key
  ON users (referral_code) WHERE referral_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_referred_by_idx
  ON users (referred_by) WHERE referred_by IS NOT NULL;

-- One reward per referred user, ever (UNIQUE referee_id). granted = FALSE when
-- the referrer was over the monthly cap: recorded, but no days given.
-- referee_id is SET NULL on deletion so a referrer keeps days already earned.
CREATE TABLE IF NOT EXISTS referral_rewards (
  id           SERIAL       PRIMARY KEY,
  referrer_id  INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referee_id   INTEGER      UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  source       VARCHAR(20)  NOT NULL CHECK (source IN ('mobile_money', 'stripe')),
  source_ref   VARCHAR(255) NOT NULL,
  days         INTEGER      NOT NULL CHECK (days > 0),
  granted      BOOLEAN      NOT NULL,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS referral_rewards_referrer_idx
  ON referral_rewards (referrer_id, created_at DESC);

-- A VIP pass now comes either from a Mobile Money payment or from a referral.
ALTER TABLE vip_passes ALTER COLUMN transaction_id DROP NOT NULL;
ALTER TABLE vip_passes
  ADD COLUMN IF NOT EXISTS referral_reward_id INTEGER UNIQUE REFERENCES referral_rewards(id) ON DELETE CASCADE;

DO $$ BEGIN
  ALTER TABLE vip_passes ADD CONSTRAINT vip_passes_one_source CHECK (
    (transaction_id IS NOT NULL) <> (referral_reward_id IS NOT NULL)
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
