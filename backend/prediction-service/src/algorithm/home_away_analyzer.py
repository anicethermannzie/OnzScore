"""
Home/away analyzer — quantifies venue-specific performance.

Input:  team statistics dict (raw `response` from /teams/statistics)
Output:
  home_win_rate  — fraction of home games won ∈ [0, 1]
  away_win_rate  — fraction of away games won ∈ [0, 1]
"""

from src.algorithm.weights import NEUTRAL_SCORE


def venue_record(team_stats: dict, venue: str) -> dict | None:
    """Missing wins are unknown, not zero; no percentage without a sample."""
    fixtures = team_stats.get("fixtures") or {}
    wins = (fixtures.get("wins") or {}).get(venue)
    played = (fixtures.get("played") or {}).get(venue)
    if (type(wins) is not int or type(played) is not int
            or played <= 0 or wins < 0 or wins > played):
        return None
    return {"wins": wins, "played": played}


def _safe_division(numerator: int | None, denominator: int | None) -> float:
    """Return numerator/denominator, or NEUTRAL_SCORE if denominator is 0/None."""
    if not denominator or denominator == 0:
        return NEUTRAL_SCORE
    return (numerator or 0) / denominator


def analyze_home_performance(team_stats: dict) -> float:
    """
    Calculate the team's win rate when playing at home.

    Args:
        team_stats: `response` object from /teams/statistics.

    Returns:
        float ∈ [0, 1]
    """
    record = venue_record(team_stats, "home")
    return record["wins"] / record["played"] if record else NEUTRAL_SCORE


def analyze_away_performance(team_stats: dict) -> float:
    """
    Calculate the team's win rate when playing away from home.

    Args:
        team_stats: `response` object from /teams/statistics.

    Returns:
        float ∈ [0, 1]
    """
    record = venue_record(team_stats, "away")
    return record["wins"] / record["played"] if record else NEUTRAL_SCORE
