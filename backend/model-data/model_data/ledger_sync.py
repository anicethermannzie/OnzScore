"""Copy the production prediction ledger into the model database, through a READ-ONLY role.

The role (see sql/ledger_readonly_role.sql, created by the owner) can only SELECT from the ledger tables.
This module adds a second lock: the session itself is opened read-only, so even a mistake here could not write
to production. Only prediction_ledger is read, and only plain columns (no user data lives there anyway).
"""

from __future__ import annotations

import logging

import asyncpg

from .db import connect

logger = logging.getLogger("model_data.ledger")

COLUMNS = ("fixture_id", "league_id", "kickoff", "predicted", "home_win_prob", "draw_prob", "away_win_prob",
           "model_version", "predicted_at", "actual", "home_goals", "away_goals", "brier", "graded_at", "voided_at")


async def sync(model_conn: asyncpg.Connection, ledger_url: str) -> int:
    ledger = await connect(
        ledger_url,
        application_name="model-data-ledger-sync",
        server_settings={"default_transaction_read_only": "on", "statement_timeout": "30000"},
    )
    try:
        rows = await ledger.fetch(f"SELECT {', '.join(COLUMNS)} FROM prediction_ledger")
    finally:
        await ledger.close()
    updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in COLUMNS[1:])
    async with model_conn.transaction():
        await model_conn.executemany(
            f"INSERT INTO md_ledger_predictions ({', '.join(COLUMNS)}, synced_at) VALUES ({', '.join(f'${n + 1}' for n in range(len(COLUMNS)))}, now()) "
            f"ON CONFLICT (fixture_id) DO UPDATE SET {updates}, synced_at = now()",
            [[r[c] for c in COLUMNS] for r in rows],
        )
    logger.info("Ledger copy: %s predictions", len(rows))
    return len(rows)
