"""
Ticket generator service.

Builds 4 risk-tiered betting tickets (Steady / Balanced / Bold / Long Shot)
from a list of fully-predicted fixtures, each aimed at a target combined-odds
band (~2x / ~6x / ~12x / 12x+) rather than a fixed number of legs.

Pipeline:
  1. Flatten all market probabilities from all fixtures into a flat list
     of "bet options", each with fixture_id, market, probability, odds.
  2. For each tier, filter options by minimum probability threshold.
  3. Use a greedy selection ordered by how close each option's odds are to
     the per-leg price the tier would need, repeated across its expected
     leg count, to land on its target — not raw probability order. A slate
     dominated by one-sided fixtures produces hundreds of near-1.00-odds
     "sure thing" legs (e.g. a 95% favorite's Over 0.5 Goals); sorting those
     first starves the selection before it reaches odds that actually move
     the combined price, so a "Steady ~2x" tier would need 9+ near-certainties
     stacked together to get there at all — more legs than "steady" should
     ever mean. Sorting toward the needed per-leg price instead reaches the
     target in a believable number of legs, still gated by the tier's own
     minimum probability floor so nothing reckless gets in.
       - Max 1 leg per fixture.
       - Max 2 legs of the same market type.
       - Stop once the combined odds crosses the tier's target band and the
         minimum leg count is met, or at the tier's max leg count.
  4. If a tier cannot reach its minimum leg count, or never reaches its
     target odds band, from real predictions, it is omitted.
  5. Return Ticket objects ready for the API response.

A ticket is a betting recommendation a customer may stake real money on, so
every leg must correspond to a real fixture with a real computed probability.
This generator previously padded short tiers from a hardcoded list of invented
fixtures; returning fewer tickets is the only acceptable failure mode.
"""

import math
import uuid
from collections import defaultdict
from datetime import datetime
from typing import Optional

from src.models.prediction import FullPredictionResult, Ticket, TicketLeg, TicketTier


# ── Tier configuration ────────────────────────────────────────────────────────
#
# Each tier targets a combined-odds BAND, not a fixed leg count — Steady aims
# near 2x, Balanced near 6x, Bold near 12x, Long Shot above that. Legs are
# stacked safest-first (see _select_legs) until the combined price crosses
# into the band; how many real legs that takes varies day to day with
# whatever fixtures and probabilities actually exist. target_odds is
# (min, max); max is None for Long Shot, which has no ceiling.

TIER_CONFIG: dict[str, dict] = {
    TicketTier.ULTRA_SAFE: {
        "name": "Steady",
        "emoji": "🟢",
        "target_odds": (1.6, 3.0),
        "min_legs": 1,
        "max_legs": 4,
        "min_probability": 0.60,
        "description": "Aims for roughly 2x combined odds from the safest available picks",
    },
    TicketTier.SAFE: {
        "name": "Balanced",
        "emoji": "🔵",
        "target_odds": (4.0, 8.0),
        "min_legs": 2,
        "max_legs": 6,
        "min_probability": 0.45,
        "description": "Aims for roughly 6x combined odds",
    },
    TicketTier.MODERATE: {
        "name": "Bold",
        "emoji": "🟡",
        "target_odds": (9.0, 15.0),
        "min_legs": 3,
        "max_legs": 8,
        "min_probability": 0.30,
        "description": "Aims for roughly 12x combined odds",
    },
    TicketTier.RISKY: {
        "name": "Long Shot",
        "emoji": "🔴",
        "target_odds": (15.0, None),
        "min_legs": 4,
        "max_legs": 10,
        "min_probability": 0.15,
        "description": "Aims for more than 12x combined odds",
    },
}

# Bookmaker margin used to inflate odds slightly above fair value
BOOKMAKER_MARGIN: float = 0.05
MAX_SAME_MARKET: int = 2   # max legs of the same market type per ticket


# ── Human-readable selection labels ──────────────────────────────────────────

