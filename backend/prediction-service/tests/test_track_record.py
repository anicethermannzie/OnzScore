"""
Tests for the prediction track record (services/track_record.py).

Pure settlement/scoring rules run everywhere. The ledger SQL runs against a
real PostgreSQL when TEST_DATABASE_URL is set (e.g. postgresql://u:p@localhost/db)
and is skipped otherwise — SQL integrity rules are not worth mocking.
"""

import os
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from fastapi.testclient import TestClient

from src.config import database
from src.main import app
from src.models.prediction import PredictionResult
from src.services import track_record
from src.services.match_data_service import MatchServiceError
from src.services.track_record import (
    brier_score,
    outcome_from_score,
    record_prediction,
    settle_fixture,
)

NOW = datetime(2026, 10, 14, 18, 0, tzinfo=timezone.utc)


def _fx(status, *, fulltime=(None, None), goals=(None, None), date=None):
    return {
        "fixture": {"status": {"short": status}, "date": date},
        "goals": {"home": goals[0], "away": goals[1]},
        "score": {"fulltime": {"home": fulltime[0], "away": fulltime[1]}},
    }


def _result(fixture_id=1, prediction="HOME_WIN", probs=(0.6, 0.25, 0.15), confidence="high"):
    return PredictionResult(
        fixture_id=fixture_id, home_team="Home FC", away_team="Away FC",
        home_team_id=10, away_team_id=20, league_id=39, season=2026,
        home_win=probs[0], draw=probs[1], away_win=probs[2],
        prediction=prediction, confidence=confidence,
    )


# ── Pure rules ───────────────────────────────────────────────────────────────

def test_outcome_from_score():
    assert outcome_from_score(2, 1) == "HOME_WIN"
    assert outcome_from_score(0, 0) == "DRAW"
    assert outcome_from_score(1, 3) == "AWAY_WIN"


def test_brier_score_bounds():
    assert brier_score(1, 0, 0, "HOME_WIN") == 0
    assert brier_score(0, 0, 1, "HOME_WIN") == 2
    assert round(brier_score(1 / 3, 1 / 3, 1 / 3, "DRAW"), 3) == 0.667


def test_full_time_settles_on_fulltime_score():
    s = settle_fixture(_fx("FT", fulltime=(2, 2), goals=(2, 2)), NOW - timedelta(hours=3), NOW)
    assert (s.kind, s.actual, s.home_goals, s.away_goals) == ("final", "DRAW", 2, 2)


def test_extra_time_win_is_a_draw_after_90_minutes():
    # 1-1 after 90', 2-1 after extra time: the 1X2 market settles as a draw.
    s = settle_fixture(_fx("AET", fulltime=(1, 1), goals=(2, 1)), NOW - timedelta(hours=3), NOW)
    assert s.actual == "DRAW"


def test_penalties_settle_on_90_minutes():
    s = settle_fixture(_fx("PEN", fulltime=(0, 0), goals=(0, 0)), NOW - timedelta(hours=3), NOW)
    assert s.actual == "DRAW"


def test_ft_without_fulltime_falls_back_to_goals():
    s = settle_fixture(_fx("FT", goals=(0, 1)), NOW - timedelta(hours=3), NOW)
    assert s.actual == "AWAY_WIN"


def test_finished_without_any_score_stays_pending():
    assert settle_fixture(_fx("FT"), NOW - timedelta(hours=3), NOW).kind == "pending"


@pytest.mark.parametrize("status,reason", [("CANC", "cancelled"), ("ABD", "abandoned"), ("AWD", "awarded")])
def test_cancelled_abandoned_awarded_are_voided(status, reason):
    s = settle_fixture(_fx(status), NOW - timedelta(hours=3), NOW)
    assert (s.kind, s.void_reason) == ("void", reason)


def test_postponed_and_rescheduled_stays_pending_on_new_date():
    new_date = (NOW + timedelta(days=7)).isoformat()
    s = settle_fixture(_fx("PST", date=new_date), NOW - timedelta(hours=3), NOW)
    assert s.kind == "pending"
    assert s.new_kickoff == NOW + timedelta(days=7)


