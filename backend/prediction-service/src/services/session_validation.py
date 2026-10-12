"""Authoritative session checks; never cache successful authorization."""

import httpx
from fastapi import HTTPException

from src.config.settings import settings

VALID_PLANS = ("free", "vip")

_client: httpx.AsyncClient | None = None


def get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(
            timeout=settings.session_validation_timeout,
            limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
        )
    return _client


async def validate_session(token: str) -> str:
    """Validate the session behind `token` and return its authoritative plan.

    One request to auth-service decides both questions. The request carries
    exactly one token, so `active[0]` and `plans[0]` describe that session and
    no other; any other cardinality, shape or value is refused. The plan is
    "free" or "vip", exactly. It is never read from the JWT and never cached.

    401: the session is not active.  503: the authority is unavailable or its
    answer is missing, malformed, ambiguous or contradictory (fail closed; an
    entitlement is never guessed).
    """
    if len(settings.internal_api_key) < 32:
        raise HTTPException(status_code=503, detail="Authentication service unavailable")
    try:
        response = await get_client().post(
            f"{settings.auth_service_url.rstrip('/')}/internal/session-status",
            json={"tokens": [token]},
            headers={"X-Internal-Api-Key": settings.internal_api_key},
        )
        response.raise_for_status()
        body = response.json()
        active = body.get("active")
        plans = body.get("plans")
        if not isinstance(active, list) or len(active) != 1 or type(active[0]) is not bool:
            raise ValueError("Invalid session validation response")
    except (httpx.HTTPError, ValueError, AttributeError):
        raise HTTPException(status_code=503, detail="Authentication service unavailable") from None

    plan = plans[0] if isinstance(plans, list) and len(plans) == 1 else None
    if not active[0]:
        if plan is not None:
            # An inactive session carries no plan; a plan here means the answer is inconsistent.
            raise HTTPException(status_code=503, detail="Authentication service unavailable")
        raise HTTPException(status_code=401, detail="Session revoked or expired")
    if type(plan) is not str or plan not in VALID_PLANS:
        raise HTTPException(status_code=503, detail="Authentication service unavailable")
    return plan


async def close_client() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None