_SELECTION_LABELS: dict[str, str] = {
    "home_win":          "{home} to Win",
    "draw":              "{home} vs {away} - Draw",
    "away_win":          "{away} to Win",
    "over_1_5":          "Over 1.5 Goals",
    "under_1_5":         "Under 1.5 Goals",
    "over_2_5":          "Over 2.5 Goals",
    "under_2_5":         "Under 2.5 Goals",
    "over_3_5":          "Over 3.5 Goals",
    "under_3_5":         "Under 3.5 Goals",
    "btts_yes":          "Both Teams to Score - Yes",
    "btts_no":           "Both Teams to Score - No",
    "over_8_5":          "Over 8.5 Corners",
    "under_8_5":         "Under 8.5 Corners",
    "over_9_5":          "Over 9.5 Corners",
    "under_9_5":         "Under 9.5 Corners",
    "over_10_5":         "Over 10.5 Corners",
    "under_10_5":        "Under 10.5 Corners",
    "dc_1x":             "{home} or Draw (1X)",
    "dc_12":             "{home} or {away} (12)",
    "dc_x2":             "Draw or {away} (X2)",
    "home_clean_sheet":  "{home} Clean Sheet",
    "away_clean_sheet":  "{away} Clean Sheet",
    "htft_home_home":    "{home}/{home} (HT/FT)",
    "htft_draw_home":    "Draw/{home} (HT/FT)",
    "htft_away_home":    "{away}/{home} (HT/FT)",
    "htft_home_draw":    "{home}/Draw (HT/FT)",
    "htft_draw_draw":    "Draw/Draw (HT/FT)",
    "htft_away_draw":    "{away}/Draw (HT/FT)",
    "htft_home_away":    "{home}/{away} (HT/FT)",
    "htft_draw_away":    "Draw/{away} (HT/FT)",
    "htft_away_away":    "{away}/{away} (HT/FT)",
    "home_win_ht":       "{home} to Win 1st Half",
    "draw_ht":           "1st Half Draw",
    "away_win_ht":       "{away} to Win 1st Half",
    "home_over_0_5":     "{home} Over 0.5 Goals",
    "home_over_1_5":     "{home} Over 1.5 Goals",
    "home_over_2_5":     "{home} Over 2.5 Goals",
    "away_over_0_5":     "{away} Over 0.5 Goals",
    "away_over_1_5":     "{away} Over 1.5 Goals",
    "away_over_2_5":     "{away} Over 2.5 Goals",
    "home_under_0_5":    "{home} Under 0.5 Goals",
    "home_under_1_5":    "{home} Under 1.5 Goals",
    "home_under_2_5":    "{home} Under 2.5 Goals",
    "away_under_0_5":    "{away} Under 0.5 Goals",
    "away_under_1_5":    "{away} Under 1.5 Goals",
    "away_under_2_5":    "{away} Under 2.5 Goals",
    "home_win_both":     "{home} to Win Both Halves",
    "away_win_both":     "{away} to Win Both Halves",
    "home_win_either":   "{home} to Win Either Half",
    "away_win_either":   "{away} to Win Either Half",
    "home_comeback":     "{home} to Win From Behind",
    "away_comeback":     "{away} to Win From Behind",
    "any_comeback":      "Any Team to Win From Behind",
    "home_dnb":          "{home} Draw No Bet",
    "away_dnb":          "{away} Draw No Bet",
    "home_minus_1":      "{home} -1 Goal",
    "tie_minus_1":       "Handicap Tie -1 Goal",
    "away_plus_1":       "{away} +1 Goal",
    "home_minus_2":      "{home} -2 Goals",
    "tie_minus_2":       "Handicap Tie -2 Goals",
    "away_plus_2":       "{away} +2 Goals",
    "home_minus_3":      "{home} -3 Goals",
    "tie_minus_3":       "Handicap Tie -3 Goals",
    "away_plus_3":       "{away} +3 Goals",
    "btts_yes_home":     "BTTS Yes & {home} Win",
    "btts_yes_draw":     "BTTS Yes & Draw",
    "btts_yes_away":     "BTTS Yes & {away} Win",
    "btts_no_home":      "BTTS No & {home} Win",
    "btts_no_draw":      "BTTS No & Draw",
    "btts_no_away":      "BTTS No & {away} Win",
    "btts_yes_over_2_5":  "BTTS Yes & Over 2.5 Goals",
    "btts_yes_under_2_5": "BTTS Yes & Under 2.5 Goals",
    "btts_yes_over_3_5":  "BTTS Yes & Over 3.5 Goals",
    "btts_yes_under_3_5": "BTTS Yes & Under 3.5 Goals",
    "btts_yes_over_4_5":  "BTTS Yes & Over 4.5 Goals",
    "btts_yes_under_4_5": "BTTS Yes & Under 4.5 Goals",
    "btts_yes_over_5_5":  "BTTS Yes & Over 5.5 Goals",
    "btts_yes_under_5_5": "BTTS Yes & Under 5.5 Goals",
    "btts_no_over_2_5":   "BTTS No & Over 2.5 Goals",
    "btts_no_under_2_5":  "BTTS No & Under 2.5 Goals",
    "btts_no_over_3_5":   "BTTS No & Over 3.5 Goals",
    "btts_no_under_3_5":  "BTTS No & Under 3.5 Goals",
    "btts_no_over_4_5":   "BTTS No & Over 4.5 Goals",
    "btts_no_under_4_5":  "BTTS No & Under 4.5 Goals",
    "btts_no_over_5_5":   "BTTS No & Over 5.5 Goals",
    "btts_no_under_5_5":  "BTTS No & Under 5.5 Goals",
    "home_lead_anytime": "{home} to Lead at Anytime",
    "away_lead_anytime": "{away} to Lead at Anytime",
}

