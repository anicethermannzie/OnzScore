"""
Plan entitlements — what a free caller actually receives.

The rule this module exists to enforce: **a free response is shaped on the
server**. Nothing is sent and then hidden by the client, because anyone can read
the network tab. Everything gated here maps to a row on the pricing page
(frontend/src/components/landing/PricingSection.tsx); if the two disagree, the
pricing page is the specification and this file is the bug.

Limits (free tier):
  - 2 of the 18 markets per fixture (match result and double chance); on the
    free pick of the day, also both teams to score and total goals plus the
    factor breakdown (FREE_PICK_MARKET_FIELDS) — a taste, never all 18
  - no algorithm factor breakdown ("Match analysis breakdown")
  - the Steady ("Prudent") ticket only, capped at 3 legs; the other tiers
    are VIP even when Steady is missing that day
  - deep-analysis: the top-level recommendation only, no reasoning, no market
    table, no factor breakdown (see limit_deep_analysis)
"""

from src.models.prediction import FullPredictionResult, MarketsResult, PredictionResult, Ticket
from src.models.deep_analysis import (
    OddsAnomalyPayload, OddsAnomalyPreview, SmartPickPreview, SmartPickResponse,
    TopVsBottomPayload, TopVsBottomPreview,
)


def limit_smart_picks(picks: list[dict], plan: str) -> tuple[list[SmartPickPreview | SmartPickResponse], bool]:
    """Keep VIP's dynamic payload; publish only typed identities/flags to free."""
    if plan == "vip":
        return [SmartPickResponse.model_validate(pick) for pick in picks], False
    return [SmartPickPreview.model_validate({
        "fixture_id": pick.get("fixture_id"),
        "home_team": pick.get("home_team"),
        "away_team": pick.get("away_team"),
        "league": pick.get("league"),
        "smart_analysis": {"is_interesting": pick["smart_analysis"]["is_interesting"]},
    }) for pick in picks], True


def limit_top_vs_bottom(analysis: dict, plan: str) -> tuple[TopVsBottomPreview | TopVsBottomPayload, bool]:
    if plan == "vip":
        return TopVsBottomPayload.model_validate(analysis), False
    return TopVsBottomPreview.model_validate(analysis), True


def limit_odds_anomaly(analysis: dict, plan: str) -> tuple[OddsAnomalyPreview | OddsAnomalyPayload, bool]:
    if plan == "vip":
        return OddsAnomalyPayload.model_validate(analysis), False
    return OddsAnomalyPreview.model_validate({
        "anomaly_detected": analysis.get("anomaly_detected", False),
        "insufficient_data": analysis.get("insufficient_data", False),
    }), True

# The two markets a free caller can see on any fixture. Both teams to score,
# total goals, clean sheet, corners and the long tail are VIP: they are what
# people come for.
FREE_MARKET_FIELDS: frozenset[str] = frozenset(
    {
        "one_x_two",
        "double_chance",
    }
)

# On the free pick of the day a free caller also sees the two most searched
# markets, so they can check the model on them the next day. Only these two:
# showing every market would hand them a whole coupon for free.
FREE_PICK_MARKET_FIELDS: frozenset[str] = FREE_MARKET_FIELDS | {"btts", "over_under"}

FREE_TICKETS_PER_DAY = 1
FREE_LEGS_PER_TICKET = 3

# The only tier a free caller gets: the safest one, so the free experience
# showcases the product at its most accurate. It is never swapped for another
# tier on a day without a Steady ticket: Balanced/Bold/Long Shot are VIP.
FREE_TIERS: frozenset[str] = frozenset({"ultra_safe"})


def limit_markets(result: FullPredictionResult, plan: str, free_pick: bool = False) -> FullPredictionResult:
    """Return a copy carrying only the markets `plan` is entitled to."""
    if plan == "vip":
        return result

    allowed = FREE_PICK_MARKET_FIELDS if free_pick else FREE_MARKET_FIELDS
    kept = {
        field: getattr(result.markets, field)
        for field in result.markets.model_fields
        if field in allowed
    }

    limited = result.model_copy(deep=True)
    limited.markets = MarketsResult(**kept)
    if not free_pick:
        limited.factors = None  # analysis breakdown is a VIP row on the pricing page
        limited.goals = None    # same figures as the VIP over_under / btts markets
    return limited


def limit_prediction(result: PredictionResult, plan: str, free_pick: bool = False) -> PredictionResult:
    """Strip the factor breakdown and the goal figures from a 1x2 prediction for free callers."""
    if plan == "vip" or free_pick:
        return result

    limited = result.model_copy(deep=True)
    limited.factors = None
    limited.goals = None  # total goals and BTTS are VIP markets (see FREE_MARKET_FIELDS)
    return limited