def test_postponed_without_new_date_is_voided_after_grace():
    s = settle_fixture(_fx("PST"), NOW - timedelta(days=5), NOW)
    assert (s.kind, s.void_reason) == ("void", "postponed")


def test_stuck_in_play_is_voided_as_unresolved_after_grace():
    assert settle_fixture(_fx("2H"), NOW - timedelta(hours=3), NOW).kind == "pending"
    s = settle_fixture(_fx("2H"), NOW - timedelta(days=5), NOW)
    assert (s.kind, s.void_reason) == ("void", "unresolved")


# ── Recording guards (no database needed) ────────────────────────────────────

class _Pool:
    def __init__(self):
        self.execute = AsyncMock(return_value="INSERT 0 1")


@pytest.fixture
def fake_pool():
    pool = _Pool()
    database.set_pool(pool)
    yield pool
    database.set_pool(None)


@pytest.mark.asyncio
async def test_record_skips_when_ledger_disabled():
    database.set_pool(None)
    assert await record_prediction(_result(), kickoff=NOW + timedelta(hours=1), status="NS", now=NOW) is False


@pytest.mark.asyncio
async def test_record_writes_a_future_not_started_fixture(fake_pool):
    ok = await record_prediction(
        _result(), kickoff=NOW + timedelta(hours=1), status="NS", league_name="Premier League", now=NOW
    )
    assert ok is True
    args = fake_pool.execute.await_args.args
    assert args[1:4] == (1, 39, "Premier League")
    assert args[7:9] == ("HOME_WIN", "high")


@pytest.mark.parametrize("status,delta", [("1H", 1), ("FT", 1), ("NS", -1), ("NS", 0)])
@pytest.mark.asyncio
async def test_record_refuses_started_or_past_fixtures(fake_pool, status, delta):
    ok = await record_prediction(_result(), kickoff=NOW + timedelta(minutes=delta), status=status, now=NOW)
    assert ok is False
    fake_pool.execute.assert_not_awaited()


@pytest.mark.asyncio
async def test_record_never_raises_on_database_error(fake_pool):
    fake_pool.execute.side_effect = RuntimeError("db down")
    assert await record_prediction(_result(), kickoff=NOW + timedelta(hours=1), status="NS", now=NOW) is False


@pytest.mark.asyncio
async def test_prediction_pipeline_records_with_fixture_status():
    from src.services import prediction_service

    fixture = {
        "fixture": {"id": 1, "date": "2099-01-01T15:00:00+00:00", "status": {"short": "NS"}},
        "teams": {"home": {"id": 10, "name": "Home FC"}, "away": {"id": 20, "name": "Away FC"}},
        "league": {"id": 39, "name": "Premier League", "season": 2026},
    }
    svc = AsyncMock()
    svc.get_fixture.return_value = {"response": [fixture]}
    svc.get_team_stats.return_value = {"response": {}}
    svc.get_h2h.return_value = {"response": []}
    svc.get_match_odds.return_value = {"response": []}

    with patch.object(prediction_service, "record_prediction", new_callable=AsyncMock) as rec:
        result = await prediction_service._build_prediction(1, svc)

    rec.assert_awaited_once()
    assert rec.await_args.args[0] is result
    assert rec.await_args.kwargs["status"] == "NS"
    assert rec.await_args.kwargs["league_name"] == "Premier League"


# ── Route ────────────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    with patch("src.main.init_redis", new_callable=AsyncMock), \
         patch("src.main.close_redis", new_callable=AsyncMock), \
         patch("src.main.init_database", new_callable=AsyncMock, return_value=None):
        with TestClient(app) as c:
            yield c


def test_track_record_route_is_503_without_ledger(client):
    database.set_pool(None)
    with patch.object(track_record, "_read_cache", new_callable=AsyncMock, return_value=None):
        response = client.get("/predictions/track-record")
    assert response.status_code == 503


def test_track_record_route_is_not_shadowed_by_fixture_id(client):
    # /{fixture_id} requires an int; "track-record" must hit its own route,
    # never a 422 from the fixture route.
    database.set_pool(None)
    with patch.object(track_record, "_read_cache", new_callable=AsyncMock, return_value=None):
        response = client.get("/predictions/track-record")
    assert response.status_code != 422