# Lines no ticket recommends, whatever the model says: 5+ and 6+ goal games
# are rare in real football, so a high probability on them means the inputs
# were thin or extreme (early season, lopsided cup ties), not that the match
# will be a goal-fest. They stay visible as markets on the match page.
# Also out: markets a coupon could not be graded on from the final and
# half-time scores (corners, comebacks, leading at any time) — every coupon
# leg must be checkable afterwards (see services/ticket_record.py).
_NEVER_IN_TICKETS: frozenset[str] = frozenset({
    "btts_yes_over_4_5", "btts_yes_over_5_5",
    "btts_no_over_4_5", "btts_no_over_5_5",
    "over_8_5", "over_9_5", "over_10_5",
    "home_comeback", "away_comeback", "any_comeback",
    "home_lead_anytime", "away_lead_anytime",
})

# Market-type grouping for diversity enforcement
_MARKET_GROUP: dict[str, str] = {
    "home_win": "1x2", "draw": "1x2", "away_win": "1x2",
    "over_1_5": "over_under", "under_1_5": "over_under",
    "over_2_5": "over_under", "under_2_5": "over_under",
    "over_3_5": "over_under", "under_3_5": "over_under",
    "btts_yes": "btts", "btts_no": "btts",
    "over_8_5": "corners", "under_8_5": "corners",
    "over_9_5": "corners", "under_9_5": "corners",
    "over_10_5": "corners", "under_10_5": "corners",
    "dc_1x": "double_chance", "dc_12": "double_chance", "dc_x2": "double_chance",
    "home_clean_sheet": "clean_sheet", "away_clean_sheet": "clean_sheet",
}

# Broader theme behind each market_group, for ticket-wide diversity. Several
# distinct market_groups are really the same underlying read on a fixture
# wearing a different label — e.g. a heavy favourite's handicap line and its
# "Team Over 0.5 Goals" line both just say "this team dominates". Capping at
# the market_group level alone let a ticket end up as 3 different-looking
# legs that were all effectively the same bet on a lopsided fixture.
_MARKET_FAMILY: dict[str, str] = {
    "1x2": "result",
    "double_chance": "result",
    "halftime_result": "result",
    "halftime_fulltime": "result",
    "draw_no_bet": "result",
    "over_under": "goals",
    "btts": "goals",
    "btts_result": "goals",
    "btts_total_goals": "goals",
    "correct_score": "goals",
    "team_total_goals": "margin",
    "handicap": "margin",
    "win_both_halves": "margin",
    "win_either_half": "margin",
    "lead_at_anytime": "margin",
    "clean_sheet": "defense",
    "corners": "corners",
    "win_from_behind": "comeback",
}

