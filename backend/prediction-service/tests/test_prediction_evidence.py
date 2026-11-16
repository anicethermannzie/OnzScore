"""The explanation must describe the exact sample scored by the model."""
import pytest

from src.algorithm.home_away_analyzer import analyze_home_performance, venue_record
from src.algorithm.predictor import predict
from src.algorithm.weights import NEUTRAL_SCORE


def build(home, away):
    return predict(fixture_id=1, home_team_id=1, away_team_id=2,
                   home_team_name="Gibraltar", away_team_name="Malta",
                   league_id=5, season=2026, home_team_stats=home,
                   away_team_stats=away, h2h_fixtures=[], odds_response=[])


def test_three_matches_are_not_reported_as_five():
    result = build({"form": "DDL"}, {"form": "WDW"})
    assert result.factors.evidence.home.form == "DDL"
    assert result.factors.evidence.away.form == "WDW"
    assert result.factors.home_form_score == round(2 / 9, 4)
    assert result.factors.away_form_score == round(7 / 9, 4)
    assert result.factors.home_odds_probability is None
    assert result.factors.away_odds_probability is None


def test_venue_and_overall_form_are_different_explicit_samples():
    stats = {"form": "WWDDL", "fixtures": {"wins": {"home": 0}, "played": {"home": 3}}}
    result = build(stats, {})
    assert result.factors.home_form_score == round(8 / 15, 4)
    assert result.factors.evidence.home.form == "WWDDL"
    assert result.factors.evidence.home.venue.model_dump() == {"wins": 0, "played": 3}
    assert result.factors.home_home_win_rate == 0


@pytest.mark.parametrize("wins,played", [(None, 3), (0, 0), (2, None), (4, 3), (-1, 3)])
def test_unknown_or_invalid_venue_record_is_not_a_zero_percent_fact(wins, played):
    stats = {"fixtures": {"wins": {"home": wins}, "played": {"home": played}}}
    assert venue_record(stats, "home") is None
    assert analyze_home_performance(stats) == NEUTRAL_SCORE


def test_snapshot_survives_serialization_without_refetching_live_stats():
    result = build({"form": "WW"}, {"form": "L"})
    restored = type(result).model_validate_json(result.model_dump_json())
    assert restored.factors.evidence.home.form == "WW"
    assert restored.factors.evidence.away.form == "L"
