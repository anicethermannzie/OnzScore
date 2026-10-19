-- 003 — Freeze what users saw before kick-off.
--
-- Until now, once a match started the prediction was recomputed every cache
-- expiry from live odds and team statistics that already included the match
-- being played, so the published call drifted toward the result. The ledger
-- now keeps the exact prediction served before kick-off; after kick-off that
-- frozen copy is served instead of a recomputation.
ALTER TABLE prediction_ledger
  ADD COLUMN IF NOT EXISTS snapshot JSONB,
  ADD COLUMN IF NOT EXISTS markets_snapshot JSONB;
