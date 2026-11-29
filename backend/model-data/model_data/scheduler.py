"""The night window, and the loop that runs the job inside it every day."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, time, timedelta, timezone

from . import backfill, odds
from .apifootball import ApiFootball
from .budget import Budget, StopRun, utc_now
from .config import Settings
from .db import connect, run_migrations

logger = logging.getLogger("model_data.scheduler")


def _minutes(t: time) -> int:
    return t.hour * 60 + t.minute


def in_window(now: datetime, window: tuple[time, time]) -> bool:
    start, end = _minutes(window[0]), _minutes(window[1])
    m = now.hour * 60 + now.minute
    return start <= m < end if start < end else (m >= start or m < end)  # wraps midnight when start > end


def window_end(now: datetime, window: tuple[time, time]) -> datetime:
    """The next closing time at or after `now`."""
    candidate = now.replace(hour=window[1].hour, minute=window[1].minute, second=0, microsecond=0)
    return candidate if candidate > now else candidate + timedelta(days=1)


def next_window_start(now: datetime, window: tuple[time, time]) -> datetime:
    """The next opening time strictly after `now`."""
    candidate = now.replace(hour=window[0].hour, minute=window[0].minute, second=0, microsecond=0)
    return candidate if candidate > now else candidate + timedelta(days=1)


async def night(settings: Settings, *, force: bool = False, max_calls: int | None = None) -> dict[str, str]:
    """Odds first (they cannot be bought back later), then the backfill with what the budget leaves.
    Returns the stop reason of each part."""
    now = utc_now()
    if not force and not in_window(now, settings.window):
        logger.info("Outside the night window %s: nothing to do", settings.window)
        return {"odds": "outside_window", "backfill": "outside_window"}
    until = window_end(now, settings.window)
    conn = await connect(settings.model_database_url)
    api = None
    try:
        await run_migrations(conn)
        budget = Budget(conn, settings, max_calls=max_calls)
        api = ApiFootball(settings.api_key, budget, settings.rate_per_minute)
        try:
            await budget.start(api.status)
        except StopRun as stop:
            logger.error("Not starting: %s", stop.reason)
            return {"odds": stop.reason, "backfill": stop.reason}
        result = {"odds": (await odds.collect(conn, api, budget, settings)).stop_reason}
        await backfill.plan(conn, settings, budget.now().date())
        result["backfill"] = (await backfill.run(conn, api, budget, settings, until=None if force else until)).stop_reason
        return result
    finally:
        if api:
            await api.aclose()
        await conn.close()


async def _sleep_until(moment: datetime) -> None:
    # Short sleeps: the container stops promptly on SIGTERM and clock changes are noticed.
    while (remaining := (moment - utc_now()).total_seconds()) > 0:
        await asyncio.sleep(min(300, remaining))


async def serve(settings: Settings) -> None:
    """Run forever: wait for the window, run the night, wait for tomorrow's window."""
    logger.info("Model data job started; window %s UTC", settings.window)
    while True:
        now = utc_now()
        if not in_window(now, settings.window):
            await _sleep_until(next_window_start(now, settings.window))
            continue
        end = window_end(now, settings.window)
        try:
            logger.info("Night run: %s", await night(settings))
        except Exception:  # noqa: BLE001 - a failed night must not kill the loop, the next one retries
            logger.exception("Night run failed")
        await _sleep_until(max(end, utc_now() + timedelta(minutes=1)))  # never run twice in one window


__all__ = ["night", "serve", "in_window", "window_end", "next_window_start", "timezone"]
