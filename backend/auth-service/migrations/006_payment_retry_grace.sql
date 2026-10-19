-- Apply before deploying grace-aware auth code. Existing past_due rows receive
-- no retroactive grace. Event time is an ordering fence, not an access clock.
ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS first_payment_failed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_grace_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS grace_invoice_id TEXT,
  ADD COLUMN IF NOT EXISTS last_paid_invoice_id TEXT,
  ADD COLUMN IF NOT EXISTS billing_event_created BIGINT,
  ADD COLUMN IF NOT EXISTS retry_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS entitlement_revoked BOOLEAN NOT NULL DEFAULT FALSE;

DO $$ BEGIN
  ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_grace_consistent CHECK (
    (first_payment_failed_at IS NULL AND payment_grace_until IS NULL AND grace_invoice_id IS NULL)
    OR (first_payment_failed_at IS NOT NULL AND payment_grace_until IS NOT NULL
      AND grace_invoice_id IS NOT NULL AND length(grace_invoice_id)>0
      AND isfinite(first_payment_failed_at) AND isfinite(payment_grace_until)
      AND payment_grace_until = first_payment_failed_at + INTERVAL '72 hours')
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
