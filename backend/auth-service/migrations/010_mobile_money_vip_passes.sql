-- =============================================================================
-- 010 — Mobile Money (CinetPay): one-off payments that buy a fixed VIP pass
--
-- Stripe subscriptions (004-008) renew automatically; Mobile Money cannot, so a
-- payment buys a pass of N days instead. A pass never touches users.plan (that
-- column belongs to the Stripe state machine): the effective plan is VIP when
-- either the subscription rules OR an active pass say so (sessionModel
-- .activeForClaims, userModel vip_pass_until).
-- =============================================================================

-- One row per checkout attempt. transaction_id is ours, sent to CinetPay and
-- echoed back on the notification. A row only ever leaves 'pending' after the
-- server itself asked CinetPay (/v2/payment/check), never on the notification's
-- word alone.
CREATE TABLE IF NOT EXISTS mobile_money_payments (
  transaction_id  VARCHAR(64)  PRIMARY KEY,
  user_id         INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider        VARCHAR(20)  NOT NULL DEFAULT 'cinetpay',
  amount          INTEGER      NOT NULL CHECK (amount > 0),
  currency        VARCHAR(3)   NOT NULL,
  pass_days       INTEGER      NOT NULL CHECK (pass_days > 0),
  status          VARCHAR(20)  NOT NULL DEFAULT 'pending',
  failure_reason  VARCHAR(100),
  payment_method  VARCHAR(50),
  operator_id     VARCHAR(100),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  settled_at      TIMESTAMPTZ,
  CONSTRAINT mobile_money_payments_status_check CHECK (status IN ('pending', 'accepted', 'refused'))
);

CREATE INDEX IF NOT EXISTS mobile_money_payments_user_idx
  ON mobile_money_payments (user_id, created_at DESC);

-- A pass starts when it is bought, or when the user's current pass ends, so
-- passes bought back to back stack without overlapping.
CREATE TABLE IF NOT EXISTS vip_passes (
  id              SERIAL       PRIMARY KEY,
  user_id         INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  transaction_id  VARCHAR(64)  NOT NULL UNIQUE REFERENCES mobile_money_payments(transaction_id) ON DELETE CASCADE,
  starts_at       TIMESTAMPTZ  NOT NULL,
  ends_at         TIMESTAMPTZ  NOT NULL,
  revoked_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT vip_passes_window_check CHECK (ends_at > starts_at AND isfinite(starts_at) AND isfinite(ends_at))
);

CREATE INDEX IF NOT EXISTS vip_passes_user_ends_idx ON vip_passes (user_id, ends_at DESC);