MAX_SAME_FAMILY: int = 2   # ticket-wide cap, coarser than MAX_SAME_MARKET


# ── Odds calculation ──────────────────────────────────────────────────────────

def _prob_to_odds(probability: float) -> float:
    """Convert probability to decimal odds with 5% bookmaker margin."""
    if probability <= 0:
        return 99.0
    # Apply margin: inflate the fair probability by margin before converting back
    margined_prob = probability * (1.0 - BOOKMAKER_MARGIN)
    if margined_prob <= 0:
        return 99.0
    return round(1.0 / margined_prob, 2)


# ── Bet option dataclass ──────────────────────────────────────────────────────

class _BetOption:
    __slots__ = (
        "fixture_id", "match", "league", "kickoff",
        "market", "market_group", "family", "selection", "probability", "odds", "odds_source",
    )

    def __init__(
        self,
        fixture_id: int,
        match: str,
        league: str,
        kickoff: Optional[datetime],
        market: str,
        selection: str,
        probability: float,
        odds: float,
        odds_source: str = "model",
    ):
        self.fixture_id = fixture_id
        self.match = match
        self.league = league
        self.kickoff = kickoff
        self.market = market
        self.selection = selection
        self.probability = probability
        self.odds = odds
        self.odds_source = odds_source

        # Dynamic prefix/suffix market group classification
        if market.startswith("correct_score_"):
            self.market_group = "correct_score"
        elif market.startswith("htft_"):
            self.market_group = "halftime_fulltime"
        elif market.endswith("_ht"):
            self.market_group = "halftime_result"
        elif ("over_" in market or "under_" in market) and ("home_" in market or "away_" in market):
            self.market_group = "team_total_goals"
        elif market.endswith("_both"):
            self.market_group = "win_both_halves"
        elif market.endswith("_either"):
            self.market_group = "win_either_half"
        elif market.endswith("_comeback") or market == "any_comeback":
            self.market_group = "win_from_behind"
        elif market.endswith("_dnb"):
            self.market_group = "draw_no_bet"
        elif "minus_" in market or "plus_" in market:
            self.market_group = "handicap"
        elif market.startswith("btts_yes_over_") or market.startswith("btts_yes_under_") or market.startswith("btts_no_over_") or market.startswith("btts_no_under_"):
            self.market_group = "btts_total_goals"
        elif market.startswith("btts_yes_") or market.startswith("btts_no_"):
            self.market_group = "btts_result"
        elif market.endswith("_lead_anytime"):
            self.market_group = "lead_at_anytime"
        else:
            self.market_group = _MARKET_GROUP.get(market, market)

        self.family = _MARKET_FAMILY.get(self.market_group, self.market_group)

    def to_leg(self) -> TicketLeg:
        return TicketLeg(
            fixture_id=self.fixture_id,
            match=self.match,
            league=self.league,
            kickoff=self.kickoff,
            market=self.market,
            selection=self.selection,
            probability=self.probability,
            odds=self.odds,
            odds_source=self.odds_source,
        )


# ── Flattening predictions → bet options ─────────────────────────────────────

def _label(market: str, home: str, away: str) -> str:
    if market.startswith("correct_score_"):
        score = market.split("correct_score_")[1].replace("_", "-")
        return f"Correct Score {score}"
    template = _SELECTION_LABELS.get(market, market)
    return template.format(home=home, away=away)


