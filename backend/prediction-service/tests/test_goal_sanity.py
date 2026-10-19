"""Expected goals stay footballing: no 7-goal forecasts from thin samples."""

from src.algorithm.goals_analyzer import MAX_TEAM_XG, MAX_TOTAL_XG, MIN_TEAM_XG, calculate_expected_goals
from src.algorithm.over_under_analyzer import analyze_over_under
from src.algorithm.btts_total_goals_combo_analyzer import analyze_btts_total_goals_combo
from src.algorithm.btts_analyzer import analyze_btts
from src.services import ticket_generator


def _stats(scored: float, conceded: float, played: int) -> dict:
    return {
        "fixtures": {"played": {"total": played}},
        "goals": {"for": {"average": {"total": str(scored)}}, "against": {"average": {"total": str(conceded)}}},
    }


def test_two_lopsided_games_do_not_make_a_goal_fest():
    # Before the fix: (4/1.5) * (3.5/1.5) * 1.5 = 9.3 expected goals for the home side.
    home, away = calculate_expected_goals(_stats(4.0, 0.5, 2), _stats(1.0, 3.5, 2))
    assert home < 3.0 and away < 1.5
    assert home + away < 4.0


def test_long_records_still_count():
    strong = calculate_expected_goals(_stats(2.6, 0.7, 30), _stats(0.8, 2.0, 30))
    assert strong[0] > 2.0 and strong[1] < 1.0


def test_no_games_means_league_average_not_zero():
    home, away = calculate_expected_goals(_stats(0, 0, 0), {})
    assert home == away == 1.5


def test_xg_is_capped_both_ways():
    home, away = calculate_expected_goals(_stats(6.0, 0.0, 200), _stats(0.0, 6.0, 200))
    assert away == MIN_TEAM_XG and home <= MAX_TEAM_XG


def test_extreme_inputs_stay_within_a_real_scoreline():
    home, away = calculate_expected_goals(_stats(5.0, 0.2, 3), _stats(2.0, 4.5, 3))
    assert home + away <= MAX_TOTAL_XG + 1e-9 and home > away
    btts = analyze_btts(home, away, [])
    combo = analyze_btts_total_goals_combo(home, away, btts.btts_yes, btts.btts_no)
    assert combo.btts_yes_over_5_5 < 0.3  # and tickets never offer it at all
    assert analyze_over_under(home, away, []).over_3_5 < 0.65


def test_tickets_never_offer_5_plus_goal_combos():
    opts = [ticket_generator._BetOption(fixture_id=i, match=f"A{i} vs B{i}", league="L", kickoff=None,
                                        market=m, selection=m, probability=0.9, odds=1.5, odds_source="model")
            for i, m in enumerate(["btts_yes_over_5_5", "btts_no_over_4_5", "home_win"])]
    legs = ticket_generator._select_legs(opts, 0.1, 1.2, 1, 3)
    assert [leg.market for leg in legs] == ["home_win"]
