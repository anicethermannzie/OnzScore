"""Shared test tools: a scratch database per test, a simulated API-Football, a controllable clock."""

from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, time, timezone

import asyncpg
import httpx
import pytest

from model_data.apifootball import ApiFootball
from model_data.budget import Budget
from model_data.config import Settings
from model_data.db import connect, run_migrations

ADMIN_URL = os.environ.get("MODEL_TEST_ADMIN_URL", "postgresql://test:test@localhost:55432/postgres")
NOW = datetime(2026, 11, 16, 2, 0, tzinfo=timezone.utc)  # inside the 01:00-05:00 window


@pytest.fixture
async def admin():
    try:
        conn = await asyncpg.connect(ADMIN_URL)
    except (OSError, asyncpg.PostgresError) as exc:
        # A laptop without a database skips; CI (which provides one) must never skip silently.
        if os.environ.get("CI"):
            raise
        pytest.skip(f"no test database ({exc})")
    yield conn
    await conn.close()


@pytest.fixture
async def scratch_url(admin):
    name = f"model_test_{uuid.uuid4().hex[:10]}"
    await admin.execute(f'CREATE DATABASE "{name}"')
    base, _, _ = ADMIN_URL.rpartition("/")
    yield f"{base}/{name}"
    await admin.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')


@pytest.fixture
async def conn(scratch_url):
    c = await connect(scratch_url)
    await run_migrations(c)
    yield c
    await c.close()


class Clock:
    def __init__(self, now: datetime = NOW):
        self.value = now

    def __call__(self) -> datetime:
        return self.value


def make_settings(**over) -> Settings:
    base = dict(
        api_key="test-key", model_database_url="", ledger_database_url=None,
        leagues=(39,), seasons=(2024,), rate_per_minute=60, quota_divisor=3, stop_pct=0.80,
        odds_daily_reserve=100, max_attempts=3, window=(time(1, 0), time(5, 0)), odds_days_ahead=2,
    )
    base.update(over)
    return Settings(**base)


def fixture_item(fixture_id: int, league: int, season: int, status: str = "FT", date: str = "2025-03-01T15:00:00+00:00") -> dict:
    return {
        "fixture": {"id": fixture_id, "date": date, "status": {"short": status}},
        "league": {"id": league, "season": season, "round": "Regular Season - 1"},
        "teams": {"home": {"id": 1, "name": "Home FC"}, "away": {"id": 2, "name": "Away FC"}},
        "goals": {"home": 2, "away": 1},
        "score": {"halftime": {"home": 1, "away": 0}},
    }


def stats_response() -> list[dict]:
    def team(team_id: int, xg: str):
        return {"team": {"id": team_id}, "statistics": [
            {"type": "Total Shots", "value": 7}, {"type": "Shots on Goal", "value": 4},
            {"type": "Ball Possession", "value": "69%"}, {"type": "Red Cards", "value": None},
            {"type": "expected_goals", "value": xg},
        ]}
    return [team(1, "0.33"), team(2, "1.40")]


def lineups_response() -> list[dict]:
    return [{"team": {"id": 1}, "formation": "4-2-3-1", "startXI": []}, {"team": {"id": 2}, "formation": "4-4-2", "startXI": []}]


def odds_item(fixture_id: int, league: int, kickoff_ts: int) -> dict:
    def book(book_id: int, name: str, home: str):
        return {"id": book_id, "name": name, "bets": [
            {"id": 1, "name": "Match Winner", "values": [{"value": "Home", "odd": home}, {"value": "Draw", "odd": "3.80"}, {"value": "Away", "odd": "4.40"}]},
            {"id": 5, "name": "Goals Over/Under", "values": [{"value": "Over 2.5", "odd": "1.90"}, {"value": "Under 2.5", "odd": "1.95"}]},
            {"id": 8, "name": "Both Teams Score", "values": [{"value": "Yes", "odd": "1.70"}, {"value": "No", "odd": "2.10"}]},
        ]}
    return {
        "league": {"id": league, "season": 2026}, "fixture": {"id": fixture_id, "timestamp": kickoff_ts},
        "update": "2026-11-16T01:00:00+00:00", "bookmakers": [book(7, "William Hill", "1.73"), book(8, "Bet365", "1.75")],
    }


