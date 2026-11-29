"""Tests for "Ask OnzScore AI" (services/match_chat.py and POST /predictions/{id}/chat)."""

import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

from src.main import app
from src.middleware.auth import ANONYMOUS, Viewer, get_viewer
from src.models.prediction import FullPredictionResult, HandicapPrediction, MarketsResult, MatchWinnerPrediction
from src.services import free_pick, match_chat, usage_limits
from src.services.entitlements import limit_markets

FREE_USER = Viewer(user_id=7, plan="free", authenticated=True)
VIP_USER = Viewer(user_id=8, plan="vip", authenticated=True)


class FakeRedis:
    def __init__(self):
        self.data: dict[str, int | str] = {}
        self.expiry: dict[str, int] = {}

    async def get(self, key):
        return self.data.get(key)

    async def set(self, key, value, ex=None, nx=False):
        if nx and key in self.data:
            return None
        self.data[key] = value
        return True

    async def incr(self, key):
        self.data[key] = int(self.data.get(key, 0)) + 1
        return self.data[key]

    async def expire(self, key, seconds):
        self.expiry[key] = seconds
        return True

    async def eval(self, script, count, key, limit, nonce):
        assert script == usage_limits.GLOBAL_CHAT
        used = int(self.data.get(key, 0))
        if used >= int(limit):
            return 0
        self.data[key] = used + 1
        return 1


class BrokenRedis(FakeRedis):
    async def incr(self, key):
        raise ConnectionError("down")


def _prediction() -> FullPredictionResult:
    return FullPredictionResult(
        fixture_id=42, home_team="Arsenal", away_team="Chelsea",
        home_team_id=1, away_team_id=2, league_id=39, season=2026,
        home_win=0.5, draw=0.3, away_win=0.2, prediction="HOME_WIN", confidence="medium",
        markets=MarketsResult(
            **{"1x2": MatchWinnerPrediction(home_win=0.5, draw=0.3, away_win=0.2)},
            handicap=HandicapPrediction(
                home_minus_1=0.4, tie_minus_1=0.3, away_plus_1=0.3,
                home_minus_2=0.2, tie_minus_2=0.3, away_plus_2=0.5,
                home_minus_3=0.1, tie_minus_3=0.2, away_plus_3=0.7,
            ),
        ),
    )


@pytest.fixture
def redis():
    fake = FakeRedis()
    with patch.object(match_chat, "get_redis", return_value=fake), \
         patch.object(usage_limits, "get_redis", return_value=fake), \
         patch.object(free_pick, "get_redis", return_value=fake):
        yield fake


@pytest.fixture
def llm_key(monkeypatch):
    monkeypatch.setattr(match_chat.settings, "llm_api_key", "test-key")
    monkeypatch.setattr(match_chat.settings, "chat_daily_limit_free", 2)
    monkeypatch.setattr(match_chat.settings, "chat_daily_limit_vip", 5)


@pytest.fixture
def client(redis):
    with patch("src.main.init_redis", new_callable=AsyncMock), \
         patch("src.main.close_redis", new_callable=AsyncMock), \
         patch("src.main.init_database", new_callable=AsyncMock, return_value=None), \
         patch("src.routers.prediction_router.predict_fixture_with_markets",
               new=AsyncMock(return_value=_prediction())):
        with TestClient(app) as c:
            yield c
    app.dependency_overrides.clear()


QUESTION = {"messages": [{"role": "user", "content": "Who wins?"}], "locale": "fr"}


# ── Service ───────────────────────────────────────────────────────────────────

def test_system_prompt_for_free_user_has_no_vip_markets():
    free_view = limit_markets(_prediction(), "free")
    prompt = match_chat.system_prompt(free_view, "fr")
    assert "French" in prompt and "Arsenal vs Chelsea" in prompt
    assert "handicap" not in prompt and "factors" not in prompt
    vip_prompt = match_chat.system_prompt(_prediction(), "en")
    assert "handicap" in vip_prompt and "English" in vip_prompt


def test_system_prompt_forbids_guarantees_and_points_to_responsible_use():
    prompt = match_chat.system_prompt(_prediction(), "en")
    assert "never say a bet is safe or guaranteed" in prompt
    assert "/responsible-gaming" in prompt


def test_clean_history_trims_and_requires_a_final_user_message():
    msgs = [{"role": "user", "content": f"q{i}"} for i in range(12)]
    msgs.append({"role": "user", "content": "x" * 5000})
    out = match_chat.clean_history(msgs)
    assert len(out) == match_chat.MAX_HISTORY
    assert len(out[-1]["content"]) == match_chat.MAX_MESSAGE_CHARS
    with pytest.raises(ValueError):
        match_chat.clean_history([{"role": "user", "content": "q"}, {"role": "assistant", "content": "a"}])
    with pytest.raises(ValueError):
        match_chat.clean_history([{"role": "user", "content": "   "}])


