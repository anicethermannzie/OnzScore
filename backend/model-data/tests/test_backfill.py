from datetime import timedelta

import httpx

from model_data import backfill

# 1 league x seasons (2024 + the running 2026) = 2 x (fixtures + injuries); then stats + lineups per finished match.
# FakeProvider: 3 finished matches per season, plus 1 not-yet-played in 2026 (never fetched in detail).
TOTAL_CALLS = 2 * 2 + (3 + 3) * 2    # 16


async def run_once(rig, **over):
    r = rig(**over)
    api, budget = await r.start()
    await backfill.plan(r.conn, r.settings, r.clock().date())
    return r, await backfill.run(r.conn, api, budget, r.settings), budget


async def test_full_backfill_stores_everything_and_stops_complete(rig, provider, conn):
    _, summary, _ = await run_once(rig)
    assert summary.stop_reason == "complete"
    assert summary.calls == TOTAL_CALLS == provider.paid_calls
    assert await conn.fetchval("SELECT count(*) FROM md_fixtures") == 7
    assert await conn.fetchval("SELECT count(*) FROM md_fixture_stats") == 12   # 6 finished matches x 2 teams
    assert await conn.fetchval("SELECT count(*) FROM md_lineups") == 12
    assert await conn.fetchval("SELECT count(*) FROM md_injuries") == 2
    row = await conn.fetchrow("SELECT xg, shots, shots_on_target, stats FROM md_fixture_stats ORDER BY fixture_id, team_id LIMIT 1")
    assert (row["xg"], row["shots"], row["shots_on_target"]) == (0.33, 7, 4) and row["stats"]["Ball Possession"] == "69%"
    assert await conn.fetchval("SELECT count(*) FROM md_tasks WHERE status <> 'done'") == 0
    assert await conn.fetchval("SELECT calls FROM md_api_usage WHERE kind = 'backfill'") == TOTAL_CALLS


async def test_a_second_run_does_nothing_and_costs_nothing(rig, provider):
    await run_once(rig)
    provider.requests.clear()
    _, again, _ = await run_once(rig)            # same day
    assert again.stop_reason == "complete" and again.calls == 0 and provider.paid_calls == 0


async def test_the_running_season_is_refreshed_the_next_day_but_old_seasons_are_not(rig, provider, clock):
    await run_once(rig)
    provider.requests.clear()
    clock.value += timedelta(days=1)
    _, nxt, _ = await run_once(rig)
    seen = {(path, dict(params).get("season")) for path, params in provider.requests if path in ("/fixtures", "/injuries")}
    assert seen == {("/fixtures", "2026"), ("/injuries", "2026")}      # 2024 is over: never fetched twice
    assert nxt.calls == 2                                               # no new finished matches: only the two refreshes


async def test_stops_at_the_daily_cap_and_resumes_the_next_day_without_repeating(rig, provider, clock, conn):
    # limit 7500 // 750 = a cap of 10 calls a day, no odds reserve
    first_r, first, _ = await run_once(rig, quota_divisor=750, odds_daily_reserve=0)
    assert first.stop_reason == "daily_cap_reached" and first.calls == 10
    clock.value += timedelta(days=1)
    total = first.calls
    for _ in range(5):                                   # a few more nights
        _, nxt, _ = await run_once(rig, quota_divisor=750, odds_daily_reserve=0)
        total += nxt.calls
        if nxt.stop_reason == "complete":
            break
        clock.value += timedelta(days=1)
    assert nxt.stop_reason == "complete"
    # the 2026 refresh tasks are keyed by day, so a multi-day backfill adds a few refresh calls; the point is
    # that no (path, params) pair of the one-off kind was ever requested twice
    requested = [(p, q) for p, q in provider.requests if p in ("/fixtures/statistics", "/fixtures/lineups")]
    assert len(requested) == len(set(requested)) == 12
    assert await conn.fetchval("SELECT count(*) FROM md_fixture_stats") == 12


async def test_stops_before_any_call_when_production_is_near_the_limit(rig, provider, conn):
    provider.current = 6200
    _, summary, _ = await run_once(rig)
    assert summary.stop_reason == "production_near_limit" and summary.calls == 0
    assert provider.paid_calls == 0
    assert await conn.fetchval("SELECT count(*) FROM md_tasks WHERE status = 'pending'") == 4


