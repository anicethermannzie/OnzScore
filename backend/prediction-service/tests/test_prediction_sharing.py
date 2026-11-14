import asyncio
from unittest.mock import AsyncMock, patch

from pydantic import BaseModel
import pytest

from src.services import prediction_service as service


class Result(BaseModel):
    value: int = 1


@pytest.mark.asyncio
async def test_concurrent_predictions_share_one_build_and_own_their_result():
    async def build(_):
        await asyncio.sleep(0)
        return Result()

    with patch.object(service, "_predict_fixture", new=AsyncMock(side_effect=build)) as builder:
        results = await asyncio.gather(*(service.predict_fixture(123) for _ in range(20)))
        builder.assert_awaited_once_with(123)
        results[0].value = 2
        assert results[1].value == 1


@pytest.mark.asyncio
async def test_cancelled_waiter_does_not_cancel_shared_prediction():
    started, finish = asyncio.Event(), asyncio.Event()

    async def build(_):
        started.set()
        await finish.wait()
        return Result()

    with patch.object(service, "_predict_fixture", new=AsyncMock(side_effect=build)) as builder:
        first = asyncio.create_task(service.predict_fixture(123))
        await started.wait()
        second = asyncio.create_task(service.predict_fixture(123))
        await asyncio.sleep(0)
        first.cancel()
        with pytest.raises(asyncio.CancelledError):
            await first
        finish.set()
        assert (await second).value == 1
        builder.assert_awaited_once()


@pytest.mark.asyncio
async def test_failed_build_can_be_retried_and_base_and_markets_stay_separate():
    with patch.object(service, "_predict_fixture", new=AsyncMock(side_effect=[ValueError("outage"), Result()])) as base:
        with pytest.raises(ValueError):
            await service.predict_fixture(123)
        assert (await service.predict_fixture(123)).value == 1
        assert base.await_count == 2

    with patch.object(service, "_predict_fixture", new=AsyncMock(return_value=Result(value=1))) as base, \
         patch.object(service, "_predict_fixture_with_markets", new=AsyncMock(return_value=Result(value=2))) as markets:
        one, two = await asyncio.gather(service.predict_fixture(123), service.predict_fixture_with_markets(123))
        assert [one.value, two.value] == [1, 2]
        base.assert_awaited_once()
        markets.assert_awaited_once()