@pytest.mark.asyncio
async def test_quota_counts_per_user_and_refuses_over_limit(redis, llm_key):
    assert await match_chat.take_quota(7, "free") == 1
    assert await match_chat.take_quota(7, "free") == 0
    with pytest.raises(match_chat.ChatLimitReached):
        await match_chat.take_quota(7, "free")
    assert await match_chat.take_quota(8, "vip") == 4  # separate counter, higher limit
    assert all(seconds == 26 * 3600 for seconds in redis.expiry.values())


@pytest.mark.asyncio
async def test_quota_refuses_when_redis_is_down(llm_key):
    with patch.object(match_chat, "get_redis", return_value=BrokenRedis()):
        with pytest.raises(match_chat.ChatUnavailable):
            await match_chat.take_quota(7, "free")


@pytest.mark.asyncio
async def test_complete_calls_openai_compatible_endpoint(llm_key, monkeypatch):
    monkeypatch.setattr(match_chat.settings, "llm_base_url", "https://api.z.ai/api/paas/v4/")
    seen = {}

    def handler(request: httpx.Request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers["authorization"]
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": "  Arsenal favoris.  "}}]})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
        text = await match_chat.complete([{"role": "user", "content": "hi"}], client=c)
    assert text == "Arsenal favoris."
    assert seen["url"] == "https://api.z.ai/api/paas/v4/chat/completions"
    assert seen["auth"] == "Bearer test-key"
    assert seen["body"]["model"] == match_chat.settings.llm_model


@pytest.mark.asyncio
async def test_complete_maps_provider_errors_to_unavailable(llm_key):
    for response in (httpx.Response(500), httpx.Response(200, json={"choices": []}),
                     httpx.Response(200, json={"choices": [{"message": {"content": ""}}]})):
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda r, resp=response: resp)) as c:
            with pytest.raises(match_chat.ChatUnavailable):
                await match_chat.complete([{"role": "user", "content": "hi"}], client=c)


# ── Route ─────────────────────────────────────────────────────────────────────

def test_anonymous_callers_must_sign_in(client, llm_key):
    app.dependency_overrides[get_viewer] = lambda: ANONYMOUS
    assert client.post("/predictions/42/chat", json=QUESTION).status_code == 401


def test_no_api_key_is_503(client, monkeypatch):
    monkeypatch.setattr(match_chat.settings, "llm_api_key", "")
    app.dependency_overrides[get_viewer] = lambda: FREE_USER
    assert client.post("/predictions/42/chat", json=QUESTION).status_code == 503


def test_last_message_must_be_a_question(client, llm_key):
    app.dependency_overrides[get_viewer] = lambda: FREE_USER
    body = {"messages": [{"role": "assistant", "content": "hello"}]}
    assert client.post("/predictions/42/chat", json=body).status_code == 422


def test_free_user_chat_is_grounded_on_free_data_and_capped(client, llm_key):
    app.dependency_overrides[get_viewer] = lambda: FREE_USER
    complete = AsyncMock(return_value="Arsenal est favori (50 %).")
    with patch.object(match_chat, "complete", new=complete):
        first = client.post("/predictions/42/chat", json=QUESTION)
        second = client.post("/predictions/42/chat", json=QUESTION)
        third = client.post("/predictions/42/chat", json=QUESTION)
    assert first.status_code == 200
    assert first.json() == {"reply": "Arsenal est favori (50 %).", "remaining": 1, "limit": 2}
    assert second.json()["remaining"] == 0
    assert third.status_code == 429
    system = complete.await_args_list[0].args[0][0]
    assert system["role"] == "system" and "handicap" not in system["content"]
    assert "French" in system["content"]


def test_vip_user_chat_sees_vip_markets(client, llm_key):
    app.dependency_overrides[get_viewer] = lambda: VIP_USER
    complete = AsyncMock(return_value="ok")
    with patch.object(match_chat, "complete", new=complete):
        resp = client.post("/predictions/42/chat", json=QUESTION)
    assert resp.status_code == 200 and resp.json()["limit"] == 5
    assert "handicap" in complete.await_args.args[0][0]["content"]


def test_provider_failure_is_503(client, llm_key):
    app.dependency_overrides[get_viewer] = lambda: FREE_USER
    with patch.object(match_chat, "complete", new=AsyncMock(side_effect=match_chat.ChatUnavailable())):
        assert client.post("/predictions/42/chat", json=QUESTION).status_code == 503