def _flatten(predictions: list[FullPredictionResult]) -> list[_BetOption]:
    """Convert all market probabilities across all predictions to a flat list."""
    options: list[_BetOption] = []

    for pred in predictions:
        home = pred.home_team
        away = pred.away_team
        match = f"{home} vs {away}"
        league = pred.league_name or "Unknown League"
        kickoff = pred.kickoff
        fid = pred.fixture_id

        def add(market: str, prob: float, market_odds: Optional[float] = None) -> None:
            if 0 < prob < 1:  # exclude degenerate probabilities
                if market_odds is not None and market_odds > 1:
                    odds, odds_source = round(market_odds, 2), "market"
                else:
                    odds, odds_source = _prob_to_odds(prob), "model"
                options.append(_BetOption(
                    fixture_id=fid,
                    match=match,
                    league=league,
                    kickoff=kickoff,
                    market=market,
                    selection=_label(market, home, away),
                    probability=round(prob, 4),
                    odds=odds,
                    odds_source=odds_source,
                ))

        # 1x2 — real bookmaker price when this fixture's odds response quoted
        # one, the model-derived estimate otherwise (see predictor._parse_odds).
        add("home_win", pred.home_win, pred.home_market_odds)
        add("draw", pred.draw, pred.draw_market_odds)
        add("away_win", pred.away_win, pred.away_market_odds)

        m = pred.markets

        # Over/Under
        add("over_1_5",  m.over_under.over_1_5)
        add("under_1_5", m.over_under.under_1_5)
        add("over_2_5",  m.over_under.over_2_5)
        add("under_2_5", m.over_under.under_2_5)
        add("over_3_5",  m.over_under.over_3_5)
        add("under_3_5", m.over_under.under_3_5)

        # BTTS
        add("btts_yes", m.btts.btts_yes)
        add("btts_no",  m.btts.btts_no)

        # Corners (only overs — unders are low-probability "safe" bets, avoid duplication)
        add("over_8_5",  m.corners.over_8_5)
        add("over_9_5",  m.corners.over_9_5)
        add("over_10_5", m.corners.over_10_5)

        # Double Chance
        add("dc_1x", m.double_chance.dc_1x)
        add("dc_12", m.double_chance.dc_12)
        add("dc_x2", m.double_chance.dc_x2)

        # Clean Sheet
        add("home_clean_sheet", m.clean_sheet.home_clean_sheet)
        add("away_clean_sheet", m.clean_sheet.away_clean_sheet)

        # Correct Score
        for score, prob in m.correct_score.items():
            score_key = f"correct_score_{score.replace('-', '_')}"
            add(score_key, prob)

        # Halftime/Fulltime
        add("htft_home_home", m.halftime_fulltime.home_home)
        add("htft_draw_home", m.halftime_fulltime.draw_home)
        add("htft_away_home", m.halftime_fulltime.away_home)
        add("htft_home_draw", m.halftime_fulltime.home_draw)
        add("htft_draw_draw", m.halftime_fulltime.draw_draw)
        add("htft_away_draw", m.halftime_fulltime.away_draw)
        add("htft_home_away", m.halftime_fulltime.home_away)
        add("htft_draw_away", m.halftime_fulltime.draw_away)
        add("htft_away_away", m.halftime_fulltime.away_away)

        # Halftime Result
        add("home_win_ht", m.halftime_result.home_win_ht)
        add("draw_ht", m.halftime_result.draw_ht)
        add("away_win_ht", m.halftime_result.away_win_ht)

        # Team Total Goals
        add("home_over_0_5", m.team_total_goals.home_over_0_5)
        add("home_over_1_5", m.team_total_goals.home_over_1_5)
        add("home_over_2_5", m.team_total_goals.home_over_2_5)
        add("away_over_0_5", m.team_total_goals.away_over_0_5)
        add("away_over_1_5", m.team_total_goals.away_over_1_5)
        add("away_over_2_5", m.team_total_goals.away_over_2_5)
        add("home_under_0_5", m.team_total_goals.home_under_0_5)
        add("home_under_1_5", m.team_total_goals.home_under_1_5)
        add("home_under_2_5", m.team_total_goals.home_under_2_5)
        add("away_under_0_5", m.team_total_goals.away_under_0_5)
        add("away_under_1_5", m.team_total_goals.away_under_1_5)
        add("away_under_2_5", m.team_total_goals.away_under_2_5)

        # Win Both Halves
        add("home_win_both", m.win_both_halves.home_win_both)
        add("away_win_both", m.win_both_halves.away_win_both)

        # Win Either Half
        add("home_win_either", m.win_either_half.home_win_either)
        add("away_win_either", m.win_either_half.away_win_either)

        # Win From Behind
        add("home_comeback", m.win_from_behind.home_comeback)
        add("away_comeback", m.win_from_behind.away_comeback)
        add("any_comeback", m.win_from_behind.any_comeback)

        # Draw No Bet
        add("home_dnb", m.draw_no_bet.home_dnb)
        add("away_dnb", m.draw_no_bet.away_dnb)

        # Handicap
        add("home_minus_1", m.handicap.home_minus_1)
        add("tie_minus_1", m.handicap.tie_minus_1)
        add("away_plus_1", m.handicap.away_plus_1)
        add("home_minus_2", m.handicap.home_minus_2)
        add("tie_minus_2", m.handicap.tie_minus_2)
        add("away_plus_2", m.handicap.away_plus_2)
        add("home_minus_3", m.handicap.home_minus_3)
        add("tie_minus_3", m.handicap.tie_minus_3)
        add("away_plus_3", m.handicap.away_plus_3)

        # BTTS + Result Combo
        add("btts_yes_home", m.btts_result.btts_yes_home)
        add("btts_yes_draw", m.btts_result.btts_yes_draw)
        add("btts_yes_away", m.btts_result.btts_yes_away)
        add("btts_no_home", m.btts_result.btts_no_home)
        add("btts_no_draw", m.btts_result.btts_no_draw)
        add("btts_no_away", m.btts_result.btts_no_away)

        # BTTS + Total Goals Combo
        add("btts_yes_over_2_5", m.btts_total_goals.btts_yes_over_2_5)
        add("btts_yes_under_2_5", m.btts_total_goals.btts_yes_under_2_5)
        add("btts_yes_over_3_5", m.btts_total_goals.btts_yes_over_3_5)
        add("btts_yes_under_3_5", m.btts_total_goals.btts_yes_under_3_5)
        add("btts_yes_over_4_5", m.btts_total_goals.btts_yes_over_4_5)
        add("btts_yes_under_4_5", m.btts_total_goals.btts_yes_under_4_5)
        add("btts_yes_over_5_5", m.btts_total_goals.btts_yes_over_5_5)
        add("btts_yes_under_5_5", m.btts_total_goals.btts_yes_under_5_5)
        add("btts_no_over_2_5", m.btts_total_goals.btts_no_over_2_5)
        add("btts_no_under_2_5", m.btts_total_goals.btts_no_under_2_5)
        add("btts_no_over_3_5", m.btts_total_goals.btts_no_over_3_5)
        add("btts_no_under_3_5", m.btts_total_goals.btts_no_under_3_5)
        add("btts_no_over_4_5", m.btts_total_goals.btts_no_over_4_5)
        add("btts_no_under_4_5", m.btts_total_goals.btts_no_under_4_5)
        add("btts_no_over_5_5", m.btts_total_goals.btts_no_over_5_5)
        add("btts_no_under_5_5", m.btts_total_goals.btts_no_under_5_5)

        # Lead At Anytime
        add("home_lead_anytime", m.lead_at_anytime.home_lead_anytime)
        add("away_lead_anytime", m.lead_at_anytime.away_lead_anytime)

    return options


