"""Authoritative session checks; never cache successful authorization."""

import httpx
from fastapi import HTTPException

from src.config.settings import settings

_client: httpx.AsyncClient | None = None


def get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(
            timeout=settings.session_validation_timeout,
            limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
        )
    return _client


async def validate_session(token: str) -> None:
    if len(settings.internal_api_key) < 32:
        raise HTTPException(status_code=503, detail="Authentication service unavailable")
    try:
        response = await get_client().post(
            f"{settings.auth_service_url.rstrip('/')}/internal/session-status",
            json={"tokens": [token]},
            headers={"X-Internal-Api-Key": settings.internal_api_key},
        )
        response.raise_for_status()
        active = response.json().get("active")
        if not isinstance(active, list) or len(active) != 1 or type(active[0]) is not bool:
            raise ValueError("Invalid session validation response")
    except (httpx.HTTPError, ValueError, AttributeError):
        raise HTTPException(status_code=503, detail="Authentication service unavailable") from None
    if not active[0]:
        raise HTTPException(status_code=401, detail="Session revoked or expired")


async def close_client() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None
