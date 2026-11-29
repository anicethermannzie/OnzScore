-- 001: the dedicated model database.
--
-- This database holds raw football data for training and backtesting the prediction model. It is NOT
-- the production database: it has its own server, its own volume and no user data at all.
--
-- Principles
--   * raw first: every row keeps the API-Football payload (`raw`), so features can be rebuilt later
--     without spending API calls again; the typed columns are only what we already know we query.
--   * no future leakage: pre-match odds carry the moment they were captured and the database refuses a
--     snapshot taken at or after kick-off. Standings are deliberately NOT stored: the API only returns
--     the current table, which for a past match would contain the future. Rebuild them from md_fixtures.
--   * resumable: md_tasks is the checklist of API calls; a task is marked done in the same transaction
--     that stores its data, so a crash never loses or duplicates work.

CREATE TABLE IF NOT EXISTS md_fixtures (
    fixture_id      BIGINT       PRIMARY KEY,
    league_id       INTEGER      NOT NULL,
    season          INTEGER      NOT NULL,
    round           TEXT,
    kickoff         TIMESTAMPTZ  NOT NULL,
    status          TEXT         NOT NULL,
    home_team_id    INTEGER      NOT NULL,
    away_team_id    INTEGER      NOT NULL,
    home_name       TEXT         NOT NULL,
    away_name       TEXT         NOT NULL,
    home_goals      SMALLINT,
    away_goals      SMALLINT,
    ht_home_goals   SMALLINT,
    ht_away_goals   SMALLINT,
    raw             JSONB        NOT NULL,
    fetched_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS md_fixtures_league_season_kickoff_idx ON md_fixtures (league_id, season, kickoff);

CREATE TABLE IF NOT EXISTS md_fixture_stats (
    fixture_id      BIGINT       NOT NULL,
    team_id         INTEGER      NOT NULL,
    xg              DOUBLE PRECISION,           -- expected_goals as published by the provider; NULL when absent (not REAL: 0.33 must stay 0.33)
    shots           SMALLINT,
    shots_on_target SMALLINT,
    stats           JSONB        NOT NULL,      -- every statistic: {"Total Shots": 7, "Ball Possession": "69%", ...}
    fetched_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (fixture_id, team_id)
);

CREATE TABLE IF NOT EXISTS md_lineups (
    fixture_id      BIGINT       NOT NULL,
    team_id         INTEGER      NOT NULL,
    formation       TEXT,
    raw             JSONB        NOT NULL,
    fetched_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (fixture_id, team_id)
);

CREATE TABLE IF NOT EXISTS md_injuries (
    fixture_id      BIGINT       NOT NULL,
    team_id         INTEGER      NOT NULL,
    player_id       INTEGER      NOT NULL,
    league_id       INTEGER      NOT NULL,
    season          INTEGER      NOT NULL,
    kind            TEXT,                       -- "Missing Fixture", "Questionable"
    reason          TEXT,
    raw             JSONB        NOT NULL,
    fetched_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (fixture_id, team_id, player_id)
);

-- Bookmaker odds, used inside the model and backtests only (never displayed). One row per fixture,
-- bookmaker and capture time; collecting daily builds the movement history the API itself drops after 7 days.
CREATE TABLE IF NOT EXISTS md_odds_snapshots (
    fixture_id      BIGINT       NOT NULL,
    bookmaker_id    INTEGER      NOT NULL,
    captured_at     TIMESTAMPTZ  NOT NULL,
    league_id       INTEGER      NOT NULL,
    kickoff         TIMESTAMPTZ  NOT NULL,
    bookmaker       TEXT         NOT NULL,
    home_odd        NUMERIC(8,2),
    draw_odd        NUMERIC(8,2),
    away_odd        NUMERIC(8,2),
    over25_odd      NUMERIC(8,2),
    under25_odd     NUMERIC(8,2),
    btts_yes_odd    NUMERIC(8,2),
    btts_no_odd     NUMERIC(8,2),
    provider_update TIMESTAMPTZ,                -- the provider's own "last updated" for these prices
    PRIMARY KEY (fixture_id, bookmaker_id, captured_at),
    CONSTRAINT odds_captured_before_kickoff CHECK (captured_at < kickoff)
);
CREATE INDEX IF NOT EXISTS md_odds_snapshots_kickoff_idx ON md_odds_snapshots (kickoff);

-- Read-only copy of the production prediction ledger, for comparing a new model with what was published.
CREATE TABLE IF NOT EXISTS md_ledger_predictions (
    fixture_id      BIGINT       PRIMARY KEY,
    league_id       INTEGER      NOT NULL,
    kickoff         TIMESTAMPTZ  NOT NULL,
    predicted       TEXT         NOT NULL,
    home_win_prob   REAL         NOT NULL,
    draw_prob       REAL         NOT NULL,
    away_win_prob   REAL         NOT NULL,
    model_version   TEXT         NOT NULL,
    predicted_at    TIMESTAMPTZ  NOT NULL,
    actual          TEXT,
    home_goals      SMALLINT,
    away_goals      SMALLINT,
    brier           REAL,
    graded_at       TIMESTAMPTZ,
    voided_at       TIMESTAMPTZ,
    synced_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- The checklist of API calls. status: pending | done | failed.
CREATE TABLE IF NOT EXISTS md_tasks (
    task_key        TEXT         PRIMARY KEY,   -- e.g. "fixtures:140:2024", "stats:1208021", "odds:39:2026-11-21:2026-11-16"
    kind            TEXT         NOT NULL,      -- fixtures | injuries | stats | lineups | odds
    league_id       INTEGER,
    season          INTEGER,
    fixture_id      BIGINT,
    status          TEXT         NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed')),
    attempts        SMALLINT     NOT NULL DEFAULT 0,
    detail          TEXT,                       -- "empty" (API had nothing), or the last error
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS md_tasks_pending_idx ON md_tasks (kind, season DESC) WHERE status = 'pending';

-- API-Football calls made by this job, per UTC day and kind: the base of the daily cap.
CREATE TABLE IF NOT EXISTS md_api_usage (
    day             DATE         NOT NULL,
    kind            TEXT         NOT NULL,
    calls           INTEGER      NOT NULL DEFAULT 0,
    PRIMARY KEY (day, kind)
);

-- One row per run, to explain afterwards why it stopped.
CREATE TABLE IF NOT EXISTS md_runs (
    id              BIGSERIAL    PRIMARY KEY,
    kind            TEXT         NOT NULL,
    started_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    finished_at     TIMESTAMPTZ,
    stop_reason     TEXT,
    calls_used      INTEGER      NOT NULL DEFAULT 0,
    tasks_done      INTEGER      NOT NULL DEFAULT 0
);
