-- =============================================================================
-- 013 — The monthly budget in the user's currency (FCFA or US dollars)
--
-- 012 stored the budget in FCFA only. English-speaking users think in
-- dollars, so the budget now carries its currency, chosen when it is set
-- (FCFA by default in French, USD in English). Each noted amount keeps the
-- currency it was noted in; the month's total only adds amounts in the
-- budget's current currency, so changing currency never mixes FCFA and $.
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_name = 'users' AND column_name = 'monthly_budget_fcfa') THEN
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_monthly_budget_fcfa_check;
    ALTER TABLE users RENAME COLUMN monthly_budget_fcfa TO monthly_budget;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_name = 'budget_spend' AND column_name = 'amount_fcfa') THEN
    ALTER TABLE budget_spend RENAME COLUMN amount_fcfa TO amount;
  END IF;
END $$;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS budget_currency VARCHAR(3) NOT NULL DEFAULT 'XOF';

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_monthly_budget_check;
ALTER TABLE users ADD CONSTRAINT users_monthly_budget_check
  CHECK (monthly_budget IS NULL OR monthly_budget BETWEEN 1 AND 10000000);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_budget_currency_check;
ALTER TABLE users ADD CONSTRAINT users_budget_currency_check
  CHECK (budget_currency IN ('XOF', 'USD'));

ALTER TABLE budget_spend
  ADD COLUMN IF NOT EXISTS currency VARCHAR(3) NOT NULL DEFAULT 'XOF';
ALTER TABLE budget_spend DROP CONSTRAINT IF EXISTS budget_spend_currency_check;
ALTER TABLE budget_spend ADD CONSTRAINT budget_spend_currency_check
  CHECK (currency IN ('XOF', 'USD'));
