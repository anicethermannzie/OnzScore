import logging
import time
from collections import OrderedDict
from pathlib import Path

import redis.asyncio as aioredis
from redis.exceptions import AuthenticationError

from src.config.settings import settings

logger = logging.getLogger(__name__)

_redis_client = None

AUTH_FAILURE_MESSAGE = "Redis authentication failed - check REDIS_PASSWORD_FILE / REDIS_PASSWORD"
_AUTH_REPLY_PREFIXES = ("NOAUTH", "WRONGPASS", "NOPERM", "ERR INVALID PASSWORD", "ERR AUTH", "ERR CLIENT SENT AUTH")
_AUTH_LOG_INTERVAL_SECONDS = 60.0
_last_auth_log: float | None = None  # None = never logged; 0.0 would depend on monotonic() uptime


def _normalize_password(raw: str, source: str) -> str:
    """
    ONE rule, identical in the Redis startup script (docker-compose.yml) and in
    every client: remove exactly one trailing line feed; the result must be
    non-empty and must not end with CR or LF. An empty, newline-only,
    multi-newline or CRLF-terminated secret is an error everywhere, never
    silently reinterpreted.
    """
    password = raw[:-1] if raw.endswith("\n") else raw
    if not password:
        raise RuntimeError(f"{source} is empty")
    if password[-1] in "\r\n":
        raise RuntimeError(f"{source} must not end with a line break (remove extra newlines or a CRLF)")
    return password


def resolve_redis_password(cfg=settings) -> str:
    """
    The Redis password from REDIS_PASSWORD_FILE (preferred: a Docker secret, so it
    never sits in the environment) or REDIS_PASSWORD. The file is read as raw
    bytes: text mode would translate CRLF to LF and hide what the Redis server
    sees. Errors never include the password. In production a missing password is
    a startup error.
    """
    if cfg.redis_password_file:
        try:
            raw = Path(cfg.redis_password_file).read_bytes().decode("utf-8")
        except OSError as exc:
            raise RuntimeError(f"REDIS_PASSWORD_FILE is set but cannot be read ({type(exc).__name__})") from None
        except UnicodeDecodeError:
            raise RuntimeError("REDIS_PASSWORD_FILE is not valid UTF-8") from None
        return _normalize_password(raw, "REDIS_PASSWORD_FILE")
    if cfg.redis_password:
        return _normalize_password(cfg.redis_password, "REDIS_PASSWORD")
    if cfg.is_production:
        raise RuntimeError("A Redis password is required in production (REDIS_PASSWORD_FILE or REDIS_PASSWORD)")
    return ""


def is_auth_failure(exc: BaseException) -> bool:
    """True when Redis rejected the credential (missing, wrong or insufficient)."""
    if isinstance(exc, AuthenticationError):
        return True
    return str(exc).strip().upper().startswith(_AUTH_REPLY_PREFIXES)


def note_redis_failure(exc: BaseException, operation: str) -> None:
    """
    Cache reads swallow errors so a Redis problem degrades to a cache miss. That
    must not hide a rejected credential (for example after a rotation): log it,
    at most once a minute, naming the operation and never any credential.
    """
    global _last_auth_log
    if not is_auth_failure(exc):
        logger.debug("Redis %s failed: %s", operation, type(exc).__name__)
        return
    now = time.monotonic()
    if _last_auth_log is None or now - _last_auth_log >= _AUTH_LOG_INTERVAL_SECONDS:
        _last_auth_log = now
        logger.error("%s (during %s)", AUTH_FAILURE_MESSAGE, operation)


# Upper bound on the fallback cache. Predictions are ~4 KB each, so this caps the
# fallback at a few tens of MB instead of growing until the container is killed.
_FALLBACK_MAX_ENTRIES = 2000


class InMemoryRedisMock:
    """
    Process-local stand-in used when Redis cannot be reached at startup.

    Bounded and LRU-evicting: entries written but never read again used to sit in
    the map forever, because only the read path removed expired keys.
    Per-process, so with several tasks each keeps its own copy — acceptable for a
    cache, and the reason this is a fallback rather than a design.
    """

    def __init__(self):
        self.cache: OrderedDict[str, tuple[str, float]] = OrderedDict()

    async def ping(self):
        return True

    async def get(self, key: str):
        item = self.cache.get(key)
        if not item:
            return None
        value, expiry = item
        if expiry and time.time() > expiry:
            del self.cache[key]
            return None
        self.cache.move_to_end(key)
        return value

    async def setex(self, key: str, ttl: int, value: str):
        self.cache[key] = (value, time.time() + ttl)
        self.cache.move_to_end(key)
        while len(self.cache) > _FALLBACK_MAX_ENTRIES:
            self.cache.popitem(last=False)
        return True

    async def aclose(self):
        self.cache.clear()


def get_redis() -> aioredis.Redis:
    """Return the module-level Redis client (initialized on startup)."""
    global _redis_client
    if _redis_client is None:
        raise RuntimeError("Redis client has not been initialized. Call init_redis() first.")
    return _redis_client


async def init_redis() -> aioredis.Redis:
    """Create the Redis connection pool and verify connectivity."""
    global _redis_client

    # Host, port and password are separate arguments, never a URL, so a password
    # may contain any character.
    client = aioredis.Redis(
        host=settings.redis_host,
        port=settings.redis_port,
        password=resolve_redis_password() or None,
        encoding="utf-8",
        decode_responses=True,
        socket_connect_timeout=2,
        socket_timeout=2,
        retry_on_timeout=False,
    )

    try:
        await client.ping()
        _redis_client = client
        logger.info("Redis connected at %s:%s", settings.redis_host, settings.redis_port)
    except Exception as exc:
        if is_auth_failure(exc):
            # A rejected credential is a configuration error, not an outage. Falling
            # back to a per-process cache would hide it (and multiply upstream calls).
            logger.error("%s", AUTH_FAILURE_MESSAGE)
            await client.aclose()
            raise RuntimeError(AUTH_FAILURE_MESSAGE) from None
        logger.error("Redis connectivity failed (%s) — falling back to the in-memory cache", type(exc).__name__)
        _redis_client = InMemoryRedisMock()

    return _redis_client


async def close_redis() -> None:
    """Close the Redis connection pool gracefully."""
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None
        logger.info("Redis connection closed")
