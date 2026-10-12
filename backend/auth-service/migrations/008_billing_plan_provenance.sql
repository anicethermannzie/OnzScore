-- Provenance of users.plan. billing_plan is the plan the billing state machine
-- last wrote to users.plan on behalf of this subscription. users.plan = 'free'
-- with billing_plan = 'free' is an automatic outcome (expired period, missing
-- payment) and creates no revocation; users.plan differing from billing_plan was
-- changed by someone else (operator SQL, setPlan) and is an explicit downgrade.
-- NULL (rows written before this column, or by older writers) is ambiguous and
-- keeps the fail-closed reading: a Free plan on a live subscription is a downgrade.
-- Nullable, no default, no backfill: provenance of existing rows is unknowable.
ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS billing_plan TEXT;

DO $$ BEGIN
  ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_billing_plan_check
    CHECK (billing_plan IS NULL OR billing_plan IN ('free', 'vip'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
