"""
Access-token verification and plan resolution.

This service holds the data customers pay for, so entitlement is decided here —
not in nginx (which cannot see trial expiry) and not in the frontend (which the
customer controls).

The access token proves identity only. It is verified locally with the shared
access secret for the signature, expiry and the `id`/`sid` claims; the session
and the plan then come from ONE request to auth-service
(/internal/session-status, see services/session_validation.py). The token's
`plan` claim is never used to decide what a caller may see: it can be up to 15
minutes stale, and after a payment-retry grace expires `users.plan` itself can
still read "vip". The plan is exactly "free" or "vip" as auth-service computed
it for this session just now; anything else fails closed (503).
"""

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

import jwt
from fastapi import Header, HTTPException, Request
from src.services.usage_limits import set_actor

from src.config.settings import settings
from src.services.session_validation import validate_session

logger = logging.getLogger(__name__)

PLAN_VIP = "vip"
PLAN_FREE = "free"


@dataclass(frozen=True)
class Viewer:
    """Who is asking, and what they are entitled to see."""

    user_id: Optional[int]
    plan: str
    authenticated: bool
    # True on today's free pick fixture for a non-VIP viewer: a few extra
    # markets are shown there (entitlements.FREE_PICK_MARKET_FIELDS), never all.
    free_pick: bool = False

    @property
    def is_vip(self) -> bool:
        return self.plan == PLAN_VIP


ANONYMOUS = Viewer(user_id=None, plan=PLAN_FREE, authenticated=False)


async def get_viewer(authorization: Optional[str] = Header(None), request: Request = None) -> Viewer:
    """
    FastAPI dependency: resolve the caller from the Authorization header.

    No header means an anonymous visitor on the free tier — these endpoints stay
    publicly readable, just limited. A header that is present but invalid is a
    401 rather than a silent downgrade, so the client's refresh flow can react
    instead of quietly showing a paying customer the free response.
    """
    # Gateway overwrites X-Real-IP; prediction-service has no public host port.
    ip = (request.headers.get("x-real-ip") or (request.client.host if request.client else "unknown")) if request else None
    set_actor(None, PLAN_FREE, ip)
    if not authorization:
        return ANONYMOUS

    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(status_code=401, detail="Malformed Authorization header")

    if not settings.jwt_access_secret:
        # A supplied credential cannot be authenticated without the secret.
        logger.error("JWT_ACCESS_SECRET is not configured — refusing to trust access tokens")
        raise HTTPException(status_code=503, detail="Authentication service unavailable")

    try:
        claims = jwt.decode(token, settings.jwt_access_secret, algorithms=["HS256"],
                            options={"require": ["exp", "sid", "id"]})
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Access token has expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid access token")

    # Authoritative plan for this very session; the JWT plan claim is ignored.
    plan = await validate_session(token)
    # Introspection may have taken us across the JWT's expiration boundary.
    if claims["exp"] <= datetime.now(timezone.utc).timestamp():
        raise HTTPException(status_code=401, detail="Access token has expired")
    set_actor(int(claims["id"]), plan, ip)
    return Viewer(
        user_id=claims.get("id"),
        plan=plan,
        authenticated=True,
    )
