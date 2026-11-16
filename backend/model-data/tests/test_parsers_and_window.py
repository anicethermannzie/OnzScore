from datetime import date, datetime, time, timezone

from model_data import parsers
from model_data.config import parse_window
from model_data.scheduler import in_window, next_window_start, window_end

from .conftest import fixture_item, odds_item, stats_response

UTC = timezone.utc


def test_season_starts_in_july_to_august():
    assert parsers.season_for(date(2026, 11, 16)) == 2026
    assert parsers.season_for(date(2027, 3, 1)) == 2026
    assert parsers.season_for(date(2026, 8, 15)) == 2026
    assert parsers.season_for(date(2026, 6, 30)) == 2025


def test_statistics_keep_everything_and_extract_xg_and_shots():
    row = parsers.parse_stats(10, stats_response()[0])
    assert row["xg"] == 0.33 and row["shots"] == 7 and row["shots_on_target"] == 4
    assert row["stats"]["Ball Possession"] == "69%"        # raw value kept as published
    assert row["stats"]["Red Cards"] is None


def test_missing_xg_is_none_not_zero():
    item = {"team": {"id": 1}, "statistics": [{"type": "Total Shots", "value": 5}]}
    assert parsers.parse_stats(10, item)["xg"] is None


def test_fixture_row():
    row = parsers.parse_fixture(fixture_item(7, 39, 2024))
    assert (row["fixture_id"], row["league_id"], row["season"], row["status"]) == (7, 39, 2024, "FT")
    assert (row["home_goals"], row["away_goals"], row["ht_home_goals"], row["ht_away_goals"]) == (2, 1, 1, 0)
    assert row["kickoff"].tzinfo is not None


def test_injury_without_a_fixture_is_ignored():
    assert parsers.parse_injury({"player": {"id": 1}, "team": {"id": 2}, "fixture": {}, "league": {"id": 39, "season": 2024}}) is None


def test_odds_are_decimal_prices_per_bookmaker():
    kickoff = int(datetime(2026, 11, 21, 15, 0, tzinfo=UTC).timestamp())
    rows = parsers.parse_odds(odds_item(1, 39, kickoff), datetime(2026, 11, 16, 2, 0, tzinfo=UTC))
    assert [r["bookmaker"] for r in rows] == ["William Hill", "Bet365"]
    first = rows[0]
    assert (str(first["home_odd"]), str(first["draw_odd"]), str(first["away_odd"])) == ("1.73", "3.80", "4.40")
    assert (str(first["over25_odd"]), str(first["btts_yes_odd"])) == ("1.90", "1.70")


def test_no_odds_are_kept_once_the_match_has_kicked_off():
    kickoff = datetime(2026, 11, 21, 15, 0, tzinfo=UTC)
    item = odds_item(1, 39, int(kickoff.timestamp()))
    assert parsers.parse_odds(item, kickoff) == []                                   # exactly at kick-off
    assert parsers.parse_odds(item, datetime(2026, 11, 21, 15, 1, tzinfo=UTC)) == []  # after


def test_window_parsing_and_membership():
    window = parse_window("01:00-05:00")
    assert in_window(datetime(2026, 11, 16, 1, 0, tzinfo=UTC), window)
    assert in_window(datetime(2026, 11, 16, 4, 59, tzinfo=UTC), window)
    assert not in_window(datetime(2026, 11, 16, 5, 0, tzinfo=UTC), window)
    assert not in_window(datetime(2026, 11, 16, 12, 0, tzinfo=UTC), window)


def test_window_that_wraps_midnight():
    window = (time(22, 0), time(2, 0))
    assert in_window(datetime(2026, 11, 16, 23, 0, tzinfo=UTC), window)
    assert in_window(datetime(2026, 11, 17, 1, 0, tzinfo=UTC), window)
    assert not in_window(datetime(2026, 11, 16, 12, 0, tzinfo=UTC), window)


def test_next_opening_and_closing():
    window = parse_window("01:00-05:00")
    noon = datetime(2026, 11, 16, 12, 0, tzinfo=UTC)
    assert next_window_start(noon, window) == datetime(2026, 11, 17, 1, 0, tzinfo=UTC)
    assert window_end(datetime(2026, 11, 16, 2, 0, tzinfo=UTC), window) == datetime(2026, 11, 16, 5, 0, tzinfo=UTC)
    # strictly after: standing exactly at the opening means "tomorrow", so a finished night is never repeated
    assert next_window_start(datetime(2026, 11, 16, 1, 0, tzinfo=UTC), window) == datetime(2026, 11, 17, 1, 0, tzinfo=UTC)


async def test_outside_the_night_window_nothing_is_done_and_no_database_is_opened(monkeypatch):
    from model_data import scheduler
    from .conftest import make_settings

    monkeypatch.setattr(scheduler, "utc_now", lambda: datetime(2026, 11, 16, 12, 0, tzinfo=UTC))

    async def boom(*_a, **_k):  # would fail loudly if the job tried to connect
        raise AssertionError("must not connect outside the window")

    monkeypatch.setattr(scheduler, "connect", boom)
    result = await scheduler.night(make_settings())
    assert result == {"odds": "outside_window", "backfill": "outside_window"}
