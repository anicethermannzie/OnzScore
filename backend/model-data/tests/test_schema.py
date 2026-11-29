from model_data.db import MIGRATIONS_DIR, run_migrations

EXPECTED_TABLES = {
    "md_fixtures", "md_fixture_stats", "md_lineups", "md_injuries", "md_odds_snapshots",
    "md_ledger_predictions", "md_tasks", "md_api_usage", "md_runs",
}


async def test_migrations_create_the_schema_and_can_be_replayed(scratch_url):
    from model_data.db import connect
    conn = await connect(scratch_url)
    try:
        assert await run_migrations(conn) == ["001_model_database.sql"]
        assert await run_migrations(conn) == []                                   # replayed: nothing to do
        tables = {r["tablename"] for r in await conn.fetch("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")}
        assert EXPECTED_TABLES <= tables and "model_schema_migrations" in tables
        # No standings table, on purpose: today's table would leak the future into a past match.
        assert not any("standing" in t for t in tables)
    finally:
        await conn.close()


async def test_migration_files_are_numbered_and_idempotent_sql():
    names = sorted(p.name for p in MIGRATIONS_DIR.glob("*.sql"))
    assert names and all(n[:3].isdigit() and n[3] == "_" for n in names)
    for path in MIGRATIONS_DIR.glob("*.sql"):
        text = path.read_text(encoding="utf-8")
        assert "DROP TABLE" not in text.upper()                                    # never destructive
