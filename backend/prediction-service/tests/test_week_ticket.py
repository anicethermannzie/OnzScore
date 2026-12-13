from datetime import date, datetime, timedelta, timezone
from unittest.mock import AsyncMock
import os

import pytest

from src.services import week_ticket, ticket_record
from src.services.ticket_generator import _BetOption
from tests.test_weekend_ticket import db, needs_db  # noqa: F401

NOW = datetime(2026, 12, 3, 12, tzinfo=timezone.utc)


def test_ci_does_not_silently_skip_database_integrity():
    if os.environ.get('CI'):
        assert os.environ.get('TEST_DATABASE_URL'), 'CI must run Week Ticket integrity checks against PostgreSQL'


def option(fid, market, probability, day=4):
    return _BetOption(fid, f"H{fid} vs A{fid}", "L", datetime(2026, 12, day, 18, tzinfo=timezone.utc),
                      market, market, probability, 1.8)


def test_utc_dates_show_upcoming_or_current_weekend():
    expected = [date(2026, 12, day) for day in (4, 5, 6)]
    for day in range(1, 7):
        assert week_ticket.dates_for(date(2026, 12, day)) == expected
    assert week_ticket.dates_for(date(2026, 12, 7))[0] == date(2026, 12, 11)


def test_forecast_budget_is_shared_across_days_even_when_friday_has_more_games():
    slates = [[1, 2, 3, 10], [4, 5, 6], [7, 8, 9]]
    assert week_ticket.interleave_slates(slates) == [1, 4, 7, 2, 5, 8, 3, 6, 9, 10]
    assert week_ticket.interleave_slates([[], [], []]) == []


def test_three_required_markets_and_distinct_matches_maximise_joint_probability(monkeypatch):
    choices = [option(1, 'home_win', .95), option(1, 'btts_yes', .9),
               option(2, 'home_win', .94), option(2, 'btts_yes', .6),
               option(3, 'over_2_5', .8), option(4, 'dc_1x', .99), option(5, 'under_2_5', .99)]
    monkeypatch.setattr(week_ticket, '_flatten', lambda _: choices)
    selected = week_ticket.select_day([], NOW)
    assert [(o.fixture_id, o.market) for o in selected] == [(2, 'home_win'), (1, 'btts_yes'), (3, 'over_2_5')]


def test_missing_category_or_started_match_never_produces_a_partial_ticket(monkeypatch):
    choices = [option(1, 'away_win', .8), option(2, 'btts_yes', .8), option(3, 'over_2_5', .8)]
    monkeypatch.setattr(week_ticket, '_flatten', lambda _: choices)
    assert week_ticket.select_day([], NOW + timedelta(days=3)) is None
    monkeypatch.setattr(week_ticket, '_flatten', lambda _: choices[:2])
    assert week_ticket.select_day([], NOW) is None


def test_an_early_losing_leg_never_reveals_remaining_vip_picks():
    from src.services.entitlements import limit_weekend
    view = {'days': [{'status': 'lost', 'ticket': {'id': 'week', 'legs': [
        {'fixture_id': 1, 'result': 'lost'}, {'fixture_id': 2, 'result': 'pending', 'match': 'VIP secret'}]}}]}
    free, _ = limit_weekend(view, 'free')
    assert 'VIP secret' not in str(free)
    assert free['days'][0]['ticket']['legs'] == []


@pytest.mark.asyncio
async def test_week_ticket_waits_for_all_nine_results_and_void_is_not_a_success(monkeypatch):
    from src.models.prediction import Ticket
    choices = [option(i, 'home_win', .8).to_leg() for i in range(1, 10)]
    ticket = Ticket(id='week', tier=week_ticket.TIER, name='Week Ticket', emoji='', description='', legs=choices,
                    combined_odds=10, combined_probability=.1, potential_return_per_unit=10, confidence='low')
    pool = AsyncMock()
    pool.fetch.return_value = [{'ticket_date': date(2026, 12, 4), 'tier': week_ticket.TIER, 't': ticket.model_dump_json()}]
    monkeypatch.setattr(ticket_record, 'get_pool', lambda: pool)
    grader = AsyncMock(return_value=['lost'] + ['pending'] * 8)
    monkeypatch.setattr(ticket_record, 'grade_legs', grader)
    await ticket_record.grade_open_tickets()
    assert pool.execute.call_args.args[-1] == 'pending'
    grader.return_value = ['won'] * 8 + ['void']
    await ticket_record.grade_open_tickets()
    assert pool.execute.call_args.args[-1] == 'void'
    grader.return_value = ['won'] * 9
    await ticket_record.grade_open_tickets()
    assert pool.execute.call_args.args[-1] == 'won'


