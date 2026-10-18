"""Tests for the free pick of the day (services/free_pick.py)."""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from src.main import app
from src.middleware.auth import ANONYMOUS, Viewer, get_viewer
from src.models.prediction import PredictionResult
from src.services import free_pick
from src.services.free_pick import choose_free_pick, eligible_fixtures, rank, read_free_pick, viewer_for_fixture

NOW = datetime(2026, 10, 14, 12, 0, tzinfo=timezone.utc)


class FakeRedis:
    def __init__(self):
        self.data: dict[str, str] = {}

    async def get(self, key):
        return self.data.get(key)

    async def set(self, key, value, ex=None, nx=False):
        if nx and key in self.data:
            return None
        self.data[key] = value
        return True


@pytest.fixture
def redis():
    fake = FakeRedis()
    with patch.object(free_pick, "get_redis", return_value=fake):
        yield fake


def _fx(fid, status="NS", kickoff=NOW + timedelta(hours=3), league="Premier League"):
    return {"fixture": {"id": fid, "date": kickoff.isoformat(), "status": {"short": status}},
            "league": {"id": 39, "name": league}}


def _pred(fid, confidence="medium", home=0.5, draw=0.3, away=0.2):
    top = max((home, "HOME_WIN"), (draw, "DRAW"), (away, "AWAY_WIN"))[1]
    return PredictionResult(fixture_id=fid, home_team=f"H{fid}", away_team=f"A{fid}", home_team_id=1,
                            away_team_id=2, league_id=39, season=2026, home_win=home, draw=draw,
                            away_win=away, prediction=top, confidence=confidence)


def test_rank_prefers_confidence_then_probability():
    assert rank(_pred(1, "high", 0.5)) > rank(_pred(2, "medium", 0.9, 0.05, 0.05))
    assert rank(_pred(1, "high", 0.7, 0.2, 0.1)) > rank(_pred(2, "high", 0.6, 0.2, 0.2))


def test_only_not_started_fixtures_with_lead_time_are_eligible():
    fixtures = [_fx(1), _fx(2, status="1H"), _fx(3, kickoff=NOW + timedelta(minutes=10)), _fx(4, status="FT")]
    assert [f["fixture"]["id"] for f in eligible_fixtures(fixtures, NOW)] == [1]


def _patch_pipeline(fixtures, predictions):
    async def gather(fxs, builder):
        ids = {f["fixture"]["id"] for f in fxs}
        return [p for p in predictions if p.fixture_id in ids]
    return (
        patch.object(free_pick.match_data_service, "get_fixtures_by_date",
                     new=AsyncMock(return_value={"club": fixtures, "international": []})),
        patch("src.services.prediction_service._gather_predictions", new=gather),
    )


@pytest.mark.asyncio
async def test_chooses_best_eligible_and_keeps_it_for_the_day(redis):
    fixtures = [_fx(1), _fx(2), _fx(3, status="1H")]
    preds = [_pred(1, "medium", 0.8, 0.1, 0.1), _pred(2, "high", 0.55, 0.25, 0.2), _pred(3, "high", 0.9, 0.05, 0.05)]
    a, b = _patch_pipeline(fixtures, preds)
    with a, b:
        pick = await choose_free_pick(NOW)
    assert pick.fixture_id == 2  # 3 is already in play
    assert pick.league_name == "Premier League"

    # Later the same day the predictions changed — the pick does not.
    a, b = _patch_pipeline(fixtures, [_pred(1, "high", 0.9, 0.05, 0.05)])
    with a, b:
        again = await choose_free_pick(NOW + timedelta(hours=1))
    assert again.fixture_id == 2
    assert (await read_free_pick("2026-10-14")).fixture_id == 2


@pytest.mark.asyncio
async def test_no_eligible_fixture_means_no_pick(redis):
    a, b = _patch_pipeline([_fx(1, status="FT")], [_pred(1)])
    with a, b:
        assert await choose_free_pick(NOW) is None
    assert redis.data["free-pick:2026-10-14"] == "none"


@pytest.mark.asyncio
async def test_viewer_is_flagged_only_on_the_free_pick(redis):
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    redis.data[f"free-pick:{today}"] = free_pick.FreePick(
        date=today, fixture_id=42, home_team="H", away_team="A", league_name="L", chosen_at=NOW,
    ).model_dump_json()
    on_pick = await viewer_for_fixture(42, ANONYMOUS)
    assert on_pick.plan == "free" and on_pick.free_pick  # a taste, not VIP
    assert not (await viewer_for_fixture(43, ANONYMOUS)).free_pick
    vip = Viewer(user_id=1, plan="vip", authenticated=True)
    assert await viewer_for_fixture(43, vip) is vip


def test_free_pick_unlocks_factors_on_the_fixture_route(redis):
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    redis.data[f"free-pick:{today}"] = free_pick.FreePick(
        date=today, fixture_id=42, home_team="H", away_team="A", league_name="L", chosen_at=NOW,
    ).model_dump_json()
    full = _pred(42).model_copy(update={"factors": {
        "home_form_score": 0.5, "away_form_score": 0.5, "home_h2h_score": 0.5, "away_h2h_score": 0.5,
        "home_expected_goals": 1.2, "away_expected_goals": 1.0, "home_home_win_rate": 0.5,
        "away_away_win_rate": 0.4}})
    app.dependency_overrides[get_viewer] = lambda: ANONYMOUS
    try:
        with patch("src.main.init_redis", new_callable=AsyncMock), \
             patch("src.main.close_redis", new_callable=AsyncMock), \
             patch("src.main.init_database", new_callable=AsyncMock, return_value=None), \
             patch("src.routers.prediction_router.predict_fixture", new=AsyncMock(return_value=full)):
            with TestClient(app) as client:
                unlocked = client.get("/predictions/42").json()
                locked = client.get("/predictions/43").json()
    finally:
        app.dependency_overrides.clear()
    assert unlocked["plan"] == "free" and not unlocked["limited"] and unlocked["data"]["factors"] is not None
    assert locked["plan"] == "free" and locked["data"]["factors"] is None


@pytest.mark.asyncio
async def test_recent_results_show_wins_and_losses_from_the_ledger(redis):
    from src.services.free_pick import recent_results

    def store(day_offset, fid):
        date = (NOW - timedelta(days=day_offset)).strftime("%Y-%m-%d")
        redis.data[f"free-pick:{date}"] = free_pick.FreePick(
            date=date, fixture_id=fid, home_team=f"H{fid}", away_team=f"A{fid}", league_name="L", chosen_at=NOW,
        ).model_dump_json()

    async def mget(keys):
        return [redis.data.get(k) for k in keys]
    redis.mget = mget
    store(0, 10)  # today: not history
    store(1, 11)
    store(2, 12)
    store(3, 13)  # never recorded in the ledger: left out
    redis.data[f"free-pick:{(NOW - timedelta(days=4)).strftime('%Y-%m-%d')}"] = "none"

    class Pool:
        async def fetch(self, sql, ids):
            assert sorted(ids) == [11, 12, 13]
            return [
                {"fixture_id": 11, "predicted": "HOME_WIN", "is_correct": True, "home_goals": 2, "away_goals": 0, "voided_at": None},
                {"fixture_id": 12, "predicted": "DRAW", "is_correct": False, "home_goals": 1, "away_goals": 3, "voided_at": None},
            ]

    with patch.object(free_pick, "get_pool", return_value=Pool()):
        results = await recent_results(now=NOW)
    assert [(r.fixture_id, r.outcome) for r in results] == [(11, "won"), (12, "lost")]
    assert (results[1].home_goals, results[1].away_goals) == (1, 3)
