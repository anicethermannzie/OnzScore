"""The read-only ledger role, tested the way it will be used: the SQL file the owner runs, on a database that has
the real ledger tables (built from prediction-service's own migrations) plus tables that must stay invisible."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import asyncpg
import pytest

from model_data import ledger_sync
from model_data.db import connect, run_migrations

BACKEND = Path(__file__).resolve().parents[2]
LEDGER_MIGRATIONS = BACKEND / "prediction-service" / "migrations"
ROLE_SQL = Path(__file__).resolve().parents[1] / "sql" / "ledger_readonly_role.sql"
ROLE, PASSWORD = "onz_model_ro", "test-only-password"
# With the session guard rail on (the default for this role) a write is refused by the session first; with it off,
# only the privileges stand in the way. Either way nothing is written.
REFUSED = (asyncpg.InsufficientPrivilegeError, asyncpg.ReadOnlySQLTransactionError)
WRITES = [
    "INSERT INTO ticket_ledger (ticket_date, tier, ticket, first_kickoff) VALUES (now(), 'x', '{}', now())",
    "UPDATE prediction_ledger SET model_version = 'hacked'",
    "DELETE FROM prediction_ledger",
    "TRUNCATE prediction_ledger",
    "CREATE TABLE sneaky (id int)",
    "ALTER TABLE prediction_ledger ADD COLUMN x int",
    "DROP TABLE prediction_ledger",
    "GRANT SELECT ON users TO onz_model_ro",
]


def role_sql() -> str:
    """The owner runs this with psql (-v ro_password=...); here the two psql-only bits are substituted."""
    text = ROLE_SQL.read_text(encoding="utf-8")
    assert "\\set ON_ERROR_STOP on" in text and ":'ro_password'" in text
    return text.replace("\\set ON_ERROR_STOP on", "").replace(":'ro_password'", f"'{PASSWORD}'")


def as_role(url: str) -> str:
    parts = urlsplit(url)
    return urlunsplit((parts.scheme, f"{ROLE}:{PASSWORD}@{parts.hostname}:{parts.port}", parts.path, "", ""))


@pytest.fixture
async def ledger_url(admin, scratch_url):
    owner = await asyncpg.connect(scratch_url)
    try:
        for path in sorted(LEDGER_MIGRATIONS.glob("*.sql")):
            await owner.execute(path.read_text(encoding="utf-8"))
        await owner.execute("CREATE TABLE users (id SERIAL PRIMARY KEY, email TEXT)")
        await owner.execute("INSERT INTO users (email) VALUES ('someone@example.com')")
        for fixture_id, actual in ((1, "HOME_WIN"), (2, None)):
            await owner.execute(
                """INSERT INTO prediction_ledger (fixture_id, league_id, home_team, away_team, kickoff, predicted, confidence,
                       home_win_prob, draw_prob, away_win_prob, model_version, actual, home_goals, away_goals, is_correct, brier, graded_at)
                   VALUES ($1, 39, 'A', 'B', $2, 'HOME_WIN', 'high', 0.6, 0.25, 0.15, 'v1', $3, $4, $5, $6, $7, $8)""",
                fixture_id, datetime(2026, 11, 1, 15, tzinfo=timezone.utc), actual,
                2 if actual else None, 1 if actual else None, True if actual else None, 0.1 if actual else None,
                datetime(2026, 11, 2, tzinfo=timezone.utc) if actual else None)
        await owner.execute(role_sql())
        yield scratch_url
    finally:
        await owner.execute(f"DROP OWNED BY {ROLE}")     # grants live in this database; the role itself is cluster-wide
        await owner.close()
        await admin.execute(f"DROP ROLE IF EXISTS {ROLE}")


async def test_the_role_reads_the_ledger_and_nothing_else(ledger_url):
    ro = await asyncpg.connect(as_role(ledger_url))
    try:
        assert await ro.fetchval("SELECT count(*) FROM prediction_ledger") == 2
        assert await ro.fetchval("SELECT count(*) FROM ticket_ledger") == 0
        for table in ("user_picks", "user_coupons", "users"):      # personal or private data: not granted
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await ro.fetch(f"SELECT * FROM {table}")
        for statement in WRITES:                                   # no writes, no schema changes
            with pytest.raises(REFUSED):
                await ro.execute(statement)
    finally:
        await ro.close()


async def test_switching_read_only_off_in_the_session_does_not_unlock_writes(ledger_url):
    """default_transaction_read_only is only a guard rail: the privileges are the lock."""
    ro = await asyncpg.connect(as_role(ledger_url))
    try:
        assert await ro.fetchval("SHOW default_transaction_read_only") == "on"
        await ro.execute("SET default_transaction_read_only = off")
        for statement in WRITES:
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await ro.execute(statement)
        for table in ("user_picks", "user_coupons", "users"):
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await ro.fetch(f"SELECT * FROM {table}")
    finally:
        await ro.close()


async def test_the_role_has_no_special_powers_and_at_most_two_connections(ledger_url, admin):
    flags = await admin.fetchrow(
        "SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolconnlimit, rolcanlogin FROM pg_roles WHERE rolname = $1", ROLE)
    assert not any((flags["rolsuper"], flags["rolcreatedb"], flags["rolcreaterole"], flags["rolreplication"], flags["rolbypassrls"]))
    assert flags["rolcanlogin"] and flags["rolconnlimit"] == 2
    first, second = await asyncpg.connect(as_role(ledger_url)), await asyncpg.connect(as_role(ledger_url))
    try:
        with pytest.raises(asyncpg.TooManyConnectionsError):
            await asyncpg.connect(as_role(ledger_url))
    finally:
        await first.close()
        await second.close()


async def test_the_privilege_report_from_the_sql_file_comment(ledger_url, admin):
    owner = await asyncpg.connect(ledger_url)
    try:
        row = await owner.fetchrow(
            f"""SELECT has_table_privilege('{ROLE}', 'prediction_ledger', 'SELECT') AS ledger_select,
                       has_table_privilege('{ROLE}', 'prediction_ledger', 'INSERT') AS ledger_insert,
                       has_table_privilege('{ROLE}', 'user_picks', 'SELECT') AS picks_select,
                       has_table_privilege('{ROLE}', 'users', 'SELECT') AS users_select""")
    finally:
        await owner.close()
    assert dict(row) == {"ledger_select": True, "ledger_insert": False, "picks_select": False, "users_select": False}


async def test_the_sql_file_never_touches_public_or_existing_roles():
    sql = re.sub(r"--.*", "", ROLE_SQL.read_text(encoding="utf-8"))   # statements only, comments removed
    assert not re.search(r"\b(TO|FROM)\s+PUBLIC\b", sql, re.I) and "REVOKE" not in sql.upper()
    assert not re.search(r"ALTER\s+ROLE\s+(?!onz_model_ro)", sql, re.I) and not re.search(r"DROP\s+ROLE", sql, re.I)


async def test_the_ledger_copy_goes_through_the_role_and_is_repeatable(ledger_url, conn):
    assert await ledger_sync.sync(conn, as_role(ledger_url)) == 2
    assert await ledger_sync.sync(conn, as_role(ledger_url)) == 2        # again: same rows, no duplicates
    rows = await conn.fetch("SELECT fixture_id, actual, brier FROM md_ledger_predictions ORDER BY fixture_id")
    assert [(r["fixture_id"], r["actual"]) for r in rows] == [(1, "HOME_WIN"), (2, None)]
    assert rows[0]["brier"] == pytest.approx(0.1)


async def test_the_ledger_copy_session_is_read_only_even_with_a_powerful_login(scratch_url, ledger_url, monkeypatch):
    """Belt and braces: whatever role the URL carries, the session is opened read-only."""
    seen = {}
    real = ledger_sync.connect

    async def spy(url, **kw):
        c = await real(url, **kw)
        seen["ro"] = await c.fetchval("SHOW default_transaction_read_only")
        with pytest.raises(asyncpg.ReadOnlySQLTransactionError):
            await c.execute("UPDATE prediction_ledger SET model_version = 'x'")
        return c

    monkeypatch.setattr(ledger_sync, "connect", spy)
    model = await connect(scratch_url)           # any database will do as the destination here
    try:
        await run_migrations(model)
        await ledger_sync.sync(model, ledger_url)   # ledger_url is the OWNER's url: it could write, the session still cannot
    finally:
        await model.close()
    assert seen["ro"] == "on"