@pytest.mark.asyncio
async def test_public_alerts_include_real_denominator_pending_count_and_no_losing_only_day(monkeypatch):
    pool = AsyncMock()
    day = date(2026, 12, 4)
    pool.fetch.return_value = [dict(ticket_date=day, tier=tier, status=status, graded_at=NOW if status != 'pending' else None)
                              for tier, status in [('ultra_safe', 'won'), ('safe', 'won'), ('moderate', 'lost'), ('risky', 'pending')]]
    monkeypatch.setattr(week_ticket, 'get_pool', lambda: pool)
    events = await week_ticket.announcements()
    assert len(events) == 1
    assert (events[0]['won'], events[0]['total'], events[0]['pending']) == (2, 4, 1)
    assert events[0]['tiers'] == ['ultra_safe', 'safe']
    for row in pool.fetch.return_value:
        row['status'] = 'lost'
    assert await week_ticket.announcements() == []


@needs_db
@pytest.mark.asyncio
async def test_real_database_publishes_all_nine_once_and_does_not_rebuild(db, monkeypatch):  # noqa: F811
    import json
    from src.services import prediction_service as ps
    from src.services.match_data_service import match_data_service
    from src.services.entitlements import limit_weekend

    # A future Thursday keeps this test independent from the real DB clock.
    now = datetime.now(timezone.utc) + timedelta(days=14)
    now += timedelta(days=(3 - now.weekday()) % 7)
    dates = week_ticket.dates_for(now.date())
    options = {}
    for index, day in enumerate(dates):
        options[day.isoformat()] = [
            _BetOption(index * 3 + i, 'Home vs Away', 'L',
                       datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc) + timedelta(hours=18),
                       market, market, .8, 1.8)
            for i, market in enumerate(('home_win', 'btts_yes', 'over_2_5'), start=1)
        ]
    fetch = AsyncMock(side_effect=lambda day, tz: {'club': [{'fixture': {'id': opt.fixture_id}} for opt in options[day]]})
    monkeypatch.setattr(match_data_service, 'get_fixtures_by_date', fetch)
    monkeypatch.setattr(ps, '_upcoming', lambda fixtures, _: fixtures)
    by_id = {opt.fixture_id: opt for group in options.values() for opt in group}
    gather = AsyncMock(side_effect=lambda fixtures, _: [by_id[fx['fixture']['id']] for fx in fixtures])
    monkeypatch.setattr(ps, '_gather_predictions', gather)
    monkeypatch.setattr(week_ticket, '_flatten', lambda items: items)
    await week_ticket.publish(now)
    first = await db.fetchval('SELECT ticket::text FROM ticket_ledger WHERE tier=$1', week_ticket.TIER)
    assert len(json.loads(first)['legs']) == 9
    await week_ticket.publish(now + timedelta(hours=1))
    assert await db.fetchval('SELECT ticket::text FROM ticket_ledger WHERE tier=$1', week_ticket.TIER) == first
    assert fetch.call_count == 3
    assert [fx['fixture']['id'] for fx in gather.call_args.args[0]][:3] == [1, 4, 7]
    view = await week_ticket.view(dates[0])
    assert [len(day['ticket']['legs']) for day in view['days']] == [3, 3, 3]
    free, limited = limit_weekend(view, 'free')
    assert limited and all(not day['ticket']['legs'] for day in free['days'])
    assert all(len(day['ticket']['legs']) == 3 for day in view['days'])