def _recombine(ticket: Ticket) -> Ticket:
    """
    Recompute a ticket's aggregate numbers after its legs were cut.

    Without this the ticket would advertise the combined odds of the full parlay
    while listing three legs — a number the customer could not actually win.
    """
    combined_odds = 1.0
    combined_probability = 1.0
    for leg in ticket.legs:
        combined_odds *= leg.odds
        combined_probability *= leg.probability

    ticket.combined_odds = round(combined_odds, 2)
    ticket.combined_probability = round(combined_probability, 4)
    ticket.potential_return_per_unit = ticket.combined_odds
    return ticket


def _tier_key(ticket: Ticket) -> str:
    tier = ticket.tier
    return getattr(tier, "value", tier)


def locked_ticket_tiers(tickets: list[Ticket], plan: str) -> list[str]:
    """
    Tiers that exist today but were withheld from `plan`.

    Only the tier NAMES are disclosed, never their legs, so the coupon page can
    say "a Balanced coupon is ready — VIP" instead of the false "not enough
    reliable matches".
    """
    if plan == "vip":
        return []
    return sorted({_tier_key(t) for t in tickets} - FREE_TIERS)


def limit_tickets(tickets: list[Ticket], plan: str) -> list[Ticket]:
    """Return the tickets `plan` is entitled to, with legs capped."""
    if plan == "vip":
        return tickets

    selected = [ticket for ticket in tickets if _tier_key(ticket) in FREE_TIERS][:FREE_TICKETS_PER_DAY]

    limited: list[Ticket] = []
    for ticket in selected:
        capped = ticket.model_copy(deep=True)
        capped.legs = capped.legs[:FREE_LEGS_PER_TICKET]
        limited.append(_recombine(capped))

    return limited


def limit_deep_analysis(analysis: dict, plan: str) -> tuple[dict, bool]:
    """
    Shape a DeepAnalysisService.analyze_match() payload for `plan`.

    Free callers get the "Smart Recommendation" heading's facts only — market,
    odds, confidence — never the reasoning text, the all_markets side-by-side
    table, or any of the supporting sections (form, h2h, standings,
    top-vs-bottom, the smart-filter breakdown). Those are the "How We Got
    Here" / "All Markets" / "Top vs Bottom Context" rows the pricing page
    lists as VIP-only.

    Returns (shaped_payload, limited) — `limited` feeds the same
    EntitlementMixin.limited flag every other prediction-service response
    uses, so the frontend can say "upgrade to see more" honestly rather than
    guessing from what did/didn't arrive.
    """
    if plan == "vip":
        return analysis, False

    odds = analysis.get("odds_analysis") or {}
    rec = analysis.get("final_recommendation") or {}

    shaped = {
        # The alert flag is kept — it is one bit of information, not the
        # detailed margin/probability breakdown behind it.
        "odds_analysis": {
            "anomaly_detected": odds.get("anomaly_detected", False),
            "insufficient_data": odds.get("insufficient_data", False),
        },
        "home_form": {},
        "away_form": {},
        "h2h": {},
        "standings": {},
        "top_vs_bottom": {},
        "smart_filter": {},
        "final_recommendation": {
            "market": rec.get("market"),
            "odds": rec.get("odds"),
            "confidence": rec.get("confidence", 0),
            "never_guaranteed": rec.get("never_guaranteed", True),
            "disclaimer": rec.get("disclaimer"),
        },
        "disclaimer": analysis.get("disclaimer"),
    }
    return shaped, True


SETTLED_DAY = frozenset({"won", "lost", "void"})


def limit_weekend(view: dict, plan: str) -> tuple[dict, bool]:
    """
    The weekend ticket is VIP. A free viewer sees that it exists and how it is
    going (status of each day, matches won so far) but not which matches and
    selections a day holds while that day is still to play: those never leave
    the server. Once a day is settled its legs are shown to everyone, with
    their results — the proof of what VIP had, wins and losses alike.
    """
    if plan == "vip":
        return view, False
    days = []
    for day in view["days"]:
        ticket = day.get("ticket")
        if ticket and (day.get("status") not in SETTLED_DAY or
                       any(leg.get("result") not in SETTLED_DAY for leg in ticket.get("legs", []))):
            legs = ticket.get("legs", [])
            ticket = {"id": ticket.get("id"), "legs": [], "leg_count": len(legs),
                      "legs_won": sum(1 for leg in legs if leg.get("result") == "won")}
        days.append({**day, "ticket": ticket})
    return {**view, "days": days}, True