# ── Ledger SQL against a real PostgreSQL ─────────────────────────────────────

DB_URL = os.environ.get("TEST_DATABASE_URL")
needs_db = pytest.mark.skipif(not DB_URL, reason="TEST_DATABASE_URL not set")


@pytest_asyncio.fixture
async def ledger():
    import asyncpg

    pool = await asyncpg.create_pool(DB_URL, min_size=1, max_size=3)
    async with pool.acquire() as conn:
        await conn.execute(
            "DROP TABLE IF EXISTS user_picks; DROP TABLE IF EXISTS user_coupons; DROP TABLE IF EXISTS prediction_ledger; "
            "DROP TABLE IF EXISTS prediction_schema_migrations"
        )
        await database.run_migrations(conn)
    database.set_pool(pool)
    with patch.object(track_record, "_invalidate_cache", new_callable=AsyncMock):
        yield pool
    database.set_pool(None)
    await pool.close()


async def _insert_past(pool, fixture_id, kickoff, predicted="HOME_WIN", probs=(0.6, 0.25, 0.15),
                       confidence="high", league=(39, "Premier League")):
    """Seed a row as if it had been recorded before a kick-off now in the past."""
    await pool.execute(
        """INSERT INTO prediction_ledger (fixture_id, league_id, league_name, home_team, away_team,
               kickoff, predicted, confidence, home_win_prob, draw_prob, away_win_prob, model_version)
           VALUES ($1,$2,$3,'Home FC','Away FC',$4,$5,$6,$7,$8,$9,'v1')""",
        fixture_id, league[0], league[1], kickoff, predicted, confidence, *probs,
    )


@needs_db
@pytest.mark.asyncio
async def test_migrations_are_idempotent(ledger):
    async with ledger.acquire() as conn:
        assert await database.run_migrations(conn) == []


@needs_db
@pytest.mark.asyncio
async def test_db_refuses_to_record_past_kickoff_even_if_caller_is_wrong(ledger):
    # Python clock says "future", database clock says "past": SQL guard wins.
    past = datetime.now(timezone.utc) - timedelta(minutes=5)
    ok = await record_prediction(_result(), kickoff=past, status="NS", now=past - timedelta(hours=1))
    assert ok is False
    assert await ledger.fetchval("SELECT count(*) FROM prediction_ledger") == 0


@needs_db
@pytest.mark.asyncio
async def test_pending_prediction_refreshes_until_kickoff(ledger):
    kickoff = datetime.now(timezone.utc) + timedelta(hours=2)
    assert await record_prediction(_result(), kickoff=kickoff, status="NS")
    assert await record_prediction(_result(prediction="DRAW", probs=(0.3, 0.4, 0.3)), kickoff=kickoff, status="NS")
    row = await ledger.fetchrow("SELECT predicted, draw_prob FROM prediction_ledger WHERE fixture_id = 1")
    assert row["predicted"] == "DRAW"


@needs_db
@pytest.mark.asyncio
async def test_started_match_prediction_cannot_be_changed(ledger):
    await _insert_past(ledger, 1, datetime.now(timezone.utc) - timedelta(minutes=10))
    # A caller with a skewed clock tries to overwrite after kick-off.
    ok = await record_prediction(
        _result(prediction="AWAY_WIN", probs=(0.1, 0.2, 0.7)),
        kickoff=datetime.now(timezone.utc) + timedelta(hours=1), status="NS",
    )
    assert ok is False
    assert await ledger.fetchval("SELECT predicted FROM prediction_ledger WHERE fixture_id = 1") == "HOME_WIN"


