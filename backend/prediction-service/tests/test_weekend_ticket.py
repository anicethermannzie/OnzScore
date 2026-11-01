"""Weekend ticket: 3 legs a day Friday-Sunday (ticket_generator, ticket_record)."""

from datetime import date

from src.services.ticket_generator import (
    WEEKEND_MAX_PROBABILITY, WEEKEND_MIN_PROBABILITY, WEEKEND_TIER,
    build_weekend_day_ticket,
)
from src.services.ticket_record import day_status, weekend_dates, weekend_status
from tests.test_ticket_generator import _prediction


def test_weekend_dates_are_friday_to_sunday():
    friday = date(2026, 10, 30)
    expected = [date(2026, 10, 30), date(2026, 10, 31), date(2026, 11, 1)]
    for today in (friday, date(2026, 10, 31), date(2026, 11, 1)):
        assert weekend_dates(today) == expected
    # Monday to Thursday: the weekend that just ended.
    assert weekend_dates(date(2026, 11, 2)) == expected
    assert weekend_dates(date(2026, 11, 5)) == expected
    assert weekend_dates(date(2026, 11, 6))[0] == date(2026, 11, 6)


def test_day_status_without_a_coupon():
    assert day_status(None, date(2026, 11, 1), today=date(2026, 10, 31)) == "upcoming"
    assert day_status(None, date(2026, 10, 30), today=date(2026, 10, 31)) == "none"
    assert day_status("won", date(2026, 10, 30), today=date(2026, 10, 31)) == "won"


def test_weekend_status():
    assert weekend_status(["won", "pending", "upcoming"]) == "on_track"
    assert weekend_status(["pending", "upcoming", "upcoming"]) == "pending"
    assert weekend_status(["won", "lost", "upcoming"]) == "lost"
    assert weekend_status(["won", "won", "won"]) == "won"
    assert weekend_status(["won", "none", "won"]) == "won"          # a day without enough matches is skipped
    assert weekend_status(["none", "none", "none"]) == "none"
    assert weekend_status(["void", "void", "void"]) == "void"


def test_a_day_needs_three_different_matches():
    assert build_weekend_day_ticket([]) is None
    assert build_weekend_day_ticket([_prediction(1, "Man City", "Liverpool")]) is None


def _opt(fid, market, p, hour=15):
    from datetime import datetime
    from src.services.ticket_generator import _BetOption
    return _BetOption(fid, f"Home {fid} vs Away {fid}", "Premier League", datetime(2026, 10, 31, hour),
                      market, market, p, round(1 / p, 2))


def test_day_ticket_rules(monkeypatch):
    from src.services import ticket_generator as tg
    options = [
        _opt(1, "home_win", 0.95), _opt(1, "dc_1x", 0.88),          # 95% is too obvious: the 88% leg is kept
        _opt(2, "over_1_5", 0.81, hour=13),
        _opt(3, "btts_yes", 0.66, hour=20),
        _opt(4, "dc_x2", 0.84), _opt(5, "dc_12", 0.83),              # a 3rd double chance would exceed 2 per market
        _opt(6, "home_win", 0.55),                                   # under 60%
        _opt(7, "home_comeback", 0.90),                              # never in a coupon
    ]
    monkeypatch.setattr(tg, "_flatten", lambda _predictions: options)
    ticket = build_weekend_day_ticket(["unused"])
    assert ticket is not None and ticket.tier == WEEKEND_TIER
    assert [leg.fixture_id for leg in ticket.legs] == [2, 1, 4]       # 3 matches, ordered by kick-off
    assert [leg.market for leg in ticket.legs] == ["over_1_5", "dc_1x", "dc_x2"]
    for leg in ticket.legs:
        assert WEEKEND_MIN_PROBABILITY <= leg.probability <= WEEKEND_MAX_PROBABILITY
    assert ticket.combined_probability == round(0.81 * 0.88 * 0.84, 4)


def test_day_ticket_needs_three_qualifying_matches(monkeypatch):
    from src.services import ticket_generator as tg
    monkeypatch.setattr(tg, "_flatten", lambda _p: [_opt(1, "dc_1x", 0.8), _opt(2, "over_1_5", 0.7), _opt(3, "home_win", 0.5)])
    assert build_weekend_day_ticket(["unused"]) is None


# ── Real Postgres: the weekend view reads and grades the stored days ──────────

import os  # noqa: E402
from datetime import datetime, timedelta, timezone  # noqa: E402

import pytest  # noqa: E402
import pytest_asyncio  # noqa: E402

from src.config import database  # noqa: E402
from src.models.prediction import Ticket, TicketLeg  # noqa: E402
from src.services import ticket_record  # noqa: E402

DB_URL = os.environ.get("TEST_DATABASE_URL")
needs_db = pytest.mark.skipif(not DB_URL, reason="TEST_DATABASE_URL not set")


@pytest_asyncio.fixture
async def db():
    import asyncpg

    pool = await asyncpg.create_pool(DB_URL, min_size=1, max_size=3)
    async with pool.acquire() as conn:
        await conn.execute(
            "DROP TABLE IF EXISTS ticket_ledger; DROP TABLE IF EXISTS user_picks; DROP TABLE IF EXISTS user_coupons; "
            "DROP TABLE IF EXISTS prediction_ledger CASCADE; DROP TABLE IF EXISTS prediction_schema_migrations"
        )
        await database.run_migrations(conn)
    database.set_pool(pool)
    yield pool
    database.set_pool(None)
    await pool.close()


