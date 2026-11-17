"""Distributed limits on new computation; cached predictions remain uncharged."""
from contextvars import ContextVar
from datetime import datetime, timezone
import hashlib
import hmac
from uuid import uuid4

from fastapi import HTTPException
from src.config.settings import settings
from src.config.redis_client import get_redis, note_redis_failure

actor: ContextVar[tuple[str, str] | None] = ContextVar("usage_actor", default=None)

COMPUTE = """
local minute = tonumber(redis.call('GET', KEYS[1]) or '0')
local day = tonumber(redis.call('GET', KEYS[2]) or '0')
if minute >= tonumber(ARGV[1]) then return 60 end
if day >= tonumber(ARGV[2]) then return 86400 end
redis.call('INCR', KEYS[1]); redis.call('EXPIRE', KEYS[1], 60, 'NX')
redis.call('INCR', KEYS[2]); redis.call('EXPIRE', KEYS[2], 90000, 'NX')
return 0
"""
GLOBAL_CHAT = """
local clock=redis.call('TIME')
local now=clock[1]*1000+math.floor(clock[2]/1000)
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-86400000)
if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[1]) then return 0 end
redis.call('ZADD',KEYS[1],now,ARGV[2]); redis.call('EXPIRE',KEYS[1],86460)
return 1
"""


def set_actor(user_id: int | None, plan: str, ip: str | None) -> None:
    if ip is None:  # internal/scheduled calls have no client, but still hit provider budget
        actor.set(None)
    elif user_id is not None:
        actor.set((f"user:{user_id}", plan))
    else:
        digest = hmac.new(settings.internal_api_key.encode(), ip.encode(), hashlib.sha256).hexdigest()
        actor.set((f"visitor:{digest}", "anonymous"))


async def charge_compute() -> None:
    identity = actor.get()
    if identity is None:
        return
    key, plan = identity
    limit = (settings.compute_daily_limit_vip if plan == "vip" else
             settings.compute_daily_limit_free if plan == "free" else settings.compute_daily_limit_anonymous)
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    try:
        retry = int(await get_redis().eval(COMPUTE, 2, f"usage:minute:{key}", f"usage:day:{day}:{key}", 120, limit))
    except Exception as exc:
        note_redis_failure(exc, "compute quota")
        raise HTTPException(status_code=503, detail="Usage verification temporarily unavailable. Cached results remain available.") from exc
    if retry:
        raise HTTPException(status_code=429, detail="New analysis limit reached. Please try again later.", headers={"Retry-After": str(retry)})


async def reserve_global_chat() -> None:
    try:
        allowed = int(await get_redis().eval(GLOBAL_CHAT, 1, "usage:chat:global:24h", settings.chat_global_daily_limit, str(uuid4())))
    except Exception as exc:
        note_redis_failure(exc, "global chat budget")
        raise HTTPException(status_code=503, detail="OnzScore AI is temporarily unavailable.") from exc
    if not allowed:
        raise HTTPException(status_code=429, detail="OnzScore AI is at its usage limit. Please try again later.", headers={"Retry-After": "3600"})
