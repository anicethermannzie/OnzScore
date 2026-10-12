-- Records which kind of billing event last advanced the ordering fence
-- (billing_event_created): 'updated', 'paid', 'failed' or 'deleted'. A first
-- invoice.payment_failed that shares its second with a nonterminal past_due
-- update is admitted only when the last event was exactly such an update.
-- NULL (rows written before this column, or by older writers) is ambiguous and
-- therefore never admits a same-second failure. Nullable, no default: no rewrite.
ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS billing_event_kind TEXT;

DO $$ BEGIN
  ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_billing_event_kind_check
    CHECK (billing_event_kind IS NULL OR billing_event_kind IN ('updated', 'paid', 'failed', 'deleted'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