def _ticket(day: date, fids: list[int], kickoff: datetime) -> Ticket:
    legs = [TicketLeg(fixture_id=f, match=f"M{f}", league="L", kickoff=kickoff, market="home_win",
                      selection="Home", probability=0.7, odds=1.5) for f in fids]
    return Ticket(id=str(day), tier=WEEKEND_TIER, name="Weekend ticket", emoji="🗓️", description="",
                  legs=legs, combined_odds=3.38, combined_probability=0.343,
                  potential_return_per_unit=3.38, confidence="low")


@needs_db
@pytest.mark.asyncio
async def test_weekend_view_follows_each_day(db):
    friday = date(2026, 10, 30)
    past = datetime(2026, 10, 30, 18, tzinfo=timezone.utc)
    future = datetime.now(timezone.utc) + timedelta(days=30)
    async with db.acquire() as conn:
        # Friday: frozen (kicked off) and fully played; Saturday: still open.
        await conn.execute(
            "INSERT INTO ticket_ledger (ticket_date, tier, ticket, first_kickoff) VALUES ($1, $2, $3::jsonb, $4)",
            friday, WEEKEND_TIER, _ticket(friday, [1, 2, 3], past).model_dump_json(), past)
        await conn.execute(
            "INSERT INTO ticket_ledger (ticket_date, tier, ticket, first_kickoff) VALUES ($1, $2, $3::jsonb, $4)",
            friday + timedelta(days=1), WEEKEND_TIER,
            _ticket(friday + timedelta(days=1), [4, 5, 6], future).model_dump_json(), future)
        for fid in (1, 2, 3):
            await conn.execute(
                "INSERT INTO prediction_ledger (fixture_id, league_id, home_team, away_team, kickoff, predicted, "
                "confidence, home_win_prob, draw_prob, away_win_prob, model_version, actual, home_goals, away_goals, "
                "is_correct, brier, graded_at) "
                "VALUES ($1, 39, 'H', 'A', $2, 'HOME_WIN', 'medium', 0.7, 0.2, 0.1, 'v1', 'HOME_WIN', 2, 0, true, 0.1, now())",
                fid, past)

    await ticket_record.grade_open_tickets()
    view = await ticket_record.weekend_view(date(2026, 10, 31))

    assert view["weekend_start"] == "2026-10-30" and view["weekend_end"] == "2026-11-01"
    assert [d["status"] for d in view["days"]] == ["won", "pending", "upcoming"]
    assert view["status"] == "on_track"
    assert view["legs_total"] == 6 and view["legs_won"] == 3
    assert all(leg["result"] == "won" for leg in view["days"][0]["ticket"]["legs"])
    # The weekend rows never show up in the daily coupons' results.
    results = await ticket_record.recent_ticket_results(30)
    assert all(r["ticket"]["tier"] != WEEKEND_TIER for r in results)


def test_free_viewers_see_progress_but_not_the_matches():
    from src.services.entitlements import limit_weekend
    view = {
        "weekend_start": "2026-10-30", "weekend_end": "2026-11-01", "status": "on_track",
        "legs_total": 3, "legs_won": 2, "combined_probability": 0.3,
        "days": [
            {"date": "2026-10-30", "status": "pending", "ticket": {"id": "a", "legs": [
                {"fixture_id": 1, "match": "A vs B", "selection": "A", "result": "won"},
                {"fixture_id": 2, "match": "C vs D", "selection": "Over 1.5", "result": "won"},
                {"fixture_id": 3, "match": "E vs F", "selection": "Draw", "result": "pending"}]}},
            {"date": "2026-10-31", "status": "upcoming", "ticket": None},
        ],
    }
    free, limited = limit_weekend(view, "free")
    assert limited is True
    assert free["days"][0]["ticket"] == {"id": "a", "legs": [], "leg_count": 3, "legs_won": 2}
    assert free["days"][1]["ticket"] is None
    assert free["status"] == "on_track" and free["legs_won"] == 2
    assert "A vs B" not in str(free)
    vip, limited = limit_weekend(view, "vip")
    assert limited is False and vip["days"][0]["ticket"]["legs"][0]["match"] == "A vs B"


def test_settled_days_are_shown_to_everyone():
    from src.services.entitlements import limit_weekend
    legs = [{"fixture_id": 1, "match": "A vs B", "selection": "A", "result": "won"}]
    view = {"weekend_start": "2026-10-30", "weekend_end": "2026-11-01", "status": "on_track",
            "legs_total": 2, "legs_won": 1, "combined_probability": 0.5,
            "days": [{"date": "2026-10-30", "status": "won", "ticket": {"id": "a", "legs": legs}},
                     {"date": "2026-10-31", "status": "pending", "ticket": {"id": "b", "legs": [
                         {"fixture_id": 2, "match": "C vs D", "selection": "D", "result": "pending"}]}}]}
    free, limited = limit_weekend(view, "free")
    assert limited is True
    assert free["days"][0]["ticket"]["legs"][0]["match"] == "A vs B"   # Friday is over: shown
    assert free["days"][1]["ticket"]["legs"] == []                     # Saturday still to play: hidden
    assert "C vs D" not in str(free)
