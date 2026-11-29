"""The quota governor: how many API-Football calls this job may still make today.

Rules (all must hold before EVERY call, including retries):
  1. Our own calls today stay under limit_day // quota_divisor (7,500 // 3 = 2,500: one third).
  2. The odds collector's reserve is kept for it: the backfill may only use what is left once the odds
     calls it is still entitled to are set aside.
  3. If the whole account (production included) has used stop_pct of limit_day, we stop. Production owns
     the rest of the day; we resume the next UTC day.
  4. If we cannot tell where the account stands, we do not start (fail closed).
  5. A run never crosses midnight UTC: the provider's counter resets there, our own count is per UTC day.

Where "account usage" comes from: three sources that may disagree by a few units, so the largest is used.
  a. /status at start (free) + our calls since;  b. the x-ratelimit-requests-remaining header of the last
  response (real time);  c. our own per-day counter in md_api_usage (authoritative for this job).
Measured on 2026-11-16: /status did not move over ~10 calls, so it alone is not trusted.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import date, datetime, timezone

import asyncpg

from .config import Settings

logger = logging.getLogger("model_data.budget")


class StopRun(Exception):
    """Raised to end the run cleanly; `reason` is stored in md_runs.stop_reason."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Budget:
    def __init__(self, conn: asyncpg.Connection, settings: Settings, *, now: Callable[[], datetime] = utc_now, max_calls: int | None = None):
        self.conn = conn
        self.s = settings
        self.now = now
        self.max_calls = max_calls          # hard per-run cap (smoke tests, first manual runs)
        self.day: date = now().date()
        self.limit_day: int | None = None
        self._status_current = 0
        self._calls_since_start = 0
        self._header_used: int | None = None
        self.own: dict[str, int] = {}

    async def start(self, status: Callable[[], object]) -> None:
        """`status` is an async callable returning (current, limit_day). Any failure aborts the run."""
        try:
            current, limit_day = await status()  # type: ignore[misc]
        except Exception as exc:  # noqa: BLE001 - whatever went wrong, we cannot verify the quota
            raise StopRun("quota_unknown") from exc
        if not limit_day or limit_day <= 0:
            raise StopRun("quota_unknown")
        self.limit_day, self._status_current = int(limit_day), int(current)
        self.day = self.now().date()
        rows = await self.conn.fetch("SELECT kind, calls FROM md_api_usage WHERE day = $1", self.day)
        self.own = {r["kind"]: r["calls"] for r in rows}
        logger.info("Budget: limit_day=%s account_used=%s own_today=%s own_cap=%s", self.limit_day, current, self.own_total, self.own_cap)

    @property
    def own_total(self) -> int:
        return sum(self.own.values())

    @property
    def own_cap(self) -> int:
        return (self.limit_day or 0) // self.s.quota_divisor

    @property
    def account_used(self) -> int:
        estimates = [self._status_current + self._calls_since_start, self.own_total]
        if self._header_used is not None:
            estimates.append(self._header_used)
        return max(estimates)

    def check(self, kind: str) -> None:
        """Raise StopRun if one more call of this kind is not allowed."""
        if self.limit_day is None:
            raise StopRun("quota_unknown")
        if self.now().date() != self.day:
            raise StopRun("day_rollover")
        if self.max_calls is not None and self._calls_since_start >= self.max_calls:
            raise StopRun("run_call_limit")
        if self.account_used >= self.limit_day * self.s.stop_pct:
            raise StopRun("production_near_limit")
        if self.own_total >= self.own_cap:
            raise StopRun("daily_cap_reached")
        if kind != "odds":
            reserve_left = max(0, self.s.odds_daily_reserve - self.own.get("odds", 0))
            if self.own_total + reserve_left >= self.own_cap:
                raise StopRun("daily_cap_reached")

    async def record(self, kind: str, remaining_header: int | None) -> None:
        """Count one call that has been SENT (a failed call still costs quota)."""
        self.own[kind] = self.own.get(kind, 0) + 1
        self._calls_since_start += 1
        if remaining_header is not None and self.limit_day:
            self._header_used = self.limit_day - remaining_header
        await self.conn.execute(
            "INSERT INTO md_api_usage (day, kind, calls) VALUES ($1, $2, 1) ON CONFLICT (day, kind) DO UPDATE SET calls = md_api_usage.calls + 1",
            self.day, kind,
        )

    @property
    def calls_this_run(self) -> int:
        return self._calls_since_start
