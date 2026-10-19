"""Tests for "my picks" (services/my_picks.py and the /my-picks routes)."""

import os
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from fastapi.testclient import TestClient

from src.config import database
from src.main import app
from src.middleware.auth import ANONYMOUS, Viewer, get_viewer
from src.services import my_picks

DB_URL = os.environ.get("TEST_DATABASE_URL")
needs_db = pytest.mark.skipif(not DB_URL, reason="TEST_DATABASE_URL not set")
USER = Viewer(user_id=7, plan="free", authenticated=True)


@pytest.fixture
def client():
    with patch("src.main.init_redis", new_callable=AsyncMock), \
         patch("src.main.close_redis", new_callable=AsyncMock), \
         patch("src.main.init_database", new_callable=AsyncMock, return_value=None):
        with TestClient(app) as c:
            yield c
    app.dependency_overrides.clear()


def test_anonymous_callers_are_asked_to_sign_in(client):
    app.dependency_overrides[get_viewer] = lambda: ANONYMOUS
    assert client.get("/predictions/my-picks").status_code == 401
    assert client.put("/predictions/my-picks/1", json={"pick": "DRAW"}).status_code == 401


def test_invalid_pick_value_is_rejected(client):
    app.dependency_overrides[get_viewer] = lambda: USER
    assert client.put("/predictions/my-picks/1", json={"pick": "HOME"}).status_code == 422


def test_unavailable_ledger_is_503(client):
    app.dependency_overrides[get_viewer] = lambda: USER
    database.set_pool(None)
    assert client.get("/predictions/my-picks").status_code == 503


@pytest_asyncio.fixture
async def db():
    import asyncpg

    pool = await asyncpg.create_pool(DB_URL, min_size=1, max_size=3)
    async with pool.acquire() as conn:
        await conn.execute(
            "DROP TABLE IF EXISTS user_picks; DROP TABLE IF EXISTS user_coupons; DROP TABLE IF EXISTS prediction_ledger; "
            "DROP TABLE IF EXISTS prediction_schema_migrations"
        )
        await database.run_migrations(conn)
    database.set_pool(pool)
    yield pool
    database.set_pool(None)
    await pool.close()


async def _ledger(pool, fixture_id, kickoff, predicted="HOME_WIN"):
    await pool.execute(
        """INSERT INTO prediction_ledger (fixture_id, league_id, league_name, home_team, away_team, kickoff,
               predicted, confidence, home_win_prob, draw_prob, away_win_prob, model_version)
           VALUES ($1, 39, 'Premier League', 'Home FC', 'Away FC', $2, $3, 'high', 0.6, 0.25, 0.15, 'v1')""",
        fixture_id, kickoff, predicted,
    )


async def _grade(pool, fixture_id, actual):
    await pool.execute(
        """UPDATE prediction_ledger SET actual=$2, home_goals=1, away_goals=0, is_correct=(predicted=$2),
               brier=0.2, graded_at=now() WHERE fixture_id=$1""",
        fixture_id, actual,
    )


@needs_db
@pytest.mark.asyncio
async def test_pick_lifecycle(db):
    now = datetime.now(timezone.utc)
    await _ledger(db, 1, now + timedelta(hours=2))
    pick = await my_picks.set_pick(7, 1, "DRAW")
    assert (pick.pick, pick.model_pick, pick.status, pick.locked) == ("DRAW", "HOME_WIN", "pending", False)

    changed = await my_picks.set_pick(7, 1, "AWAY_WIN")
    assert changed.pick == "AWAY_WIN"
    assert await my_picks.delete_pick(7, 1) is True
    assert await my_picks.get_pick(7, 1) is None


@needs_db
@pytest.mark.asyncio
async def test_picks_lock_at_kickoff_and_need_a_recorded_match(db):
    now = datetime.now(timezone.utc)
    await _ledger(db, 2, now - timedelta(minutes=1))
    with pytest.raises(my_picks.PickRejected) as exc:
        await my_picks.set_pick(7, 2, "DRAW")
    assert exc.value.reason == "started"
    with pytest.raises(my_picks.PickRejected) as exc:
        await my_picks.set_pick(7, 999, "DRAW")
    assert exc.value.reason == "unknown_fixture"

    # A pick made before kick-off cannot be removed afterwards.
    await _ledger(db, 3, now + timedelta(hours=1))
    await my_picks.set_pick(7, 3, "DRAW")
    await db.execute("UPDATE prediction_ledger SET kickoff = now() - interval '1 minute' WHERE fixture_id = 3")
    with pytest.raises(my_picks.PickRejected):
        await my_picks.delete_pick(7, 3)


@needs_db
@pytest.mark.asyncio
async def test_summary_compares_user_and_model_on_the_same_matches(db):
    now = datetime.now(timezone.utc)
    for fid in (10, 11, 12, 13):
        await _ledger(db, fid, now + timedelta(hours=1))
    await my_picks.set_pick(7, 10, "HOME_WIN")   # user right, model right
    await my_picks.set_pick(7, 11, "DRAW")       # user right, model wrong
    await my_picks.set_pick(7, 12, "AWAY_WIN")   # user wrong, model wrong
    await my_picks.set_pick(7, 13, "DRAW")       # still pending
    await my_picks.set_pick(8, 10, "DRAW")       # another user's pick: not counted
    await db.execute("UPDATE prediction_ledger SET kickoff = now() - interval '3 hours' WHERE fixture_id IN (10,11,12)")
    await _grade(db, 10, "HOME_WIN")
    await _grade(db, 11, "DRAW")
    await _grade(db, 12, "DRAW")

    result = await my_picks.list_picks(7)
    s = result.summary
    assert (s.graded, s.correct, s.pending, s.model_correct) == (3, 2, 1, 1)
    assert s.accuracy == round(2 / 3, 4) and s.model_accuracy == round(1 / 3, 4)
    # Training-mode points: 2 correct x 10, +5 for the one the model missed.
    assert (s.points, s.beat_model) == (25, 1)
    assert (s.last_14_days.graded, s.last_14_days.correct, s.last_14_days.points) == (3, 2, 25)
    statuses = {p.fixture_id: p.status for p in result.picks}
    assert statuses == {10: "correct", 11: "correct", 12: "missed", 13: "pending"}
