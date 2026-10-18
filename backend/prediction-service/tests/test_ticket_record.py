"""Coupons: leg grading, freeze at first kick-off, results (services/ticket_record.py)."""

import os
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio

from src.config import database
from src.models.prediction import Ticket, TicketLeg
from src.services import prediction_service, ticket_record
from src.services.ticket_generator import _NEVER_IN_TICKETS
from src.services.ticket_record import evaluate_leg, ticket_status


@pytest.mark.parametrize("market,ft,ht,expected", [
    ("home_win", (2, 1), None, "won"), ("draw", (2, 1), None, "lost"), ("away_win", (0, 1), None, "won"),
    ("over_2_5", (2, 1), None, "won"), ("over_2_5", (1, 1), None, "lost"), ("under_1_5", (1, 0), None, "won"),
    ("btts_yes", (1, 1), None, "won"), ("btts_no", (2, 0), None, "won"),
    ("dc_1x", (0, 0), None, "won"), ("dc_12", (0, 0), None, "lost"), ("dc_x2", (1, 0), None, "lost"),
    ("home_clean_sheet", (2, 0), None, "won"), ("away_clean_sheet", (2, 0), None, "lost"),
    ("home_dnb", (1, 1), None, "void"), ("away_dnb", (0, 2), None, "won"),
    ("home_over_1_5", (2, 0), None, "won"), ("away_under_0_5", (2, 1), None, "lost"),
    ("correct_score_2_1", (2, 1), None, "won"), ("correct_score_1_0", (2, 1), None, "lost"),
    ("home_minus_1", (3, 1), None, "won"), ("tie_minus_1", (2, 1), None, "won"), ("away_plus_1", (1, 0), None, "lost"),
    ("away_plus_1", (1, 1), None, "won"),
    ("btts_yes_home", (2, 1), None, "won"), ("btts_no_draw", (0, 0), None, "won"),
    ("btts_yes_over_2_5", (2, 1), None, "won"), ("btts_no_under_3_5", (3, 0), None, "won"),
    ("home_win_ht", (2, 1), (1, 0), "won"), ("draw_ht", (2, 1), (1, 0), "lost"),
    ("htft_draw_home", (2, 1), (0, 0), "won"), ("htft_home_home", (2, 1), (0, 0), "lost"),
    ("home_win_both", (3, 1), (1, 0), "won"), ("home_win_both", (2, 1), (1, 0), "lost"),
    ("away_win_either", (1, 1), (0, 1), "won"),
])
def test_legs_are_graded_from_the_score(market, ft, ht, expected):
    assert evaluate_leg(market, ft, ht) == expected


def test_half_time_markets_need_the_half_time_score():
    assert evaluate_leg("htft_home_home", (2, 0), None) is None
    assert evaluate_leg("over_8_5", (2, 0), (1, 0)) is None  # corners: not from the score


def test_ungradeable_markets_never_enter_a_coupon():
    for market in ("over_9_5", "home_comeback", "away_lead_anytime"):
        assert market in _NEVER_IN_TICKETS


def test_coupon_status():
    assert ticket_status(["won", "won"]) == "won"
    assert ticket_status(["won", "lost", "pending"]) == "lost"   # one loss settles it
    assert ticket_status(["won", "pending"]) == "pending"
    assert ticket_status(["won", "void"]) == "won"               # void leg dropped
    assert ticket_status(["void", "void"]) == "void"


def test_coupons_only_use_matches_that_have_not_started():
    now = datetime(2026, 10, 14, 15, 0, tzinfo=timezone.utc)

    def fx(fid, status, minutes):
        return {"fixture": {"id": fid, "date": (now + timedelta(minutes=minutes)).isoformat(), "status": {"short": status}},
                "teams": {"home": {"id": 1, "name": "H"}, "away": {"id": 2, "name": "A"}},
                "league": {"id": 39, "name": "PL", "season": 2026}}
    fixtures = [fx(1, "NS", 120), fx(2, "1H", -20), fx(3, "FT", -200), fx(4, "NS", 5), fx(5, "PST", 60)]
    assert [f["fixture"]["id"] for f in prediction_service._upcoming(fixtures, now)] == [1]


def _ticket(tier, legs):
    return Ticket(id=f"{tier}-1", tier=tier, name=tier, emoji="", description="",
                  legs=[TicketLeg(fixture_id=fid, match="H vs A", league="PL", kickoff=k, market=m,
                                  selection=m, probability=0.7, odds=1.4) for fid, m, k in legs],
                  combined_odds=2.0, combined_probability=0.5, potential_return_per_unit=2.0, confidence="medium")


@pytest.mark.asyncio
async def test_locked_coupons_are_served_without_rebuilding_them():
    locked = {"ultra_safe": _ticket("ultra_safe", [(1, "home_win", None)])}
    fresh = [_ticket("ultra_safe", [(9, "draw", None)]), _ticket("safe", [(2, "btts_yes", None)])]
    with patch.object(prediction_service, "_read_tickets_cache", new=AsyncMock(return_value=None)), \
         patch.object(prediction_service, "_write_tickets_cache", new=AsyncMock()), \
         patch.object(prediction_service.ticket_record, "locked_tickets", new=AsyncMock(return_value=locked)), \
         patch.object(prediction_service.ticket_record, "store_tickets", new=AsyncMock()) as store, \
         patch.object(prediction_service.match_data_service, "get_fixtures_by_date", new=AsyncMock(return_value={"club": [], "international": []})), \
         patch.object(prediction_service.ticket_generator, "generate_daily_tickets", return_value=fresh):
        tickets = await prediction_service.generate_today_tickets()
    assert [(t.tier, t.legs[0].fixture_id) for t in tickets] == [("ultra_safe", 1), ("safe", 2)]
    assert [t.tier for t in store.await_args.args[1]] == ["safe"]  # the locked tier is not rewritten


