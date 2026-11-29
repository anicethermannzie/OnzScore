"""API-Football client. Every call goes through the governor (budget) and the rate spacing."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable

import httpx

from .budget import Budget

logger = logging.getLogger("model_data.api")

BASE_URL = "https://v3.football.api-sports.io"


class QuotaExceeded(Exception):
    """The provider refused for quota or rate reasons: stop the run, do not retry."""


class ApiError(Exception):
    """The provider answered with an error for this one request: the task is retried later."""


class ApiFootball:
    def __init__(
        self,
        api_key: str,
        budget: Budget,
        rate_per_minute: int,
        *,
        http: httpx.AsyncClient | None = None,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
        monotonic: Callable[[], float] = time.monotonic,
    ):
        self.budget = budget
        self._interval = 60.0 / max(1, rate_per_minute)
        self._next_at = 0.0
        self._sleep, self._mono = sleep, monotonic
        self._http = http or httpx.AsyncClient(base_url=BASE_URL, headers={"x-apisports-key": api_key}, timeout=30.0)

    async def aclose(self) -> None:
        await self._http.aclose()

    async def status(self) -> tuple[int, int]:
        """(requests used today, daily limit). /status does not count against the quota."""
        response = (await self._http.get("/status")).raise_for_status().json().get("response") or {}
        requests = response.get("requests") or {}
        return int(requests["current"]), int(requests["limit_day"])

    async def _space(self) -> None:
        wait = self._next_at - self._mono()
        if wait > 0:
            await self._sleep(wait)
        self._next_at = max(self._mono(), self._next_at) + self._interval

    async def get(self, path: str, params: dict, kind: str, *, retries: int = 2) -> dict:
        """One logical request = up to retries+1 calls, each one checked against the budget and counted."""
        last: Exception | None = None
        for attempt in range(retries + 1):
            self.budget.check(kind)              # may raise StopRun
            await self._space()
            try:
                response = await self._http.get(path, params=params)
            except httpx.TransportError as exc:  # timeout, connection reset: the call may or may not have counted
                await self.budget.record(kind, None)
                last = ApiError(f"network error: {type(exc).__name__}")
                await self._sleep(2 ** attempt)
                continue
            remaining = response.headers.get("x-ratelimit-requests-remaining")
            await self.budget.record(kind, int(remaining) if remaining and remaining.isdigit() else None)
            if response.status_code == 429:
                raise QuotaExceeded("HTTP 429")
            if response.status_code >= 500:
                last = ApiError(f"HTTP {response.status_code}")
                await self._sleep(2 ** attempt)
                continue
            if response.status_code != 200:
                raise ApiError(f"HTTP {response.status_code}")
            body = response.json()
            errors = body.get("errors")
            if errors:
                text = " ".join(map(str, errors.values() if isinstance(errors, dict) else errors))
                if any(word in text.lower() for word in ("request", "rate", "limit", "quota")):
                    raise QuotaExceeded(text[:200])
                raise ApiError(text[:200])
            return body
        raise last or ApiError("unknown")