# ── Greedy leg selection ──────────────────────────────────────────────────────

def _select_legs(
    options: list[_BetOption],
    min_prob: float,
    target_min_odds: float,
    min_legs: int,
    max_legs: int,
) -> list[_BetOption]:
    """
    Greedily build one ticket toward a target combined-odds band.

    Candidates are ordered by how close their own odds are to the per-leg
    price this tier needs — target_min_odds taken to the power of
    1/avg_legs — not by raw probability. Sorting safest-first instead
    exhausts the pool of near-certain, low-information legs (a big
    favourite's "Over 0.5 Goals" at odds 1.02) long before reaching
    anything that actually moves the combined price, which on a slate full
    of one-sided fixtures means never reaching the target within a leg
    count anyone would call "Steady". Ties go to the safer option.

    Selection stops once the combined odds has crossed target_min_odds AND
    min_legs is met, or once max_legs is hit, whichever comes first. The
    caller checks afterward whether the target was actually reached; this
    function only stops early, it never pads to force a number.

    Rules:
      - probability >= min_prob
      - max 1 leg per fixture
      - max MAX_SAME_MARKET legs of the same market group
      - max MAX_SAME_FAMILY legs of the same broader theme (_MARKET_FAMILY) —
        stops a ticket from reading as 3 different markets that are all,
        underneath, the same "this team dominates" bet on a lopsided fixture
    """
    eligible = [o for o in options if o.probability >= min_prob and o.market not in _NEVER_IN_TICKETS]

    avg_legs = (min_legs + max_legs) / 2
    ideal_leg_odds = target_min_odds ** (1 / avg_legs)
    eligible.sort(key=lambda o: (abs(math.log(o.odds) - math.log(ideal_leg_odds)), -o.probability))

    selected: list[_BetOption] = []
    used_fixtures: set[int] = set()
    group_counts: dict[str, int] = defaultdict(int)
    family_counts: dict[str, int] = defaultdict(int)
    combined_odds = 1.0

    for opt in eligible:
        if len(selected) >= max_legs:
            break
        if combined_odds >= target_min_odds and len(selected) >= min_legs:
            break
        if opt.fixture_id in used_fixtures:
            continue
        if group_counts[opt.market_group] >= MAX_SAME_MARKET:
            continue
        if family_counts[opt.family] >= MAX_SAME_FAMILY:
            continue

        selected.append(opt)
        used_fixtures.add(opt.fixture_id)
        group_counts[opt.market_group] += 1
        family_counts[opt.family] += 1
        combined_odds *= opt.odds

    # Selection order above is "closest to the ideal per-leg price", which is
    # meaningless to a reader; display most-confident-first instead.
    selected.sort(key=lambda o: o.probability, reverse=True)
    return selected


