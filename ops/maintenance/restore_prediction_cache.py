"""Recover today's/tomorrow's published snapshots without provider calls.

Run from the prediction-service container with stdin; dry-run by default.
Only missing Redis entries are populated, from a read-only ledger transaction.
"""
import argparse
import asyncio
import json
from datetime import datetime, timedelta, timezone

import asyncpg

from src.config.redis_client import init_redis
from src.config.settings import settings
from src.models.prediction import FullPredictionResult, PredictionResult


def utc(value):
    return value.replace(tzinfo=value.tzinfo or timezone.utc)


async def restore(apply=False):
    now = datetime.now(timezone.utc)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    conn = await asyncpg.connect(host=settings.db_host, port=settings.db_port,
                                database=settings.db_name, user=settings.db_user,
                                password=settings.db_password or None, timeout=5)
    try:
        async with conn.transaction(readonly=True):
            rows = await conn.fetch(
                "SELECT fixture_id,kickoff,snapshot::text AS base,markets_snapshot::text AS full "
                "FROM prediction_ledger WHERE voided_at IS NULL AND kickoff >= $1 AND kickoff < $2 "
                "ORDER BY fixture_id LIMIT 2000", start, start + timedelta(days=2))
    finally:
        await conn.close()
    cache = await init_redis()
    counts = {"apply": apply, "rows": len(rows), "restored": 0, "available": 0, "invalid": 0}
    try:
        for row in rows:
            kickoff = utc(row["kickoff"])
            for column, model, prefix in [("full", FullPredictionResult, "markets"),
                                           ("base", PredictionResult, "prediction")]:
                if not row[column]:
                    continue
                try:
                    result = model.model_validate_json(row[column])
                    if (result.fixture_id != row["fixture_id"] or result.after_kickoff or
                            utc(result.generated_at) >= kickoff or
                            (result.kickoff is not None and utc(result.kickoff) != kickoff)):
                        raise ValueError("Snapshot metadata mismatch")
                except (ValueError, TypeError):
                    counts["invalid"] += 1
                    continue
                key = f"{prefix}:{row['fixture_id']}"
                if await cache.exists(key):
                    counts["available"] += 1
                    continue
                if apply:
                    remaining = int((kickoff - now).total_seconds())
                    ttl = min(21600, remaining) if remaining > 0 else 1800
                    # Keep published probabilities and generation time unchanged.
                    result = result.model_copy(update={"kickoff": kickoff, "cached": True,
                                                       "locked": kickoff <= now})
                    if await cache.set(key, result.model_dump_json(), ex=max(1, ttl), nx=True):
                        counts["restored"] += 1
                else:
                    counts["restored"] += 1  # eligible missing entries, not written
        print(json.dumps(counts))
    finally:
        await cache.aclose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    asyncio.run(restore(parser.parse_args().apply))