async def test_stops_when_production_approaches_the_limit_during_the_run(rig, provider):
    provider.remaining_header = 1400                     # the first response already says 6,100 of 7,500 are used
    _, summary, _ = await run_once(rig)
    assert summary.stop_reason == "production_near_limit" and summary.calls == 1


async def test_a_429_ends_the_run_and_keeps_the_task_for_later(rig, provider, conn):
    await run_once(rig, max_calls=4)                     # fixtures and injuries first
    fixture_id = await conn.fetchval("SELECT fixture_id FROM md_tasks WHERE kind = 'stats' ORDER BY fixture_id DESC LIMIT 1")
    provider.override[("/fixtures/statistics", f"fixture={fixture_id}")] = httpx.Response(429, json={})
    _, summary, _ = await run_once(rig)
    assert summary.stop_reason == "api_rate_limited"
    assert await conn.fetchval("SELECT status FROM md_tasks WHERE task_key = $1", f"stats:{fixture_id}") == "pending"


async def test_an_error_on_one_match_is_retried_then_given_up_without_blocking_the_rest(rig, provider, conn):
    await run_once(rig, max_calls=4)
    fixture_id = await conn.fetchval("SELECT fixture_id FROM md_tasks WHERE kind = 'lineups' ORDER BY fixture_id DESC LIMIT 1")
    provider.override[("/fixtures/lineups", f"fixture={fixture_id}")] = httpx.Response(200, json={"errors": {"fixture": "bad id"}, "response": []})
    for _ in range(4):
        _, summary, _ = await run_once(rig)
    task = await conn.fetchrow("SELECT status, attempts, detail FROM md_tasks WHERE task_key = $1", f"lineups:{fixture_id}")
    assert (task["status"], task["attempts"]) == ("failed", 3) and "bad id" in task["detail"]
    assert await conn.fetchval("SELECT count(*) FROM md_lineups") == 10        # the 5 other matches were stored


async def test_an_empty_answer_is_recorded_and_never_asked_again(rig, provider, conn):
    await run_once(rig, max_calls=4)
    fixture_id = await conn.fetchval("SELECT fixture_id FROM md_tasks WHERE kind = 'stats' ORDER BY fixture_id DESC LIMIT 1")
    provider.override[("/fixtures/statistics", f"fixture={fixture_id}")] = httpx.Response(200, json={"errors": [], "response": []})
    await run_once(rig)
    assert await conn.fetchval("SELECT detail FROM md_tasks WHERE task_key = $1", f"stats:{fixture_id}") == "empty"
    provider.requests.clear()
    await run_once(rig)
    assert not [r for r in provider.requests if r[1] == (("fixture", str(fixture_id)),)]


async def test_data_and_done_flag_are_stored_together(rig, provider, conn):
    """A malformed answer must not leave a half-stored task: nothing stored, still pending, run aborted."""
    await run_once(rig, max_calls=4)
    fixture_id = await conn.fetchval("SELECT fixture_id FROM md_tasks WHERE kind = 'stats' ORDER BY fixture_id DESC LIMIT 1")
    provider.override[("/fixtures/statistics", f"fixture={fixture_id}")] = httpx.Response(200, json={"errors": [], "response": [{"statistics": []}]})
    try:
        await run_once(rig)
    except KeyError:
        pass
    assert await conn.fetchval("SELECT status FROM md_tasks WHERE task_key = $1", f"stats:{fixture_id}") == "pending"
    assert await conn.fetchval("SELECT count(*) FROM md_fixture_stats WHERE fixture_id = $1", fixture_id) == 0


async def test_runs_are_recorded_with_their_stop_reason(rig, conn):
    await run_once(rig, quota_divisor=750, odds_daily_reserve=0)
    run = await conn.fetchrow("SELECT kind, stop_reason, calls_used, finished_at FROM md_runs ORDER BY id DESC LIMIT 1")
    assert (run["kind"], run["stop_reason"], run["calls_used"]) == ("backfill", "daily_cap_reached", 10) and run["finished_at"]


async def test_window_closing_stops_between_two_tasks(rig, clock):
    r = rig()
    api, budget = await r.start()
    await backfill.plan(r.conn, r.settings, clock().date())
    summary = await backfill.run(r.conn, api, budget, r.settings, until=clock() - timedelta(minutes=1))
    assert summary.stop_reason == "window_closed" and summary.calls == 0
