"""Backfill and daily refresh of the raw data, as a resumable checklist (md_tasks).

Cost per league-season: 1 call for the fixtures, 1 for the injuries, then 2 calls per finished match
(statistics, lineups). 5 leagues x 3 seasons is about 10,500 calls: roughly 4-5 nights at one third of the quota.

Idempotent: a task is marked done in the SAME transaction that stores its data. Killing the process at any
point loses at most the call in flight; running again continues where it stopped and never repeats a
finished task. Seasons before the current one are fetched once; the current season is refreshed daily
(tasks keyed with the day) so the dataset keeps growing after the backfill is complete.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import date, datetime

import asyncpg

from . import parsers
from .apifootball import ApiError, ApiFootball, QuotaExceeded
from .budget import Budget, StopRun
from .config import Settings

logger = logging.getLogger("model_data.backfill")

BACKFILL_KINDS = ("fixtures", "injuries", "stats", "lineups")


@dataclass
class Summary:
    stop_reason: str
    calls: int
    tasks_done: int


async def plan(conn: asyncpg.Connection, settings: Settings, today: date) -> int:
    """Create the checklist. Safe to run any number of times. Returns the number of NEW tasks."""
    current = parsers.season_for(today)
    created = 0
    for league in settings.leagues:
        for season in settings.seasons:
            for kind in ("fixtures", "injuries"):
                # A season that is over is fetched once; the running one is refreshed every day.
                key = f"{kind}:{league}:{season}" + (f":{today.isoformat()}" if season >= current else "")
                created += await _insert_task(conn, key, kind, league, season, None)
        if current not in settings.seasons:
            for kind in ("fixtures", "injuries"):
                created += await _insert_task(conn, f"{kind}:{league}:{current}:{today.isoformat()}", kind, league, current, None)
    created += await expand_match_tasks(conn, settings)
    return created


async def _insert_task(conn, key, kind, league, season, fixture_id) -> int:
    tag = await conn.execute(
        "INSERT INTO md_tasks (task_key, kind, league_id, season, fixture_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING",
        key, kind, league, season, fixture_id,
    )
    return int(tag.split()[-1])


async def expand_match_tasks(conn: asyncpg.Connection, settings: Settings) -> int:
    """A statistics task and a lineups task for every finished match we know and have not planned yet."""
    created = 0
    for kind, prefix in (("stats", "stats"), ("lineups", "lineups")):
        tag = await conn.execute(
            f"""INSERT INTO md_tasks (task_key, kind, league_id, season, fixture_id)
                SELECT '{prefix}:' || fixture_id, '{kind}', league_id, season, fixture_id
                  FROM md_fixtures
                 WHERE status = ANY($1) AND league_id = ANY($2)
                ON CONFLICT DO NOTHING""",
            list(parsers.FINISHED), list(settings.leagues),
        )
        created += int(tag.split()[-1])
    return created


async def _next_task(conn: asyncpg.Connection):
    # Cheap structure first (fixtures, injuries), then matches newest first. Retried tasks go last.
    return await conn.fetchrow(
        """SELECT * FROM md_tasks
            WHERE status = 'pending' AND kind = ANY($1)
            ORDER BY attempts,
                     CASE kind WHEN 'fixtures' THEN 0 WHEN 'injuries' THEN 1 ELSE 2 END,
                     season DESC NULLS LAST, fixture_id DESC NULLS LAST, kind
            LIMIT 1""",
        list(BACKFILL_KINDS),
    )


async def _done(conn, key: str, detail: str | None = None) -> None:
    await conn.execute("UPDATE md_tasks SET status = 'done', detail = $2, updated_at = now() WHERE task_key = $1", key, detail)


async def _store_fixtures(conn, items: list[dict]) -> None:
    cols = ("fixture_id", "league_id", "season", "round", "kickoff", "status", "home_team_id", "away_team_id",
            "home_name", "away_name", "home_goals", "away_goals", "ht_home_goals", "ht_away_goals", "raw")
    rows = [parsers.parse_fixture(i) for i in items]
    updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in cols[1:])
    await conn.executemany(
        f"INSERT INTO md_fixtures ({', '.join(cols)}, fetched_at) VALUES ({', '.join(f'${n + 1}' for n in range(len(cols)))}, now()) "
        f"ON CONFLICT (fixture_id) DO UPDATE SET {updates}, fetched_at = now()",
        [[r[c] for c in cols] for r in rows],
    )


async def _execute(conn: asyncpg.Connection, api: ApiFootball, task) -> None:
    kind, key = task["kind"], task["task_key"]
    if kind == "fixtures":
        body = await api.get("/fixtures", {"league": task["league_id"], "season": task["season"]}, "backfill")
        async with conn.transaction():
            await _store_fixtures(conn, body["response"])
            await _done(conn, key, None if body["response"] else "empty")
    elif kind == "injuries":
        body = await api.get("/injuries", {"league": task["league_id"], "season": task["season"]}, "backfill")
        rows = [r for r in map(parsers.parse_injury, body["response"]) if r]
        async with conn.transaction():
            await conn.executemany(
                """INSERT INTO md_injuries (fixture_id, team_id, player_id, league_id, season, kind, reason, raw, fetched_at)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
                   ON CONFLICT (fixture_id, team_id, player_id) DO UPDATE
                     SET kind = EXCLUDED.kind, reason = EXCLUDED.reason, raw = EXCLUDED.raw, fetched_at = now()""",
                [[r["fixture_id"], r["team_id"], r["player_id"], r["league_id"], r["season"], r["kind"], r["reason"], r["raw"]] for r in rows],
            )
            await _done(conn, key, None if rows else "empty")
    elif kind == "stats":
        body = await api.get("/fixtures/statistics", {"fixture": task["fixture_id"]}, "backfill")
        rows = [parsers.parse_stats(task["fixture_id"], i) for i in body["response"]]
        async with conn.transaction():
            await conn.executemany(
                """INSERT INTO md_fixture_stats (fixture_id, team_id, xg, shots, shots_on_target, stats, fetched_at)
                   VALUES ($1, $2, $3, $4, $5, $6, now())
                   ON CONFLICT (fixture_id, team_id) DO UPDATE
                     SET xg = EXCLUDED.xg, shots = EXCLUDED.shots, shots_on_target = EXCLUDED.shots_on_target,
                         stats = EXCLUDED.stats, fetched_at = now()""",
                [[r["fixture_id"], r["team_id"], r["xg"], r["shots"], r["shots_on_target"], r["stats"]] for r in rows],
            )
            await _done(conn, key, None if rows else "empty")
    elif kind == "lineups":
        body = await api.get("/fixtures/lineups", {"fixture": task["fixture_id"]}, "backfill")
        rows = [parsers.parse_lineup(task["fixture_id"], i) for i in body["response"]]
        async with conn.transaction():
            await conn.executemany(
                """INSERT INTO md_lineups (fixture_id, team_id, formation, raw, fetched_at) VALUES ($1, $2, $3, $4, now())
                   ON CONFLICT (fixture_id, team_id) DO UPDATE SET formation = EXCLUDED.formation, raw = EXCLUDED.raw, fetched_at = now()""",
                [[r["fixture_id"], r["team_id"], r["formation"], r["raw"]] for r in rows],
            )
            await _done(conn, key, None if rows else "empty")
    else:  # pragma: no cover - guarded by the SELECT
        raise ValueError(kind)
    if kind == "fixtures":
        await expand_match_tasks(conn, _SettingsLeagues(task["league_id"]))


class _SettingsLeagues:
    """Just enough of Settings for expand_match_tasks: only the league whose fixtures were just stored."""

    def __init__(self, league: int):
        self.leagues = (league,)


async def run(
    conn: asyncpg.Connection,
    api: ApiFootball,
    budget: Budget,
    settings: Settings,
    *,
    until: datetime | None = None,
    now=None,
) -> Summary:
    """Work through the checklist until the budget, the window or the checklist ends. Never raises for
    those: the reason is the result."""
    clock = now or budget.now
    run_id = await conn.fetchval("INSERT INTO md_runs (kind) VALUES ('backfill') RETURNING id")
    done, reason = 0, "complete"
    try:
        while True:
            if until is not None and clock() >= until:
                reason = "window_closed"
                break
            task = await _next_task(conn)
            if task is None:
                reason = "complete"
                break
            try:
                await _execute(conn, api, task)
                done += 1
            except ApiError as exc:
                attempts = task["attempts"] + 1
                status = "failed" if attempts >= settings.max_attempts else "pending"
                logger.warning("Task %s failed (attempt %s): %s", task["task_key"], attempts, exc)
                await conn.execute(
                    "UPDATE md_tasks SET attempts = $2, status = $3, detail = $4, updated_at = now() WHERE task_key = $1",
                    task["task_key"], attempts, status, str(exc)[:200],
                )
    except StopRun as stop:
        reason = stop.reason
    except QuotaExceeded as exc:
        logger.error("Provider refused for quota reasons: %s", exc)
        reason = "api_rate_limited"
    await conn.execute(
        "UPDATE md_runs SET finished_at = now(), stop_reason = $2, calls_used = $3, tasks_done = $4 WHERE id = $1",
        run_id, reason, budget.calls_this_run, done,
    )
    logger.info("Backfill stopped: %s (calls=%s, tasks=%s)", reason, budget.calls_this_run, done)
    return Summary(reason, budget.calls_this_run, done)


async def progress(conn: asyncpg.Connection) -> list[asyncpg.Record]:
    return await conn.fetch(
        "SELECT kind, status, count(*)::int AS n FROM md_tasks GROUP BY kind, status ORDER BY kind, status"
    )
