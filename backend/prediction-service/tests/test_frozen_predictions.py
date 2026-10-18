"""After kick-off the published prediction is served frozen, never recomputed."""

import os
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio

from src.config import database
from src.models.prediction import (
    FullPredictionResult, HandicapPrediction, MarketsResult, MatchWinnerPrediction, PredictionResult,
)
from src.services import prediction_service, track_record
from src.services.track_record import read_frozen, record_prediction


def _base(probs=(0.6, 0.25, 0.15), pick="HOME_WIN") -> PredictionResult:
    return PredictionResult(fixture_id=7, home_team="H", away_team="A", home_team_id=1, away_team_id=2,
                            league_id=39, season=2026, home_win=probs[0], draw=probs[1], away_win=probs[2],
                            prediction=pick, confidence="high")


def _full(probs=(0.6, 0.25, 0.15), pick="HOME_WIN") -> FullPredictionResult:
    return FullPredictionResult(
        **_base(probs, pick).model_dump(),
        markets=MarketsResult(**{"1x2": MatchWinnerPrediction(home_win=probs[0], draw=probs[1], away_win=probs[2])},
                              handicap=HandicapPrediction(home_minus_1=0.4, tie_minus_1=0.3, away_plus_1=0.3,
                                                          home_minus_2=0.2, tie_minus_2=0.3, away_plus_2=0.5,
                                                          home_minus_3=0.1, tie_minus_3=0.2, away_plus_3=0.7)),
    )


class _Svc:
    def __init__(self, status):
        self.status = status
        self.get_team_stats = AsyncMock(return_value={"response": {}})
        self.get_h2h = AsyncMock(return_value={"response": []})
        self.get_match_odds = AsyncMock(return_value={"response": []})

    async def get_fixture(self, fixture_id):
        return {"response": [{
            "fixture": {"id": fixture_id, "date": "2026-10-14T19:00:00+00:00", "status": {"short": self.status}},
            "teams": {"home": {"id": 1, "name": "H"}, "away": {"id": 2, "name": "A"}},
            "league": {"id": 39, "name": "Premier League", "season": 2026},
        }]}


@pytest.mark.asyncio
async def test_finished_match_serves_the_pre_kickoff_prediction_without_recomputing():
    svc = _Svc("FT")
    with patch.object(prediction_service, "read_frozen", new=AsyncMock(return_value=_base())):
        result = await prediction_service._build_prediction(7, svc)
    assert result.locked is True and result.prediction == "HOME_WIN"
    svc.get_team_stats.assert_not_awaited()  # no post-match data was even fetched


@pytest.mark.asyncio
async def test_started_match_never_shown_before_is_flagged_after_kickoff():
    svc = _Svc("2H")
    with patch.object(prediction_service, "read_frozen", new=AsyncMock(return_value=None)), \
         patch.object(prediction_service, "_record", new=AsyncMock()):
        result = await prediction_service._build_prediction(7, svc)
    assert result.after_kickoff is True and result.locked is False


@pytest.mark.asyncio
async def test_not_started_match_is_computed_normally():
    svc = _Svc("NS")
    frozen = AsyncMock(return_value=_base())
    with patch.object(prediction_service, "read_frozen", new=frozen), \
         patch.object(prediction_service, "_record", new=AsyncMock()):
        result = await prediction_service._build_prediction(7, svc)
    frozen.assert_not_awaited()
    assert result.locked is False and result.after_kickoff is False


@pytest.mark.asyncio
async def test_full_view_keeps_the_published_1x2_when_only_that_was_frozen():
    svc = _Svc("FT")

    async def frozen(fixture_id, *, full):
        return None if full else _base((0.2, 0.3, 0.5), "AWAY_WIN")

    with patch.object(prediction_service, "read_frozen", new=frozen), \
         patch.object(prediction_service, "_record", new=AsyncMock()):
        result = await prediction_service._build_full_prediction(7, svc)
    assert result.after_kickoff is True
    assert (result.prediction, result.away_win) == ("AWAY_WIN", 0.5)
    assert result.markets.one_x_two.away_win == 0.5


# ── Real PostgreSQL ───────────────────────────────────────────────────────────

DB_URL = os.environ.get("TEST_DATABASE_URL")
needs_db = pytest.mark.skipif(not DB_URL, reason="TEST_DATABASE_URL not set")


@pytest_asyncio.fixture
async def ledger():
    import asyncpg

    pool = await asyncpg.create_pool(DB_URL, min_size=1, max_size=3)
    async with pool.acquire() as conn:
        await conn.execute("DROP TABLE IF EXISTS user_picks; DROP TABLE IF EXISTS user_coupons; DROP TABLE IF EXISTS prediction_ledger; "
                           "DROP TABLE IF EXISTS prediction_schema_migrations")
        await database.run_migrations(conn)
    database.set_pool(pool)
    with patch.object(track_record, "_invalidate_cache", new_callable=AsyncMock):
        yield pool
    database.set_pool(None)
    await pool.close()


@needs_db
@pytest.mark.asyncio
async def test_snapshots_round_trip_and_1x2_refresh_keeps_markets(ledger):
    kickoff = datetime.now(timezone.utc) + timedelta(hours=2)
    assert await record_prediction(_full(), kickoff=kickoff, status="NS")
    assert await record_prediction(_base((0.5, 0.3, 0.2)), kickoff=kickoff, status="NS")
    full = await read_frozen(7, full=True)
    base = await read_frozen(7, full=False)
    assert isinstance(full, FullPredictionResult) and full.markets.handicap is not None
    assert base.home_win == 0.5
    # After kick-off nothing can overwrite it.
    await ledger.execute("UPDATE prediction_ledger SET kickoff = now() - interval '1 minute'")
    assert not await record_prediction(_base((0.1, 0.1, 0.8), "AWAY_WIN"), kickoff=kickoff, status="NS")
    assert (await read_frozen(7, full=False)).home_win == 0.5
