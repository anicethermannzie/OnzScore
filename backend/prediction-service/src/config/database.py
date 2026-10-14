"""
PostgreSQL connection pool and schema migrations for the prediction ledger.

The ledger is optional infrastructure: when DB_HOST is unset the pool is never
created, get_pool() returns None, and every caller degrades instead of failing.
A prediction must never be lost because the ledger is unavailable.
"""

import logging
from pathlib import Path

import asyncpg

from src.config.settings import settings

logger = logging.getLogger(__name__)

MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "migrations"

# Own bookkeeping table and lock key: auth-service migrates the same database
# with its own `schema_migrations` table, and the two must never collide.
MIGRATIONS_TABLE = "prediction_schema_migrations"
MIGRATION_LOCK_KEY = 727_401

_pool: asyncpg.Pool | None = None


async def run_migrations(conn: asyncpg.Connection, migrations_dir: Path = MIGRATIONS_DIR) -> list[str]:
    """
    Apply every migration file not yet recorded, in filename order, each in its
    own transaction. A session advisory lock serialises concurrent replicas: the
    first one migrates, the others wait and then find nothing left to do.
    Returns the filenames applied by this call.
    """
    applied: list[str] = []
    await conn.execute("SELECT pg_advisory_lock($1)", MIGRATION_LOCK_KEY)
    try:
        await conn.execute(
            f"""CREATE TABLE IF NOT EXISTS {MIGRATIONS_TABLE} (
                    version    TEXT PRIMARY KEY,
                    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
                )"""
        )
        done = {r["version"] for r in await conn.fetch(f"SELECT version FROM {MIGRATIONS_TABLE}")}
        for path in sorted(migrations_dir.glob("*.sql")):
            if path.name in done:
                continue
            async with conn.transaction():
                await conn.execute(path.read_text(encoding="utf-8"))
                await conn.execute(
                    f"INSERT INTO {MIGRATIONS_TABLE} (version) VALUES ($1)", path.name
                )
            applied.append(path.name)
            logger.info("Applied migration %s", path.name)
    finally:
        await conn.execute("SELECT pg_advisory_unlock($1)", MIGRATION_LOCK_KEY)
    return applied


async def init_database() -> asyncpg.Pool | None:
    """
    Create the pool and migrate. Returns None (ledger disabled) when DB_HOST is
    unset or the database cannot be reached — logged loudly, never raised, so a
    database outage cannot take predictions down with it.
    """
    global _pool
    if not settings.track_record_enabled:
        logger.info("Track record disabled (DB_HOST not set)")
        return None
    try:
        _pool = await asyncpg.create_pool(
            host=settings.db_host,
            port=settings.db_port,
            database=settings.db_name,
            user=settings.db_user,
            password=settings.db_password or None,
            min_size=1,
            max_size=5,
            timeout=settings.db_connect_timeout,
        )
        async with _pool.acquire() as conn:
            await run_migrations(conn)
        logger.info("Track record ledger ready")
    except Exception:
        logger.exception("Track record ledger unavailable — predictions continue without it")
        if _pool is not None:
            await _pool.close()
        _pool = None
    return _pool


def get_pool() -> asyncpg.Pool | None:
    return _pool


def set_pool(pool: asyncpg.Pool | None) -> None:
    """Test hook: install a pool (or None) without going through init_database."""
    global _pool
    _pool = pool


async def close_database() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
    _pool = None
