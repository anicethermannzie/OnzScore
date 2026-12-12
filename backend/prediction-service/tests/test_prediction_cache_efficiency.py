from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest

from src.models.prediction import FullPredictionResult, MarketsResult, PredictionResult
from src.services import prediction_service as service


def result(**overrides):
    return PredictionResult(fixture_id=7, home_team="H", away_team="A", home_team_id=1,
                            away_team_id=2, league_id=39, season=2026, home_win=.6,
                            draw=.25, away_win=.15, prediction="HOME_WIN", confidence="high",
                            **overrides)


def test_pre_match_cache_lasts_six_hours_but_never_crosses_kickoff():
    now = datetime(2026, 12, 5, tzinfo=timezone.utc)
    assert service.prediction_ttl(result(kickoff=now + timedelta(days=2)), now) == 21600
    assert service.prediction_ttl(result(kickoff=now + timedelta(minutes=4)), now) == 240
    assert service.prediction_ttl(result(kickoff=now), now) == service.settings.prediction_cache_ttl
    assert service.prediction_ttl(result(kickoff=now - timedelta(hours=1), after_kickoff=True), now) == service.settings.prediction_cache_ttl
    assert service.prediction_ttl(result(), now) == service.settings.prediction_cache_ttl


@pytest.mark.asyncio
async def test_full_analysis_supplies_home_summary_without_another_build():
    entries = {}
    redis = AsyncMock()

    async def write(key, ttl, payload):
        entries[key] = payload

    redis.setex.side_effect = write
    redis.get.side_effect = lambda key: entries.get(key)
    full = FullPredictionResult(**result(kickoff=datetime.now(timezone.utc) + timedelta(hours=8)).model_dump(),
                                markets=MarketsResult())
    with patch.object(service, "get_redis", return_value=redis), \
         patch.object(service, "_build_prediction", new=AsyncMock()) as build:
        await service._write_markets_cache(full)
        summary = await service._predict_fixture(7)
        assert summary.home_win == full.home_win
        assert summary.generated_at == full.generated_at
        assert summary.cached is True
        build.assert_not_awaited()
        assert all(call.args[1] <= 21600 for call in redis.setex.await_args_list)
        assert set(entries) == {"markets:7", "prediction:7"}