# ── Confidence label ──────────────────────────────────────────────────────────

def _confidence_label(combined_prob: float) -> str:
    if combined_prob >= 0.40:
        return "high"
    if combined_prob >= 0.15:
        return "medium"
    return "low"


# ── Public API ────────────────────────────────────────────────────────────────

class TicketGenerator:
    """Generates risk-tiered betting tickets from today's predictions."""

    def generate_daily_tickets(
        self,
        match_predictions: list[FullPredictionResult],
    ) -> list[Ticket]:
        """
        Build one ticket per tier from today's match predictions.

        Args:
            match_predictions: list of FullPredictionResult for today's matches.

        Returns:
            list of Ticket objects — only the tiers that could be filled from
            real predictions. On a thin fixture list this is fewer than 4, and
            on a day with no qualifying matches it is empty.
        """
        all_options = _flatten(match_predictions)
        tickets: list[Ticket] = []

        for tier, config in TIER_CONFIG.items():
            ticket = self._build_ticket(tier, config, all_options)
            if ticket is not None:
                tickets.append(ticket)

        return tickets

    def _build_ticket(
        self,
        tier: str,
        config: dict,
        all_options: list[_BetOption],
    ) -> Optional[Ticket]:
        min_legs, max_legs = config["min_legs"], config["max_legs"]
        min_prob = config["min_probability"]
        target_min_odds, _target_max_odds = config["target_odds"]

        # Select real legs, stacked toward the tier's target odds band
        selected = _select_legs(all_options, min_prob, target_min_odds, min_legs, max_legs)

        # A tier that cannot reach its minimum leg count, or whose legs never
        # reach the target odds band, from real predictions is not offered.
        # Padding it with invented fixtures would put a bet the customer
        # cannot win in front of them.
        if len(selected) < min_legs:
            return None

        # Compute combined statistics
        combined_odds = 1.0
        combined_prob = 1.0
        for opt in selected:
            combined_odds *= opt.odds
            combined_prob *= opt.probability

        combined_odds = round(combined_odds, 2)
        combined_prob = round(combined_prob, 4)

        if combined_odds < target_min_odds:
            return None

        return Ticket(
            id=str(uuid.uuid4()),
            tier=tier,
            name=config["name"],
            emoji=config["emoji"],
            description=config["description"],
            legs=[opt.to_leg() for opt in selected],
            combined_odds=combined_odds,
            combined_probability=combined_prob,
            potential_return_per_unit=combined_odds,
            confidence=_confidence_label(combined_prob),
            generated_at=datetime.utcnow(),
        )