@needs_db
@pytest.mark.asyncio
async def test_grading_settles_voids_and_reschedules(ledger):
    now = datetime.now(timezone.utc)
    old = now - timedelta(hours=4)
    await _insert_past(ledger, 1, old)                                    # home win → correct
    await _insert_past(ledger, 2, old, predicted="AWAY_WIN", probs=(0.2, 0.2, 0.6))  # draw → wrong
    await _insert_past(ledger, 3, old)                                    # cancelled → void
    await _insert_past(ledger, 4, old)                                    # postponed → new date
    await _insert_past(ledger, 5, old)                                    # lookup fails → retried later
    await _insert_past(ledger, 6, now - timedelta(minutes=30))            # too recent → untouched

    new_date = now + timedelta(days=3)
    responses = {
        1: _fx("FT", fulltime=(2, 0), goals=(2, 0)),
        2: _fx("AET", fulltime=(1, 1), goals=(1, 2)),
        3: _fx("CANC"),
        4: _fx("PST", date=new_date.isoformat()),
    }
    svc = AsyncMock()

    async def get_fixture(fixture_id):
        if fixture_id == 5:
            raise MatchServiceError("down")
        return {"response": [responses[fixture_id]]}

    svc.get_fixture.side_effect = get_fixture
    counts = await track_record.grade_open_predictions(svc)
    assert counts == {"graded": 2, "voided": 1, "rescheduled": 1, "pending": 0, "errors": 1}
    assert [c.args[0] for c in svc.get_fixture.await_args_list] == [1, 2, 3, 4, 5]

    rows = {r["fixture_id"]: r for r in await ledger.fetch("SELECT * FROM prediction_ledger")}
    assert rows[1]["is_correct"] is True and rows[1]["actual"] == "HOME_WIN"
    assert rows[2]["is_correct"] is False and rows[2]["actual"] == "DRAW"
    assert round(rows[2]["brier"], 3) == round(0.2**2 + 0.8**2 + 0.6**2, 3)
    assert rows[3]["void_reason"] == "cancelled"
    assert rows[4]["graded_at"] is None and abs(rows[4]["kickoff"] - new_date) < timedelta(seconds=1)
    assert rows[5]["graded_at"] is None and rows[6]["graded_at"] is None

    # A graded row is final: a second pass changes nothing.
    responses[1] = _fx("FT", fulltime=(0, 3))
    await track_record.grade_open_predictions(svc)
    assert await ledger.fetchval("SELECT actual FROM prediction_ledger WHERE fixture_id = 1") == "HOME_WIN"


@needs_db
@pytest.mark.asyncio
async def test_track_record_report(ledger):
    now = datetime.now(timezone.utc)
    # 6 graded high-confidence picks in one league: 4 correct.
    for i in range(6):
        await _insert_past(ledger, 100 + i, now - timedelta(days=2, hours=i))
        actual, correct = ("HOME_WIN", True) if i < 4 else ("AWAY_WIN", False)
        await ledger.execute(
            """UPDATE prediction_ledger SET actual=$2, home_goals=1, away_goals=0, is_correct=$3,
                   brier=0.3, graded_at=now() WHERE fixture_id=$1""",
            100 + i, actual, correct,
        )
    await _insert_past(ledger, 200, now + timedelta(hours=3) - timedelta(days=1))  # pending
    await ledger.execute(
        "UPDATE prediction_ledger SET voided_at=now(), void_reason='cancelled' WHERE fixture_id=200"
    )
    await _insert_past(ledger, 201, now - timedelta(hours=1))  # pending

    report = await track_record.build_track_record()
    assert report.overall.graded == 6 and report.overall.correct == 4
    assert report.overall.accuracy == round(4 / 6, 4)
    assert report.overall.pending == 1 and report.overall.voided == 1
    assert report.overall.home_baseline == round(4 / 6, 4)
    assert report.last_30_days.graded == 6
    assert [c.confidence for c in report.by_confidence] == ["high"]
    assert report.by_confidence[0].avg_predicted_prob == pytest.approx(0.6, abs=1e-4)
    # Calibration: all six were "60%" picks; 4 of 6 came in.
    band = next(b for b in report.calibration if b.low == 0.6)
    assert (band.graded, band.correct, band.hit_rate) == (6, 4, round(4 / 6, 4))
    assert sum(b.graded for b in report.calibration) == 6
    assert report.by_league[0].league_name == "Premier League"
    assert len(report.recent) == 7  # 6 graded + 1 voided, pending excluded
    assert any(r.void_reason == "cancelled" for r in report.recent)


@needs_db
@pytest.mark.asyncio
async def test_empty_ledger_reports_no_accuracy_rather_than_zero(ledger):
    report = await track_record.build_track_record()
    assert report.overall.graded == 0
    assert report.overall.accuracy is None
    assert report.by_league == [] and report.recent == []
