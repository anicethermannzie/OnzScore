"""Connection and migrations for the model database."""

from __future__ import annotations

import json
import logging
from pathlib import Path

import asyncpg

logger = logging.getLogger("model_data.db")

MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"
MIGRATIONS_TABLE = "model_schema_migrations"
MIGRATION_LOCK_KEY = 727_402  # distinct from prediction-service (727_401)


async def connect(url: str, *, application_name: str = "model-data", **kwargs) -> asyncpg.Connection:
    conn = await asyncpg.connect(url, server_settings={"application_name": application_name, **kwargs.pop("server_settings", {})}, **kwargs)
    # JSONB columns take and return Python objects.
    await conn.set_type_codec("jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")
    return conn


async def run_migrations(conn: asyncpg.Connection, migrations_dir: Path = MIGRATIONS_DIR) -> list[str]:
    """Apply every file not yet recorded, in name order, each in its own transaction, under an advisory lock.
    Replayable: running it again does nothing. Returns what this call applied."""
    applied: list[str] = []
    await conn.execute("SELECT pg_advisory_lock($1)", MIGRATION_LOCK_KEY)
    try:
        await conn.execute(
            f"CREATE TABLE IF NOT EXISTS {MIGRATIONS_TABLE} (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())"
        )
        done = {r["version"] for r in await conn.fetch(f"SELECT version FROM {MIGRATIONS_TABLE}")}
        for path in sorted(migrations_dir.glob("*.sql")):
            if path.name in done:
                continue
            async with conn.transaction():
                await conn.execute(path.read_text(encoding="utf-8"))
                await conn.execute(f"INSERT INTO {MIGRATIONS_TABLE} (version) VALUES ($1)", path.name)
            applied.append(path.name)
            logger.info("Applied migration %s", path.name)
    finally:
        await conn.execute("SELECT pg_advisory_unlock($1)", MIGRATION_LOCK_KEY)
    return applied
