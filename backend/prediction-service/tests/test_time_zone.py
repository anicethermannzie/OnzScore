"""The caller's local day (services/time_zone.py) and its use by /predictions/today."""

from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from src.main import app
from src.services.time_zone import local_today, normalize_time_zone

# 01:30 UTC on 20 October: still the 19th in New York, already the 20th in Abidjan and Paris.
NOW = datetime(2026, 10, 20, 1, 30, tzinfo=timezone.utc)


def test_local_today_follows_the_caller_zone():
    assert local_today(None, NOW) == "2026-10-20"
    assert local_today("Africa/Abidjan", NOW) == "2026-10-20"
    assert local_today("America/New_York", NOW) == "2026-10-19"
    assert local_today("Asia/Tokyo", NOW) == "2026-10-20"


def test_normalize_time_zone():
    assert normalize_time_zone(None) is None
    assert normalize_time_zone("UTC") is None
    assert normalize_time_zone("Europe/Paris") == "Europe/Paris"
    for bad in ("Mars/Olympus", "../etc/passwd", "x" * 80):
        with pytest.raises(ValueError):
            normalize_time_zone(bad)


def _client_call(path: str, upstream: AsyncMock):
    with patch("src.main.init_redis", new_callable=AsyncMock), \
         patch("src.main.close_redis", new_callable=AsyncMock), \
         patch("src.main.init_database", new_callable=AsyncMock, return_value=None), \
         patch("src.routers.prediction_router.predict_fixtures_by_date", new=upstream):
        with TestClient(app) as client:
            return client.get(path)


def test_today_predictions_use_the_callers_day():
    upstream = AsyncMock(return_value=[])
    response = _client_call("/predictions/today?tz=Europe/Paris", upstream)
    assert response.status_code == 200
    date, zone = upstream.call_args.args
    assert zone == "Europe/Paris"
    assert date == local_today("Europe/Paris")


def test_today_predictions_reject_an_invalid_zone():
    upstream = AsyncMock(return_value=[])
    response = _client_call("/predictions/today?tz=Mars/Olympus", upstream)
    assert response.status_code == 400
    upstream.assert_not_called()
