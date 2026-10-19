import asyncio

from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.health import build_health_router


class _Redis:
    def __init__(self, reply=True, error=None, hang=False):
        self.reply, self.error, self.hang = reply, error, hang

    async def ping(self):
        if self.hang:
            await asyncio.sleep(10)
        if self.error:
            raise self.error
        return self.reply


def _client(**kwargs) -> TestClient:
    app = FastAPI()
    app.include_router(build_health_router(service="test-service", **kwargs))
    return TestClient(app)


def test_health_does_not_need_redis():
    response = _client(redis_client=_Redis(error=RuntimeError("down"))).get("/health")
    assert response.status_code == 200
    assert response.json()["service"] == "test-service"


def test_ready_ok_when_redis_answers():
    response = _client(redis_client=_Redis()).get("/ready")
    assert response.status_code == 200
    assert response.json()["checks"]["redis"]["ok"] is True


def test_ready_503_when_redis_fails():
    response = _client(redis_client=_Redis(error=RuntimeError("connection refused"))).get("/ready")
    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "not_ready"
    assert body["checks"]["redis"] == {"ok": False, "error": "connection refused"}


def test_ready_503_when_redis_hangs():
    response = _client(redis_client=_Redis(hang=True), timeout_s=0.05).get("/ready")
    assert response.status_code == 503


def test_ready_503_on_unexpected_reply():
    assert _client(redis_client=_Redis(reply="NOPE")).get("/ready").status_code == 503
