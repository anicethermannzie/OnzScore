import os
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException
from redis.asyncio import Redis

from src.services import usage_limits as limits
from src.services import prediction_service
from src.models.prediction import PredictionResult


@pytest.fixture(autouse=True)
def clear_actor():
    token = limits.actor.set(None)
    yield
    limits.actor.reset(token)


@pytest.mark.asyncio
async def test_cached_predictions_do_not_charge_compute():
    limits.set_actor(7, "free", "127.0.0.1")
    cached = PredictionResult(fixture_id=42, home_team="H", away_team="A", home_team_id=1, away_team_id=2,
                              league_id=5, season=2026, home_win=.5, draw=.3, away_win=.2,
                              prediction="HOME_WIN", confidence="medium")
    with patch.object(prediction_service, "_read_cache", new=AsyncMock(return_value=cached)), \
         patch.object(limits, "get_redis") as redis:
        assert (await prediction_service.predict_fixture(42)).fixture_id == cached.fixture_id
    redis.assert_not_called()


@pytest.mark.asyncio
async def test_limit_and_redis_failure_prevent_new_paid_work():
    limits.set_actor(7, "free", "127.0.0.1")
    redis = AsyncMock()
    redis.eval.return_value = 86400
    with patch.object(limits, "get_redis", return_value=redis):
        with pytest.raises(HTTPException) as error:
            await limits.charge_compute()
        assert error.value.status_code == 429
        redis.eval.side_effect = ConnectionError("down")
        with pytest.raises(HTTPException) as error:
            await limits.charge_compute()
        assert error.value.status_code == 503


@pytest.mark.asyncio
async def test_provider_limit_cannot_become_neutral_prediction_inputs():
    service = AsyncMock()
    service.get_team_stats.side_effect = HTTPException(status_code=429, detail="budget reached")
    service.get_h2h.return_value = {"response": []}
    service.get_match_odds.return_value = {"response": []}
    with pytest.raises(HTTPException) as error:
        await prediction_service._fetch_supporting_data({"home_team_id": 1, "away_team_id": 2, "league_id": 5, "season": 2026}, 42, service)
    assert error.value.status_code == 429


def test_http_request_identity_reaches_shared_compute_task(monkeypatch):
    from fastapi.testclient import TestClient
    from src.main import app
    from src.services import free_pick
    source = prediction_service.match_data_service
    fixture = {"fixture": {"id": 42, "date": "2099-01-01T12:00:00+00:00", "status": {"short": "NS"}},
               "teams": {"home": {"id": 1, "name": "H"}, "away": {"id": 2, "name": "A"}},
               "league": {"id": 5, "name": "Test", "season": 2099}}
    redis = AsyncMock()
    redis.eval.side_effect = [0, 86400]
    monkeypatch.setattr(limits.settings, "compute_daily_limit_anonymous", 1)
    with patch.object(limits, "get_redis", return_value=redis), \
         patch.object(prediction_service, "_read_cache", new=AsyncMock(return_value=None)), \
         patch.object(prediction_service, "_write_cache", new=AsyncMock()), \
         patch.object(prediction_service, "_record", new=AsyncMock()), \
         patch.object(source, "get_fixture", new=AsyncMock(return_value={"response": [fixture]})), \
         patch.object(source, "get_team_stats", new=AsyncMock(return_value={"response": {"form": "WDL"}})), \
         patch.object(source, "get_h2h", new=AsyncMock(return_value={"response": []})), \
         patch.object(source, "get_match_odds", new=AsyncMock(return_value={"response": []})), \
         patch.object(free_pick, "read_free_pick", new=AsyncMock(return_value=None)):
        client = TestClient(app)
        assert client.get("/predictions/42").status_code == 200
        blocked = client.get("/predictions/42")
        assert blocked.status_code == 429
        assert blocked.headers["retry-after"] == "86400"
    assert redis.eval.await_count == 2


@pytest.mark.asyncio
async def test_real_redis_shared_compute_and_global_chat_limits(monkeypatch):
    port = os.getenv("USAGE_TEST_REDIS_PORT")
    if not port:
        pytest.skip("set USAGE_TEST_REDIS_PORT for isolated Redis integration")
    redis = Redis(host="127.0.0.1", port=int(port), decode_responses=True)
    import asyncio
    from uuid import uuid4
    user_id = int(uuid4().hex[:8], 16)
    limits.set_actor(user_id, "free", "127.0.0.1")
    monkeypatch.setattr(limits.settings, "compute_daily_limit_free", 3)
    with patch.object(limits, "get_redis", return_value=redis):
        results = await asyncio.gather(*(limits.charge_compute() for _ in range(20)), return_exceptions=True)
        assert sum(result is None for result in results) == 3
        assert all(result is None or result.status_code == 429 for result in results)
        # Real Lua global limiter with a unique test key, not the live allowance.
        script = limits.GLOBAL_CHAT
        key = f"lab:chat:{uuid4()}"
        results = await asyncio.gather(*(redis.eval(script, 1, key, 2, str(uuid4())) for _ in range(20)))
        assert sum(results) == 2
        await redis.delete(key)
    await redis.aclose()
