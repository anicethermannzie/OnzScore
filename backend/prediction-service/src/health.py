"""
/health and /ready for prediction-service (FastAPI).

    /health: the process answers (liveness). Touches nothing external.
    /ready:  Redis answers (readiness). Used by Docker and by the CD pipeline,
             which rolls back automatically when it fails.

Include BEFORE any auth / rate-limiting middleware.

`redis_client` only needs an async ``ping()``. prediction-service creates its
Redis client in the app lifespan (after this router is built), so main.py passes a
small lazy handle instead of the client itself.
"""
import asyncio
import time
from typing import Optional

from fastapi import APIRouter
from fastapi.responses import JSONResponse

_STARTED_AT = time.time()


def build_health_router(
    service: str, redis_client: Optional[object] = None, timeout_s: float = 2.0
) -> APIRouter:
    router = APIRouter(tags=["health"])

    @router.get("/health")
    async def health():
        return {"status": "ok", "service": service, "uptime_s": round(time.time() - _STARTED_AT)}

    @router.get("/ready")
    async def ready():
        checks: dict = {}
        ok = True

        if redis_client is not None:
            t0 = time.perf_counter()
            try:
                pong = await asyncio.wait_for(redis_client.ping(), timeout=timeout_s)
                if pong is not True and pong != b"PONG" and pong != "PONG":
                    raise RuntimeError(f"unexpected reply: {pong!r}")
                checks["redis"] = {"ok": True, "ms": round((time.perf_counter() - t0) * 1000)}
            except Exception as exc:  # noqa: BLE001 - any failure means "not ready"
                ok = False
                checks["redis"] = {"ok": False, "error": str(exc)}

        return JSONResponse(
            status_code=200 if ok else 503,
            content={"status": "ready" if ok else "not_ready", "service": service, "checks": checks},
        )

    return router
