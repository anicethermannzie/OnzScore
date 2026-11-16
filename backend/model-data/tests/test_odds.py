from datetime import datetime, timedelta, timezone

import asyncpg
import pytest

from model_data import backfill, odds

from .conftest import NOW


async def collect(rig, **over):
    r = rig(**over)
    api, budget = await r.start()
    return r, await odds.collect(r.conn, api, budget, r.settings)


async def test_collects_one_snapshot_per_bookmaker_for_each_league_and_day(rig, provider, conn):
    _, summary = await collect(rig, leagues=(39, 140), odds_days_ahead=2)
    assert summary.stop_reason == "complete" and summary.calls == 4        # 2 leagues x 2 dates
    # The simulated provider lists the same match (per league) under both dates; the real one never does, and the
    # primary key (fixture, bookmaker, capture time) keeps it once: 2 leagues x 1 match x 2 bookmakers.
    assert await conn.fetchval("SELECT count(*) FROM md_odds_snapshots") == 4
    row = await conn.fetchrow("SELECT * FROM md_odds_snapshots WHERE bookmaker = 'William Hill' ORDER BY league_id LIMIT 1")
    assert (str(row["home_odd"]), str(row["draw_odd"]), str(row["away_odd"])) == ("1.73", "3.80", "4.40")
    assert row["captured_at"] == NOW and row["captured_at"] < row["kickoff"]


async def test_running_twice_the_same_day_costs_nothing_more(rig, provider, conn):
    await collect(rig)
    before = provider.paid_calls
    _, again = await collect(rig)
    assert again.calls == 0 and provider.paid_calls == before


async def test_a_new_day_takes_a_new_snapshot(rig, provider, conn, clock):
    await collect(rig)
    clock.value += timedelta(days=1)
    await collect(rig)
    assert await conn.fetchval("SELECT count(DISTINCT captured_at) FROM md_odds_snapshots") == 2


async def test_a_match_already_under_way_is_never_stored(rig, provider, conn):
    provider.past_odds_fixture = True            # the provider still lists a match that kicked off an hour ago
    await collect(rig)
    assert await conn.fetchval("SELECT count(*) FROM md_odds_snapshots WHERE kickoff <= captured_at") == 0
    assert await conn.fetchval("SELECT count(*) FROM md_odds_snapshots WHERE fixture_id = 3902") == 0


async def test_the_database_itself_refuses_a_snapshot_taken_after_kickoff(conn):
    kickoff = datetime(2026, 11, 21, 15, 0, tzinfo=timezone.utc)
    with pytest.raises(asyncpg.CheckViolationError):
        await conn.execute(
            """INSERT INTO md_odds_snapshots (fixture_id, bookmaker_id, captured_at, league_id, kickoff, bookmaker)
               VALUES (1, 1, $1, 39, $1, 'X')""", kickoff)


async def test_odds_calls_are_counted_apart_and_use_the_reserve_first(rig, provider, conn):
    # cap of 10 a day, reserve 4: odds may use its 4; the backfill is left with 6
    r = rig(quota_divisor=750, odds_daily_reserve=4, odds_days_ahead=2, leagues=(39, 140))
    api, budget = await r.start()
    await odds.collect(conn, api, budget, r.settings)
    assert budget.own["odds"] == 4
    await backfill.plan(conn, r.settings, r.clock().date())
    summary = await backfill.run(conn, api, budget, r.settings)
    assert summary.stop_reason == "daily_cap_reached"
    assert budget.own["backfill"] == 6 and budget.own_total == 10          # never more than the cap, together


async def test_odds_stop_with_the_others_when_production_is_near_the_limit(rig, provider):
    provider.current = 6100
    _, summary = await collect(rig)
    assert summary.stop_reason == "production_near_limit" and provider.paid_calls == 0
