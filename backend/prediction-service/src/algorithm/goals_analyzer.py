"""
Goals analyzer — calculates attack/defense strength and expected goals (xG).

Method:
  attack_strength  = team_avg_goals_scored   / LEAGUE_AVG_GOALS
  defense_weakness = team_avg_goals_conceded / LEAGUE_AVG_GOALS

  home_xG = home_attack_strength  × away_defense_weakness × LEAGUE_AVG_GOALS
  away_xG = away_attack_strength  × home_defense_weakness × LEAGUE_AVG_GOALS

The expected-goals ratio is then mapped to a [0, 1] score for each team.

Two guards keep the numbers footballing ones (without them, two teams with a
couple of lopsided early-season results produced 7-8 expected goals and the
tickets offered "Over 5.5" as a likely outcome):

  * Shrinkage: a team's averages are blended with the league average,
    weighted by matches played — PRIOR_MATCHES of league-average football
    are assumed before the team's own results count. After 2 games a 5-0
    win barely moves the estimate; after 30 games the team's record dominates.
  * Caps: each side's xG is kept within [MIN_TEAM_XG, MAX_TEAM_XG], and the
    match total within MAX_TOTAL_XG (scaled, so the favourite stays the
    favourite).
"""

from src.config.settings import settings


def _parse_avg(value: str | float | int | None) -> float:
    """Safely parse an average value that API-Football returns as a string."""
    try:
        return float(value) if value is not None else 0.0
    except (ValueError, TypeError):
        return 0.0


# Matches of league-average football assumed before a team's own results.
PRIOR_MATCHES = 6
# Per-team expected goals range. Above ~3.5 even mismatches rarely go.
MIN_TEAM_XG = 0.25
MAX_TEAM_XG = 3.0
# Whole-match ceiling: bookmakers' main goal line almost never goes past 4.5.
MAX_TOTAL_XG = 4.2


def _played(team_stats: dict) -> int:
    fixtures = team_stats.get("fixtures") or {}
    played = (fixtures.get("played") or {}).get("total")
    try:
        return max(0, int(played))
    except (TypeError, ValueError):
        return 0


def _shrink(avg: float, played: int, league_avg: float) -> float:
    """Blend a team average with the league average by sample size."""
    return (avg * played + league_avg * PRIOR_MATCHES) / (played + PRIOR_MATCHES)


def _get_strengths(team_stats: dict) -> tuple[float, float]:
    """
    Extract attack and defense weakness for a team from its statistics dict.

    Returns:
        (attack_strength, defense_weakness)  both relative to league average.
    """
    league_avg = settings.league_avg_goals

    goals = team_stats.get("goals", {}) or {}

    raw_scored = _parse_avg(
        (goals.get("for", goals.get("for_", {})) or {}).get("average", {}).get("total")
    )
    raw_conceded = _parse_avg(
        (goals.get("against", {}) or {}).get("average", {}).get("total")
    )
    played = _played(team_stats)
    # No sample at all (stats missing, or the team has not played in this
    # competition yet): league average, not zero goals.
    avg_scored = _shrink(raw_scored, played, league_avg)
    avg_conceded = _shrink(raw_conceded, played, league_avg)

    attack_strength = avg_scored / league_avg if league_avg > 0 else 1.0
    defense_weakness = avg_conceded / league_avg if league_avg > 0 else 1.0

    return attack_strength, defense_weakness


def calculate_expected_goals(
    home_stats: dict,
    away_stats: dict,
) -> tuple[float, float]:
    """
    Estimate expected goals for home and away teams.

    Args:
        home_stats: `response` object from /teams/statistics for the home team.
        away_stats: `response` object from /teams/statistics for the away team.

    Returns:
        (home_xg, away_xg) — raw expected-goals floats (not normalised to [0,1]).
    """
    league_avg = settings.league_avg_goals

    home_attack, home_defense_weakness = _get_strengths(home_stats)
    away_attack, away_defense_weakness = _get_strengths(away_stats)

    # Home team scores against the away team's defensive weakness
    home_xg = home_attack * away_defense_weakness * league_avg
    # Away team scores against the home team's defensive weakness
    away_xg = away_attack * home_defense_weakness * league_avg

    def clamp(x: float) -> float:
        return max(MIN_TEAM_XG, min(MAX_TEAM_XG, x))

    home_xg, away_xg = clamp(home_xg), clamp(away_xg)
    total = home_xg + away_xg
    if total > MAX_TOTAL_XG:
        # Keep who is stronger, scale the size of the scoreline down.
        home_xg, away_xg = home_xg * MAX_TOTAL_XG / total, away_xg * MAX_TOTAL_XG / total
    return home_xg, away_xg


def xg_to_scores(home_xg: float, away_xg: float) -> tuple[float, float]:
    """
    Normalise expected goals into [0, 1] scores for each team.

    Returns:
        (home_goals_score, away_goals_score)
    """
    total = home_xg + away_xg
    if total == 0:
        return 0.5, 0.5
    return home_xg / total, away_xg / total
