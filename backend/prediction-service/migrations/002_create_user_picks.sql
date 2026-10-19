-- "My picks": a signed-in user's own 1X2 call on a match, locked at kick-off
-- and graded from the prediction ledger (no extra result lookups).
--
-- user_id is the auth-service users.id. No cross-service foreign key: the two
-- services migrate independently. auth-service deletes a user's picks when
-- the account is deleted (models/userModel.js remove()).
CREATE TABLE IF NOT EXISTS user_picks (
    user_id     INTEGER      NOT NULL,
    fixture_id  BIGINT       NOT NULL REFERENCES prediction_ledger (fixture_id),
    pick        TEXT         NOT NULL CHECK (pick IN ('HOME_WIN', 'DRAW', 'AWAY_WIN')),
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, fixture_id)
);

CREATE INDEX IF NOT EXISTS user_picks_user_idx ON user_picks (user_id, created_at DESC);
