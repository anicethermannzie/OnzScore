-- One row per fixture: the 1X2 prediction Matchwise showed before kick-off,
-- and, once the match is over, what actually happened.
--
-- Integrity rules enforced by the service (see src/services/track_record.py):
--   * a row is written or refreshed only while kickoff is still in the future,
--     so no prediction can be recorded or changed after the match has started;
--   * a graded or voided row is never modified again.
CREATE TABLE IF NOT EXISTS prediction_ledger (
    fixture_id        BIGINT PRIMARY KEY,
    league_id         INTEGER      NOT NULL,
    league_name       TEXT         NOT NULL DEFAULT '',
    home_team         TEXT         NOT NULL,
    away_team         TEXT         NOT NULL,
    kickoff           TIMESTAMPTZ  NOT NULL,

    predicted         TEXT         NOT NULL CHECK (predicted IN ('HOME_WIN', 'DRAW', 'AWAY_WIN')),
    confidence        TEXT         NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
    home_win_prob     REAL         NOT NULL CHECK (home_win_prob BETWEEN 0 AND 1),
    draw_prob         REAL         NOT NULL CHECK (draw_prob BETWEEN 0 AND 1),
    away_win_prob     REAL         NOT NULL CHECK (away_win_prob BETWEEN 0 AND 1),
    model_version     TEXT         NOT NULL,
    predicted_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),

    actual            TEXT         CHECK (actual IN ('HOME_WIN', 'DRAW', 'AWAY_WIN')),
    home_goals        SMALLINT,
    away_goals        SMALLINT,
    is_correct        BOOLEAN,
    brier             REAL,
    graded_at         TIMESTAMPTZ,

    voided_at         TIMESTAMPTZ,
    void_reason       TEXT,

    CONSTRAINT graded_is_complete CHECK (
        graded_at IS NULL
        OR (actual IS NOT NULL AND is_correct IS NOT NULL AND brier IS NOT NULL
            AND home_goals IS NOT NULL AND away_goals IS NOT NULL)
    ),
    CONSTRAINT graded_xor_voided CHECK (graded_at IS NULL OR voided_at IS NULL)
);

-- Grading job: oldest still-open predictions first.
CREATE INDEX IF NOT EXISTS prediction_ledger_open_idx
    ON prediction_ledger (kickoff)
    WHERE graded_at IS NULL AND voided_at IS NULL;

-- Track-record queries: graded rows by kick-off date.
CREATE INDEX IF NOT EXISTS prediction_ledger_graded_idx
    ON prediction_ledger (kickoff DESC)
    WHERE graded_at IS NOT NULL;