# ── Weekend ticket ─────────────────────────────────────────────────────────
#
# Three legs a day on Friday, Saturday and Sunday (UTC), nine in all. Each day
# is its own row in ticket_ledger (tier "weekend"), so it is frozen at that
# day's first kick-off and graded like the daily coupons; the weekend view
# (ticket_record.weekend_view) puts the three days together.
#
# Per day: the model's most likely option on each match, among markets anyone
# can read (result, double chance, goals, both teams score, draw no bet),
# between 60% and 92% (above that the leg says nothing), at most 2 legs of the
# same market, 3 different matches.

WEEKEND_TIER = "weekend"
WEEKEND_LEGS_PER_DAY = 3
WEEKEND_MIN_PROBABILITY = 0.60
WEEKEND_MAX_PROBABILITY = 0.92
_WEEKEND_GROUPS = frozenset({"1x2", "double_chance", "over_under", "btts", "draw_no_bet"})


def build_weekend_day_ticket(match_predictions: list[FullPredictionResult]) -> Optional[Ticket]:
    """The day's 3 weekend legs, or None when fewer than 3 matches qualify."""
    eligible = [
        o for o in _flatten(match_predictions)
        if o.market_group in _WEEKEND_GROUPS
        and o.market not in _NEVER_IN_TICKETS
        and WEEKEND_MIN_PROBABILITY <= o.probability <= WEEKEND_MAX_PROBABILITY
    ]
    best_per_match: dict[int, _BetOption] = {}
    for opt in sorted(eligible, key=lambda o: o.probability, reverse=True):
        best_per_match.setdefault(opt.fixture_id, opt)

    selected: list[_BetOption] = []
    per_group: dict[str, int] = {}
    for opt in sorted(best_per_match.values(), key=lambda o: o.probability, reverse=True):
        if per_group.get(opt.market_group, 0) >= 2:
            continue
        selected.append(opt)
        per_group[opt.market_group] = per_group.get(opt.market_group, 0) + 1
        if len(selected) == WEEKEND_LEGS_PER_DAY:
            break
    if len(selected) < WEEKEND_LEGS_PER_DAY:
        return None

    selected.sort(key=lambda o: (o.kickoff or datetime.max, o.fixture_id))
    combined_odds = 1.0
    combined_prob = 1.0
    for opt in selected:
        combined_odds *= opt.odds
        combined_prob *= opt.probability
    return Ticket(
        id=str(uuid.uuid4()),
        tier=WEEKEND_TIER,
        name="Weekend ticket",
        emoji="🗓️",
        description="3 matches a day, Friday to Sunday.",
        legs=[opt.to_leg() for opt in selected],
        combined_odds=round(combined_odds, 2),
        combined_probability=round(combined_prob, 4),
        potential_return_per_unit=round(combined_odds, 2),
        confidence=_confidence_label(combined_prob),
        generated_at=datetime.utcnow(),
    )


# Module-level singleton
ticket_generator = TicketGenerator()
