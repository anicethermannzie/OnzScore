"""Settings, all from environment variables (never from code, never logged)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import time


def _ints(raw: str) -> tuple[int, ...]:
    return tuple(int(part) for part in raw.replace(" ", "").split(",") if part)


def parse_window(raw: str) -> tuple[time, time]:
    """'01:00-05:00' (UTC) -> (time(1, 0), time(5, 0)). The window may wrap midnight ('22:00-02:00')."""
    start, end = raw.split("-")
    sh, sm = (int(x) for x in start.split(":"))
    eh, em = (int(x) for x in end.split(":"))
    return time(sh, sm), time(eh, em)


@dataclass(frozen=True)
class Settings:
    api_key: str
    model_database_url: str
    ledger_database_url: str | None
    leagues: tuple[int, ...]
    seasons: tuple[int, ...]
    # API-Football budget
    rate_per_minute: int          # our own call rate: the per-minute cap is shared with production
    quota_divisor: int            # our daily share is limit_day // quota_divisor (3 = one third)
    stop_pct: float               # stop when total usage of the account reaches this share of limit_day
    odds_daily_reserve: int       # calls kept for the odds collector before the backfill may use the rest
    max_attempts: int
    # when
    window: tuple[time, time]     # UTC
    odds_days_ahead: int

    @classmethod
    def from_env(cls, env: dict[str, str] | None = None) -> Settings:
        e = env if env is not None else dict(os.environ)
        return cls(
            api_key=e.get("RAPID_API_KEY", ""),
            model_database_url=e.get("MODEL_DATABASE_URL", ""),
            ledger_database_url=e.get("LEDGER_DATABASE_URL") or None,
            leagues=_ints(e.get("MODEL_LEAGUES", "39,140,135,78,61")),
            seasons=_ints(e.get("MODEL_SEASONS", "2023,2024,2025")),
            rate_per_minute=int(e.get("MODEL_RATE_PER_MINUTE", "15")),
            quota_divisor=int(e.get("MODEL_QUOTA_DIVISOR", "3")),
            stop_pct=float(e.get("MODEL_STOP_PCT", "0.80")),
            odds_daily_reserve=int(e.get("MODEL_ODDS_DAILY_RESERVE", "100")),
            max_attempts=int(e.get("MODEL_MAX_ATTEMPTS", "3")),
            window=parse_window(e.get("MODEL_WINDOW_UTC", "01:00-05:00")),
            odds_days_ahead=int(e.get("MODEL_ODDS_DAYS_AHEAD", "3")),
        )

    def require(self, *names: str) -> None:
        """Fail early, with the variable name and never its value."""
        values = {"RAPID_API_KEY": self.api_key, "MODEL_DATABASE_URL": self.model_database_url}
        missing = [n for n in names if not values[n]]
        if missing:
            raise SystemExit(f"Missing environment variable(s): {', '.join(missing)}")