class FakeProvider:
    """Answers like API-Football and records every request, so tests can count calls and detect repeats."""

    def __init__(self, *, current: int = 100, limit_day: int = 7500, finished_per_season: int = 3):
        self.current, self.limit_day = current, limit_day
        self.finished = finished_per_season
        self.requests: list[tuple[str, tuple]] = []
        self.override: dict[tuple[str, str], httpx.Response] = {}   # (path, "fixture=ID") -> forced response
        self.odds_kickoff_ts = int(datetime(2026, 11, 21, 15, 0, tzinfo=timezone.utc).timestamp())
        self.past_odds_fixture = False
        self.remaining_header: int | None = None

    @property
    def paid_calls(self) -> int:
        return sum(1 for path, _ in self.requests if path != "/status")

    def handler(self, request: httpx.Request) -> httpx.Response:
        path, q = request.url.path, dict(request.url.params)
        self.requests.append((path, tuple(sorted(q.items()))))
        if path == "/status":
            return httpx.Response(200, json={"response": {"requests": {"current": self.current, "limit_day": self.limit_day}}})
        forced = self.override.get((path, f"fixture={q.get('fixture')}"))
        if forced is not None:
            return forced
        headers = {"x-ratelimit-requests-remaining": str(self.remaining_header)} if self.remaining_header is not None else {}
        if path == "/fixtures":
            league, season = int(q["league"]), int(q["season"])
            base = league * 1000 + (season % 100) * 10
            items = [fixture_item(base + i, league, season) for i in range(self.finished)]
            if season >= 2026:
                items.append(fixture_item(base + 99, league, season, status="NS", date="2026-11-22T15:00:00+00:00"))
            body = {"errors": [], "response": items}
        elif path == "/fixtures/statistics":
            body = {"errors": [], "response": stats_response()}
        elif path == "/fixtures/lineups":
            body = {"errors": [], "response": lineups_response()}
        elif path == "/injuries":
            league, season = int(q["league"]), int(q["season"])
            base = league * 1000 + (season % 100) * 10
            body = {"errors": [], "response": [{
                "player": {"id": 500, "type": "Missing Fixture", "reason": "Ankle Injury"}, "team": {"id": 1},
                "fixture": {"id": base}, "league": {"id": league, "season": season}}]}
        elif path == "/odds":
            items = [odds_item(int(q["league"]) * 100 + 1, int(q["league"]), self.odds_kickoff_ts)]
            if self.past_odds_fixture:
                items.append(odds_item(int(q["league"]) * 100 + 2, int(q["league"]), int(NOW.timestamp()) - 3600))
            body = {"errors": [], "paging": {"current": 1, "total": 1}, "response": items}
        else:
            return httpx.Response(404, json={})
        return httpx.Response(200, json=body, headers=headers)


async def _noop_sleep(_seconds: float) -> None:
    return None


class Rig:
    def __init__(self, conn, provider: FakeProvider, settings: Settings, clock: Clock, max_calls: int | None = None):
        self.conn, self.provider, self.settings, self.clock = conn, provider, settings, clock
        self.max_calls = max_calls

    async def start(self) -> tuple[ApiFootball, Budget]:
        """A fresh Budget and client, as a new night run would build them."""
        budget = Budget(self.conn, self.settings, now=self.clock, max_calls=self.max_calls)
        http = httpx.AsyncClient(transport=httpx.MockTransport(self.provider.handler), base_url="https://v3.football.api-sports.io")
        tick = {"t": 0.0}

        def mono() -> float:
            tick["t"] += 0.001
            return tick["t"]

        api = ApiFootball(self.settings.api_key, budget, self.settings.rate_per_minute, http=http, sleep=_noop_sleep, monotonic=mono)
        await budget.start(api.status)
        return api, budget


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def provider() -> FakeProvider:
    return FakeProvider()


@pytest.fixture
def rig(conn, provider, clock):
    return lambda **over: Rig(conn, provider, make_settings(**{k: v for k, v in over.items() if k != "max_calls"}), clock, over.get("max_calls"))


__all__ = ["json"]
