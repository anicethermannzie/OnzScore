"""Daily collection of pre-match bookmaker odds for the next few days.

The API keeps odds history for 7 days only, so a season of price movement cannot be bought afterwards:
it has to be collected as it happens. One call returns every match of a league on a date with all its
bookmakers (measured: 7 matches, 10 bookmakers, one page), so 5 leagues x 3 days = 15 calls a night.

Used inside the model and its backtests only. Never displayed.
"""

from __future__ import annotations

import logging
from datetime import timedelta

import asyncpg

from . import parsers
from .apifootball import ApiError, ApiFootball, QuotaExceeded
from .budget import Budget, StopRun
from .backfill import Summary
from .config import Settings

logger = logging.getLogger("model_data.odds")


async def collect(conn: asyncpg.Connection, api: ApiFootball, budget: Budget, settings: Settings) -> Summary:
    """One snapshot per (league, match date, UTC day): running it twice the same day costs nothing."""
    today = budget.now().date()
    run_id = await conn.fetchval("INSERT INTO md_runs (kind) VALUES ('odds') RETURNING id")
    done, reason = 0, "complete"
    try:
        for offset in range(settings.odds_days_ahead):
            match_day = today + timedelta(days=offset)
            season = parsers.season_for(match_day)
            for league in settings.leagues:
                key = f"odds:{league}:{match_day.isoformat()}:{today.isoformat()}"
                await _insert(conn, key, league, season)
                if await conn.fetchval("SELECT status FROM md_tasks WHERE task_key = $1", key) == "done":
                    continue
                try:
                    await _collect_day(conn, api, budget, key, league, season, match_day.isoformat())
                    done += 1
                except ApiError as exc:
                    logger.warning("Odds %s failed: %s", key, exc)
                    await conn.execute("UPDATE md_tasks SET attempts = attempts + 1, detail = $2, updated_at = now() WHERE task_key = $1", key, str(exc)[:200])
    except StopRun as stop:
        reason = stop.reason
    except QuotaExceeded as exc:
        logger.error("Provider refused for quota reasons: %s", exc)
        reason = "api_rate_limited"
    await conn.execute(
        "UPDATE md_runs SET finished_at = now(), stop_reason = $2, calls_used = $3, tasks_done = $4 WHERE id = $1",
        run_id, reason, budget.calls_this_run, done,
    )
    logger.info("Odds collection stopped: %s (calls=%s, league-days=%s)", reason, budget.calls_this_run, done)
    return Summary(reason, budget.calls_this_run, done)


async def _insert(conn, key, league, season) -> None:
    await conn.execute(
        "INSERT INTO md_tasks (task_key, kind, league_id, season) VALUES ($1, 'odds', $2, $3) ON CONFLICT DO NOTHING", key, league, season
    )


async def _collect_day(conn, api: ApiFootball, budget: Budget, key: str, league: int, season: int, match_day: str) -> None:
    page, total, rows = 1, 1, []
    while page <= total:
        body = await api.get("/odds", {"league": league, "season": season, "date": match_day, "page": page}, "odds")
        captured_at = budget.now()  # when WE read the prices: the leakage guard compares this with kick-off
        for item in body["response"]:
            rows.extend(parsers.parse_odds(item, captured_at))
        total = int((body.get("paging") or {}).get("total") or 1)
        page += 1
    cols = ("fixture_id", "bookmaker_id", "captured_at", "league_id", "kickoff", "bookmaker", "home_odd", "draw_odd", "away_odd",
            "over25_odd", "under25_odd", "btts_yes_odd", "btts_no_odd", "provider_update")
    async with conn.transaction():
        await conn.executemany(
            f"INSERT INTO md_odds_snapshots ({', '.join(cols)}) VALUES ({', '.join(f'${n + 1}' for n in range(len(cols)))}) ON CONFLICT DO NOTHING",
            [[r[c] for c in cols] for r in rows],
        )
        await conn.execute(
            "UPDATE md_tasks SET status = 'done', detail = $2, updated_at = now() WHERE task_key = $1", key, None if rows else "empty"
        )
