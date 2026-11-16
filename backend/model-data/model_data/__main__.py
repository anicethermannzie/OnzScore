"""Command line: python -m model_data <command>

  migrate        apply the database migrations
  status         show the checklist progress and today's API calls (no API call)
  night          odds, then backfill, inside the night window (--force to run now; --max-calls N to cap the run)
  serve          run `night` every day inside the window (what the container does)
  sync-ledger    copy the production ledger through the read-only role (needs LEDGER_DATABASE_URL)
"""

from __future__ import annotations

import argparse
import asyncio
import logging

from . import backfill, ledger_sync, scheduler
from .budget import utc_now
from .config import Settings
from .db import connect, run_migrations


async def _migrate(settings: Settings) -> None:
    conn = await connect(settings.model_database_url)
    try:
        applied = await run_migrations(conn)
        print(f"Applied: {', '.join(applied) if applied else 'nothing (already up to date)'}")
    finally:
        await conn.close()


async def _status(settings: Settings) -> None:
    conn = await connect(settings.model_database_url)
    try:
        await run_migrations(conn)
        print("Checklist:")
        for row in await backfill.progress(conn):
            print(f"  {row['kind']:9} {row['status']:8} {row['n']}")
        today = utc_now().date()
        usage = await conn.fetch("SELECT kind, calls FROM md_api_usage WHERE day = $1", today)
        print(f"API calls today ({today}): " + (", ".join(f"{r['kind']}={r['calls']}" for r in usage) or "0"))
        last = await conn.fetchrow("SELECT kind, started_at, stop_reason, calls_used, tasks_done FROM md_runs ORDER BY id DESC LIMIT 1")
        if last:
            print(f"Last run: {last['kind']} at {last['started_at']:%Y-%m-%d %H:%M} UTC, stopped: {last['stop_reason']}, calls={last['calls_used']}, tasks={last['tasks_done']}")
    finally:
        await conn.close()


async def _sync_ledger(settings: Settings) -> None:
    if not settings.ledger_database_url:
        raise SystemExit("LEDGER_DATABASE_URL is not set (the read-only ledger role has not been provided)")
    conn = await connect(settings.model_database_url)
    try:
        await run_migrations(conn)
        print(f"Copied {await ledger_sync.sync(conn, settings.ledger_database_url)} predictions")
    finally:
        await conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(prog="model_data", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("migrate", "status", "serve", "sync-ledger"):
        sub.add_parser(name)
    night = sub.add_parser("night")
    night.add_argument("--force", action="store_true", help="run now even outside the night window")
    night.add_argument("--max-calls", type=int, help="stop after this many API calls (first runs, smoke tests)")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # its request lines would print query strings
    settings = Settings.from_env()
    settings.require("MODEL_DATABASE_URL")
    if args.command in ("night", "serve"):
        settings.require("RAPID_API_KEY")

    if args.command == "migrate":
        asyncio.run(_migrate(settings))
    elif args.command == "status":
        asyncio.run(_status(settings))
    elif args.command == "sync-ledger":
        asyncio.run(_sync_ledger(settings))
    elif args.command == "night":
        print(asyncio.run(scheduler.night(settings, force=args.force, max_calls=args.max_calls)))
    elif args.command == "serve":
        asyncio.run(scheduler.serve(settings))


if __name__ == "__main__":
    main()
