"""'Mes coupons': validation, lock at kick-off, grading (services/user_coupons.py)."""

import os
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from pydantic import ValidationError

from src.config import database
from src.models.user_coupons import CouponCreate
from src.services import user_coupons
from src.services.ticket_record import evaluate_leg

DB_URL = os.environ.get("TEST_DATABASE_URL")
needs_db = pytest.mark.skipif(not DB_URL, reason="TEST_DATABASE_URL not set")


def _leg(fid, market="Match Result (1X2)", key="home_win", odds=1.8):
    return {"fixture_id": fid, "match": "H vs A", "market": market, "selection": "H", "market_key": key, "odds": odds}


def test_a_coupon_needs_legs_and_no_duplicates():
    with pytest.raises(ValidationError):
        CouponCreate(legs=[])
    with pytest.raises(ValidationError):
        CouponCreate(legs=[_leg(1), _leg(1)])
    with pytest.raises(ValidationError):
        CouponCreate(legs=[_leg(1, key="DROP TABLE")])
    assert len(CouponCreate(legs=[_leg(1), _leg(1, market="Total Goals", key="over_1_5")]).legs) == 2


def test_points_only_for_won_coupons():
    assert user_coupons.coupon_points("won", ["won", "won", "void"]) == 20
    assert user_coupons.coupon_points("lost", ["won", "lost"]) == 0


def test_clean_sheet_no_is_gradeable():
    assert evaluate_leg("home_clean_sheet_no", (1, 1), None) == "won"
    assert evaluate_leg("away_clean_sheet_no", (0, 2), None) == "lost"


@pytest_asyncio.fixture
async def ledger():
    import asyncpg

    pool = await asyncpg.create_pool(DB_URL, min_size=1, max_size=3)
    async with pool.acquire() as conn:
        await conn.execute("DROP TABLE IF EXISTS ticket_ledger; DROP TABLE IF EXISTS user_picks; "
                           "DROP TABLE IF EXISTS user_coupons; DROP TABLE IF EXISTS prediction_ledger; "
                           "DROP TABLE IF EXISTS prediction_schema_migrations")
        await database.run_migrations(conn)
    database.set_pool(pool)
    yield pool
    database.set_pool(None)
    await pool.close()


async def _match(pool, fid, kickoff):
    await pool.execute(
        """INSERT INTO prediction_ledger (fixture_id, league_id, league_name, home_team, away_team, kickoff,
               predicted, confidence, home_win_prob, draw_prob, away_win_prob, model_version)
           VALUES ($1, 39, 'PL', 'H', 'A', $2, 'HOME_WIN', 'high', 0.6, 0.25, 0.15, 'v1')""",
        fid, kickoff)


async def _final(pool, fid, h, a):
    actual = "HOME_WIN" if h > a else "AWAY_WIN" if a > h else "DRAW"
    await pool.execute(
        "UPDATE prediction_ledger SET home_goals = $2, away_goals = $3, actual = $4, is_correct = $5, "
        "brier = 0.2, graded_at = now() WHERE fixture_id = $1",
        fid, h, a, actual, actual == "HOME_WIN")


@needs_db
@pytest.mark.asyncio
async def test_save_lock_and_grade(ledger):
    soon = datetime.now(timezone.utc) + timedelta(hours=2)
    await _match(ledger, 1, soon)
    await _match(ledger, 2, soon + timedelta(hours=1))

    coupon = await user_coupons.create_coupon(7, CouponCreate(legs=[
        _leg(1), _leg(2, market="Total Corners", key=None, odds=1.9),
    ]))
    assert coupon.status == "pending" and not coupon.locked
    assert coupon.combined_odds == round(1.8 * 1.9, 2)

    # Another user cannot see or delete it.
    assert (await user_coupons.list_coupons(8)).summary.total == 0
    with pytest.raises(user_coupons.CouponRejected):
        await user_coupons.delete_coupon(8, coupon.id)

    # Kick-off passes: locked, cannot be deleted, cannot be saved again.
    await ledger.execute("UPDATE prediction_ledger SET kickoff = now() - interval '2 hours'")
    await ledger.execute("UPDATE user_coupons SET first_kickoff = now() - interval '2 hours'")
    with pytest.raises(user_coupons.CouponRejected) as exc:
        await user_coupons.delete_coupon(7, coupon.id)
    assert exc.value.reason == "started"
    with pytest.raises(user_coupons.CouponRejected) as exc:
        await user_coupons.create_coupon(7, CouponCreate(legs=[_leg(1)]))
    assert exc.value.reason == "started"

    await _final(ledger, 1, 2, 0)
    await _final(ledger, 2, 1, 1)
    assert await user_coupons.grade_open_coupons() == 1
    mine = await user_coupons.list_coupons(7)
    c = mine.coupons[0]
    assert c.status == "won" and [leg.result for leg in c.legs] == ["won", "void"]  # corners: not checkable
    assert mine.summary.won == 1 and mine.summary.points == 10 and mine.summary.win_rate == 1.0


@needs_db
@pytest.mark.asyncio
async def test_unknown_match_is_rejected(ledger):
    with pytest.raises(user_coupons.CouponRejected) as exc:
        await user_coupons.create_coupon(7, CouponCreate(legs=[_leg(999)]))
    assert exc.value.reason == "unknown_fixture"
