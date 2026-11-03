-- 014 — A VIP pass can also be bought by card (Stripe Checkout, one-off payment).
--
-- vip_passes already records passes bought by Mobile Money (transaction_id)
-- and earned by referral (referral_reward_id). A card pass is identified by its
-- Stripe Checkout Session id, unique so a redelivered webhook can never grant
-- the same pass twice. Each pass still has exactly one source.

ALTER TABLE vip_passes ADD COLUMN IF NOT EXISTS stripe_session_id VARCHAR(255) UNIQUE;

ALTER TABLE vip_passes DROP CONSTRAINT IF EXISTS vip_passes_one_source;
ALTER TABLE vip_passes ADD CONSTRAINT vip_passes_one_source CHECK (
  (transaction_id IS NOT NULL)::int
  + (referral_reward_id IS NOT NULL)::int
  + (stripe_session_id IS NOT NULL)::int = 1
);