# ── Real PostgreSQL ───────────────────────────────────────────────────────────

DB_URL = os.environ.get("TEST_DATABASE_URL")
needs_db = pytest.mark.skipif(not DB_URL, reason="TEST_DATABASE_URL not set")


@pytest_asyncio.fixture
async def ledger():
    import asyncpg

    pool = await asyncpg.create_pool(DB_URL, min_size=1, max_size=3)
    async with pool.acquire() as conn:
        await conn.execute("DROP TABLE IF EXISTS ticket_ledger; DROP TABLE IF EXISTS user_picks; "
                           "DROP TABLE IF EXISTS user_coupons; DROP TABLE IF EXISTS prediction_ledger; DROP TABLE IF EXISTS prediction_schema_migrations")
        await database.run_migrations(conn)
    database.set_pool(pool)
    yield pool
    database.set_pool(None)
    await pool.close()


async def _ledger_row(pool, fid, kickoff, ft=None, ht=None, void=False):
    await pool.execute(
        """INSERT INTO prediction_ledger (fixture_id, league_id, league_name, home_team, away_team, kickoff,
               predicted, confidence, home_win_prob, draw_prob, away_win_prob, model_version,
               home_goals, away_goals, ht_home_goals, ht_away_goals, actual, graded_at, voided_at, void_reason,
               is_correct, brier)
           VALUES ($1, 39, 'PL', 'H', 'A', $2, 'HOME_WIN', 'high', 0.6, 0.25, 0.15, 'v1',
                   $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)""",
        fid, kickoff, ft[0] if ft else None, ft[1] if ft else None, ht[0] if ht else None, ht[1] if ht else None,
        ("HOME_WIN" if ft[0] > ft[1] else "AWAY_WIN" if ft[1] > ft[0] else "DRAW") if ft else None,
        datetime.now(timezone.utc) if ft else None, datetime.now(timezone.utc) if void else None,
        "cancelled" if void else None,
        (ft[0] > ft[1]) if ft else None, 0.2 if ft else None)


@needs_db
@pytest.mark.asyncio
async def test_a_coupon_locks_at_its_first_kickoff_then_is_graded(ledger):
    now = datetime.now(timezone.utc)
    day = now.date()
    future = now + timedelta(hours=2)
    await ticket_record.store_tickets(day, [_ticket("safe", [(1, "home_win", future), (2, "over_1_5", future)])])
    assert await ticket_record.locked_tickets(day) == {}  # not started: may still change
    await ticket_record.store_tickets(day, [_ticket("safe", [(1, "home_win", future), (3, "btts_yes", future)])])

    # Kick-off passes: no rewrite any more.
    await ledger.execute("UPDATE ticket_ledger SET first_kickoff = now() - interval '1 minute'")
    await ticket_record.store_tickets(day, [_ticket("safe", [(9, "draw", future)])])
    locked = await ticket_record.locked_tickets(day)
    assert [leg.fixture_id for leg in locked["safe"].legs] == [1, 3]

    past = now - timedelta(hours=3)
    await _ledger_row(ledger, 1, past, ft=(2, 0), ht=(1, 0))
    await _ledger_row(ledger, 3, past)  # not finished yet
    assert await ticket_record.grade_open_tickets() == 0
    row = await ledger.fetchrow("SELECT status, leg_results::text AS r FROM ticket_ledger")
    assert row["status"] == "pending" and '"1": "won"' in row["r"]

    await ledger.execute("UPDATE prediction_ledger SET home_goals = 1, away_goals = 1, actual = 'DRAW', is_correct = false, brier = 0.5, graded_at = now() WHERE fixture_id = 3")
    assert await ticket_record.grade_open_tickets() == 1
    assert await ledger.fetchval("SELECT status FROM ticket_ledger") == "won"


@needs_db
@pytest.mark.asyncio
async def test_one_losing_leg_loses_the_coupon_and_results_are_public(ledger):
    yesterday = (datetime.now(timezone.utc) - timedelta(days=1)).date()
    past = datetime.now(timezone.utc) - timedelta(days=1)
    await ledger.execute(
        "INSERT INTO ticket_ledger (ticket_date, tier, ticket, first_kickoff) VALUES ($1, 'risky', $2::jsonb, $3)",
        yesterday, _ticket("risky", [(5, "away_win", past), (6, "home_win", past)]).model_dump_json(), past)
    await _ledger_row(ledger, 5, past, ft=(1, 0), ht=(0, 0))
    await ticket_record.grade_open_tickets()
    results = await ticket_record.recent_ticket_results(7)
    assert results[0]["status"] == "lost"
    assert [leg["result"] for leg in results[0]["ticket"]["legs"]] == ["lost", "pending"]
