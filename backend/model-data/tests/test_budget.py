from datetime import timedelta

import pytest

from model_data.budget import Budget, StopRun

from .conftest import Clock, make_settings


def status_of(current: int, limit: int = 7500):
    async def status():
        return current, limit
    return status


async def started(conn, clock, *, current=100, limit=7500, **settings) -> Budget:
    budget = Budget(conn, make_settings(**settings), now=clock)
    await budget.start(status_of(current, limit))
    return budget


async def test_our_share_is_one_third_of_the_daily_limit(conn, clock):
    budget = await started(conn, clock, odds_daily_reserve=0)
    assert budget.own_cap == 2500
    for _ in range(2499):
        budget.own["backfill"] = budget.own.get("backfill", 0) + 1
    budget.check("backfill")                         # the 2,500th call is still allowed
    budget.own["backfill"] += 1
    with pytest.raises(StopRun) as stop:
        budget.check("backfill")
    assert stop.value.reason == "daily_cap_reached"


async def test_the_odds_reserve_is_kept_for_the_odds_collector(conn, clock):
    budget = await started(conn, clock, odds_daily_reserve=100)
    budget.own["backfill"] = 2400                    # 2,400 + the 100 still owed to odds = the cap
    with pytest.raises(StopRun) as stop:
        budget.check("backfill")
    assert stop.value.reason == "daily_cap_reached"
    budget.check("odds")                             # the collector may still spend its reserve
    budget.own["odds"] = 100                         # once it has used it, the backfill gets what is left
    budget.own["backfill"] = 2399
    budget.check("backfill")


async def test_stops_when_the_account_approaches_its_limit(conn, clock):
    budget = await started(conn, clock, current=5999)
    budget.check("backfill")
    with pytest.raises(StopRun) as stop:
        (await started(conn, clock, current=6000)).check("backfill")   # 80 % of 7,500
    assert stop.value.reason == "production_near_limit"


async def test_the_real_time_header_can_stop_us_even_if_status_lags(conn, clock):
    budget = await started(conn, clock, current=100)  # /status says 100 used...
    await budget.record("backfill", remaining_header=1400)  # ...the header says 7,500 - 1,400 = 6,100 used
    with pytest.raises(StopRun) as stop:
        budget.check("backfill")
    assert stop.value.reason == "production_near_limit"


async def test_production_usage_counts_even_when_our_own_is_small(conn, clock):
    budget = await started(conn, clock, current=6500)   # production alone used 6,500
    assert budget.own_total == 0
    with pytest.raises(StopRun):
        budget.check("odds")                             # the odds collector stops too: nobody runs near the limit


async def test_does_not_start_when_the_quota_cannot_be_read(conn, clock):
    async def broken():
        raise RuntimeError("network down")
    budget = Budget(conn, make_settings(), now=clock)
    with pytest.raises(StopRun) as stop:
        await budget.start(broken)
    assert stop.value.reason == "quota_unknown"
    with pytest.raises(StopRun):
        budget.check("backfill")                         # never allowed before a successful start
    with pytest.raises(StopRun) as zero:
        await Budget(conn, make_settings(), now=clock).start(status_of(0, 0))
    assert zero.value.reason == "quota_unknown"


async def test_calls_are_counted_per_day_and_survive_a_restart(conn, clock):
    budget = await started(conn, clock)
    for _ in range(3):
        await budget.record("backfill", None)
    await budget.record("odds", None)
    again = await started(conn, clock)                   # a new process the same night
    assert again.own == {"backfill": 3, "odds": 1}
    clock.value += timedelta(days=1)
    tomorrow = await started(conn, clock)               # the next UTC day starts from zero: it resumes
    assert tomorrow.own_total == 0


async def test_a_run_never_crosses_midnight(conn):
    clock = Clock()
    budget = await started(conn, clock)
    clock.value += timedelta(days=1)
    with pytest.raises(StopRun) as stop:
        budget.check("backfill")
    assert stop.value.reason == "day_rollover"


async def test_per_run_call_limit(conn, clock):
    budget = Budget(conn, make_settings(), now=clock, max_calls=2)
    await budget.start(status_of(0))
    await budget.record("backfill", None)
    await budget.record("backfill", None)
    with pytest.raises(StopRun) as stop:
        budget.check("backfill")
    assert stop.value.reason == "run_call_limit"
