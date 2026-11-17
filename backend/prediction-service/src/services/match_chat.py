"""
"Ask OnzScore AI" — a chat about one match, answered by an LLM that only
sees what this user is entitled to see on that match.

  * Provider: any OpenAI-compatible /chat/completions endpoint (default Z.ai
    GLM). Configured by LLM_BASE_URL / LLM_API_KEY / LLM_MODEL.
  * Grounding: the system prompt carries the match's prediction and markets,
    already shaped for the viewer's plan (limit_markets), so the chat cannot
    leak VIP data to a free user.
  * Cost cap: messages per user per UTC day (Redis counter), signed-in users
    only, short history and bounded output.
"""

import json
import logging
from datetime import datetime, timezone

import httpx

from src.config.redis_client import get_redis, note_redis_failure
from src.config.settings import settings
from src.models.prediction import FullPredictionResult
from src.services.usage_limits import reserve_global_chat

logger = logging.getLogger(__name__)

MAX_MESSAGE_CHARS = 1000
MAX_HISTORY = 8


class ChatUnavailable(Exception):
    """No LLM configured, or the provider failed."""


class ChatLimitReached(Exception):
    def __init__(self, limit: int):
        super().__init__(f"daily limit {limit} reached")
        self.limit = limit


def daily_limit(plan: str) -> int:
    return settings.chat_daily_limit_vip if plan == "vip" else settings.chat_daily_limit_free


def _counter_key(user_id: int) -> str:
    return f"chat:count:{user_id}:{datetime.now(timezone.utc).strftime('%Y-%m-%d')}"


async def used_today(user_id: int) -> int:
    try:
        raw = await get_redis().get(_counter_key(user_id))
        return int(raw or 0)
    except Exception as exc:
        note_redis_failure(exc, "chat counter read")
        return 0


async def take_quota(user_id: int, plan: str) -> int:
    """Count one message; raise ChatLimitReached when over. Returns remaining."""
    limit = daily_limit(plan)
    key = _counter_key(user_id)
    try:
        redis = get_redis()
        used = await redis.incr(key)
        if used == 1:
            await redis.expire(key, 26 * 3600)
    except Exception as exc:
        # Without a working counter the cost cap cannot be enforced: refuse.
        note_redis_failure(exc, "chat counter write")
        raise ChatUnavailable() from exc
    if used > limit:
        raise ChatLimitReached(limit)
    await reserve_global_chat()
    return limit - used


def _round(value):
    if isinstance(value, float):
        return round(value, 3)
    if isinstance(value, dict):
        return {k: _round(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_round(v) for v in value]
    return value


def match_context(prediction: FullPredictionResult) -> dict:
    """The facts the assistant may use, as compact JSON-able data."""
    data = prediction.model_dump(mode="json", exclude_none=True, by_alias=True)
    for noise in ("cached", "generated_at", "home_team_id", "away_team_id", "season"):
        data.pop(noise, None)
    return _round(data)


def system_prompt(prediction: FullPredictionResult, locale: str) -> str:
    language = "French" if locale == "fr" else "English"
    facts = json.dumps(match_context(prediction), ensure_ascii=False, separators=(",", ":"))
    return (
        "You are OnzScore AI, the football analysis assistant of OnzScore, a statistical "
        "prediction tool by ZahTech LLC. You discuss ONE match: "
        f"{prediction.home_team} vs {prediction.away_team}.\n"
        "Rules:\n"
        f"- Always answer in {language}, in at most 150 words, in plain sentences.\n"
        "- Use only the MATCH DATA below and general football knowledge. Never invent "
        "statistics, injuries, line-ups or odds that are not in the data; say when you "
        "don't know.\n"
        "- Probabilities are model estimates, not certainties. Never promise a result, "
        "never say a bet is safe or guaranteed, never tell the user how much to stake.\n"
        "- If a market is missing from the data, it is not available for this user: say so "
        "briefly; do not estimate it.\n"
        "- If asked about another match, ask the user to open that match in OnzScore.\n"
        "- If the user talks about chasing losses, borrowing to bet or struggling to stop, "
        "answer kindly and point them to the Responsible use page (/responsible-gaming).\n"
        "- Users are 18+. Stay respectful; refuse anything unrelated to football analysis.\n"
        f"MATCH DATA (JSON, probabilities 0-1): {facts}"
    )


def clean_history(messages: list[dict]) -> list[dict]:
    out = []
    for m in messages[-MAX_HISTORY:]:
        role = m.get("role")
        content = str(m.get("content", ""))[:MAX_MESSAGE_CHARS].strip()
        if role in ("user", "assistant") and content:
            out.append({"role": role, "content": content})
    if not out or out[-1]["role"] != "user":
        raise ValueError("the last message must be from the user")
    return out


async def complete(messages: list[dict], client: httpx.AsyncClient | None = None) -> str:
    if not settings.llm_api_key:
        raise ChatUnavailable()
    url = settings.llm_base_url.rstrip("/") + "/chat/completions"
    payload = {
        "model": settings.llm_model,
        "messages": messages,
        "max_tokens": settings.llm_max_tokens,
        "temperature": 0.4,
    }
    headers = {"Authorization": f"Bearer {settings.llm_api_key}"}
    owns = client is None
    client = client or httpx.AsyncClient(timeout=settings.llm_timeout)
    try:
        resp = await client.post(url, json=payload, headers=headers)
        resp.raise_for_status()
        body = resp.json()
        text = body["choices"][0]["message"]["content"]
        if not isinstance(text, str) or not text.strip():
            raise ChatUnavailable()
        return text.strip()
    except ChatUnavailable:
        raise
    except Exception as exc:
        logger.warning("LLM call failed: %s", exc)
        raise ChatUnavailable() from exc
    finally:
        if owns:
            await client.aclose()
