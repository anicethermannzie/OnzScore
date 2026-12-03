"""
Prediction API router.

Routes:
  GET /predictions/tickets/today              — risk-tiered tickets for today
  GET /predictions/tickets/{tier}             — tickets for a specific tier
  GET /predictions/today                      — predictions for all of today's fixtures
  GET /predictions/track-record               — measured accuracy of past predictions (public)
  GET /predictions/free-pick/today            — today's free pick: one match fully unlocked for everyone
  GET/PUT/DELETE /predictions/my-picks[/{id}] — a signed-in user's own picks, graded (auth required)
  GET/POST/DELETE /predictions/my-coupons[/{id}] — a signed-in user's own coupons, graded (auth required)
  POST /predictions/{fixture_id}/chat          — Ask OnzScore AI about one match (auth required)
  GET /predictions/league/{league_id}         — predictions for a league's upcoming fixtures
  GET /predictions/smart-picks/today          — auto-selected best matches of the day
  GET /predictions/smart-picks/date/{date}    — auto-selected best matches for a date
  GET /predictions/{fixture_id}/markets       — full multi-market prediction for a fixture
  GET /predictions/{fixture_id}/deep-analysis — combined deep match analysis
  GET /predictions/{fixture_id}/top-vs-bottom — top-3 vs relegation-zone analysis
  GET /predictions/{fixture_id}/odds-anomaly  — bookmaker odds anomaly detector
  GET /predictions/{fixture_id}              — 1x2 prediction for a single fixture

Every route resolves a Viewer and shapes its response to that viewer's plan —
see services/entitlements.py. Anonymous callers are served the free response.

NOTE: Specific and literal paths (/today, /tickets/today, /tickets/{tier},
      /league/{id}, /smart-picks/...) are declared BEFORE the parameterised
      route /{fixture_id} to avoid FastAPI matching string segments as
      fixture IDs. /{fixture_id}/<suffix> routes are safe regardless of
      declaration order because they carry an extra path segment /{fixture_id}
      alone never matches, and fixture_id requires int, so string segments
      like "tickets" or "smart-picks" never match it either way.
"""

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Path, Query

from src.middleware.auth import Viewer, get_viewer
from src.models.deep_analysis import (
    DeepAnalysisResponse,
    OddsAnomalyResponse,
    SmartPicksListResponse,
    TopVsBottomResponse,
)
from src.models.prediction import (
    EntitlementMixin,
    ErrorResponse,
    FullPredictionResponse,
    MarketsResult,
    PredictionListResponse,
    PredictionResponse,
    PredictionResult,
    TicketResponse,
    TicketTier,
)
from src.services.deep_analysis_service import DISCLAIMER, deep_analysis_service
from src.services.entitlements import (
    limit_deep_analysis,
    limit_markets,
    limit_prediction,
    limit_tickets,
    locked_ticket_tiers,
    limit_smart_picks,
    limit_top_vs_bottom,
    limit_odds_anomaly,
    limit_weekend,
)
from src.services.match_data_service import MatchServiceError
from src.services.prediction_service import (
    generate_today_tickets,
    predict_fixture,
    predict_fixture_with_markets,
    predict_fixtures_by_date,
    predict_league_fixtures,
)
from src.models.track_record import TrackRecordResponse
from src.services.smart_match_filter import SmartMatchFilter
from src.services.track_record import TrackRecordUnavailable, get_track_record
from src.services.free_pick import FreePick, FreePickResult, choose_free_pick, recent_results, viewer_for_fixture
from src.models.my_picks import MyPick, MyPickRequest, MyPicksResponse
from src.services import my_picks
from src.models.user_coupons import CouponCreate, UserCoupon, UserCouponsResponse
from src.services import user_coupons
from src.services import match_chat
from src.services import ticket_record
from src.services import week_ticket
from src.services.time_zone import local_today, normalize_time_zone
from typing import Literal, Optional
from pydantic import BaseModel

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/predictions", tags=["Predictions"])


# ── GET /predictions/tickets/today ────────────────────────────────────────────

@router.get(
    "/tickets/today",
    response_model=TicketResponse,
    summary="Today's betting tickets",
    description=(
        "Risk-tiered accumulators from today's matches that have not started. Each "
        "tier's coupon is locked once its first match kicks off, then graded (see "
        "/tickets/results). A tier with too few qualifying legs is omitted rather "
        "than padded. Free callers receive the Steady ticket only, capped at 3 legs, "
        "and `locked_tiers` names the VIP tiers available today."
    ),
)
async def get_today_tickets(viewer: Viewer = Depends(get_viewer)):
    try:
        tickets = await generate_today_tickets()
    except HTTPException:
        raise
    except Exception:
        logger.exception("Ticket generation failed")
        raise HTTPException(status_code=500, detail="Ticket generation failed")

    limited = limit_tickets(tickets, viewer.plan)
    return TicketResponse(
        count=len(limited),
        data=limited,
        plan=viewer.plan,
        limited=len(limited) < len(tickets),
        locked_tiers=locked_ticket_tiers(tickets, viewer.plan),
    )


# ── GET /predictions/tickets/results ──────────────────────────────────────────
# Declared before /tickets/{tier} so "results" is never read as a tier.

class TicketResultsResponse(BaseModel):
    """Past days' coupons with their outcome: public, wins and losses alike."""
    days: int
    results: list[dict]


@router.get("/tickets/results", response_model=TicketResultsResponse, summary="Results of the last days' coupons")
async def get_ticket_results(days: int = Query(7, ge=1, le=30)):
    results = await ticket_record.recent_ticket_results(days)
    if results is None:
        raise HTTPException(status_code=503, detail="Combo results are unavailable right now.")
    return TicketResultsResponse(days=days, results=results)


# ── GET /predictions/tickets/weekend ────────────────────────────────────
# Declared before /tickets/{tier} so "weekend" is never read as a tier.

class WeekendTicketResponse(EntitlementMixin):
    """Friday-to-Sunday ticket: 3 legs a day, each day frozen and graded on its own. Legs are VIP."""
    weekend_start: str
    weekend_end: str
    status: str
    legs_total: int
    legs_won: int
    combined_probability: Optional[float] = None
    days: list[dict]


@router.get("/tickets/weekend", response_model=WeekendTicketResponse, summary="This weekend's ticket (3 matches a day)")
async def get_weekend_ticket(viewer: Viewer = Depends(get_viewer)):
    today = datetime.now(timezone.utc).date()
    view = await week_ticket.view(today)
    if view is None:
        raise HTTPException(status_code=503, detail="The weekend ticket is unavailable right now.")
    shown, limited = limit_weekend(view, viewer.plan)
    return WeekendTicketResponse(**shown, plan=viewer.plan, limited=limited)


@router.get("/tickets/announcements", summary="Confirmed coupon success summaries, public")
async def get_coupon_announcements():
    events = await week_ticket.announcements()
    if events is None:
        raise HTTPException(status_code=503, detail="Combo results are unavailable right now.")
    return {"events": events}


@router.get("/tickets/weekend/results", summary="Complete Week Ticket record, including losses")
async def get_week_ticket_history():
    results = await week_ticket.history()
    if results is None:
        raise HTTPException(status_code=503, detail="Combo results are unavailable right now.")
    return {"results": [{**limit_weekend(result, "free")[0], "plan": "free", "limited": False} for result in results]}


# ── GET /predictions/tickets/{tier} ──────────────────────────────────────────

@router.get(
    "/tickets/{tier}",
    response_model=TicketResponse,
    summary="Today's betting ticket for a specific tier",
    description=(
        "Returns the ticket for a single tier. "
        "Valid tier values: ultra_safe, safe, moderate, risky."
    ),
    responses={
        403: {"model": ErrorResponse, "description": "Tier not included in this plan"},
        404: {"model": ErrorResponse, "description": "No ticket found for this tier"},
    },
)
async def get_tier_tickets(
    tier: TicketTier = Path(..., description="Ticket tier (ultra_safe, safe, moderate, risky)"),
    viewer: Viewer = Depends(get_viewer),
):
    # The day's full set is resolved once (Redis-cached) and filtered here, rather
    # than generated per tier: asking for one tier must not be a way around the
    # "which ticket does a free plan get" decision, and that decision can only be
    # made against the whole set.
    try:
        tickets = await generate_today_tickets()
    except HTTPException:
        raise
    except Exception:
        logger.exception("Ticket generation failed for tier %s", tier.value)
        raise HTTPException(status_code=500, detail="Ticket generation failed")

    entitled = [t for t in limit_tickets(tickets, viewer.plan) if t.tier == tier.value]

    if not entitled:
        if any(t.tier == tier.value for t in tickets):
            raise HTTPException(
                status_code=403,
                detail="This ticket tier is included in VIP. Upgrade to unlock every tier.",
            )
        raise HTTPException(status_code=404, detail=f"No ticket found for tier '{tier.value}'")

    return TicketResponse(
        count=len(entitled), data=entitled, plan=viewer.plan,
        limited=viewer.plan != "vip",
    )


# ── GET /predictions/today ────────────────────────────────────────────────────

def _require_user(viewer: Viewer) -> int:
    if not viewer.authenticated or viewer.user_id is None:
        raise HTTPException(status_code=401, detail="Sign in to save your picks.")
    return int(viewer.user_id)


_PICKS_UNAVAILABLE = HTTPException(status_code=503, detail="My picks are temporarily unavailable.")
_PICK_REJECTED = {
    "unknown_fixture": HTTPException(status_code=404, detail="Open the match before kick-off to make a pick."),
    "started": HTTPException(status_code=409, detail="This match has started: picks are locked."),
}


@router.get("/my-picks", response_model=MyPicksResponse, summary="Your picks and your hit rate")
async def list_my_picks(viewer: Viewer = Depends(get_viewer)):
    user_id = _require_user(viewer)
    try:
        return await my_picks.list_picks(user_id)
    except my_picks.MyPicksUnavailable:
        raise _PICKS_UNAVAILABLE


@router.get("/my-picks/{fixture_id}", response_model=MyPick | None, summary="Your pick on one match")
async def get_my_pick(fixture_id: int = Path(..., gt=0), viewer: Viewer = Depends(get_viewer)):
    user_id = _require_user(viewer)
    try:
        return await my_picks.get_pick(user_id, fixture_id)
    except my_picks.MyPicksUnavailable:
        raise _PICKS_UNAVAILABLE


@router.put("/my-picks/{fixture_id}", response_model=MyPick, summary="Make or change your pick (before kick-off)")
async def put_my_pick(body: MyPickRequest, fixture_id: int = Path(..., gt=0), viewer: Viewer = Depends(get_viewer)):
    user_id = _require_user(viewer)
    try:
        return await my_picks.set_pick(user_id, fixture_id, body.pick)
    except my_picks.MyPicksUnavailable:
        raise _PICKS_UNAVAILABLE
    except my_picks.PickRejected as exc:
        raise _PICK_REJECTED[exc.reason]


@router.delete("/my-picks/{fixture_id}", status_code=204, summary="Remove your pick (before kick-off)")
async def delete_my_pick(fixture_id: int = Path(..., gt=0), viewer: Viewer = Depends(get_viewer)):
    user_id = _require_user(viewer)
    try:
        await my_picks.delete_pick(user_id, fixture_id)
    except my_picks.MyPicksUnavailable:
        raise _PICKS_UNAVAILABLE
    except my_picks.PickRejected as exc:
        raise _PICK_REJECTED[exc.reason]


# ── /predictions/my-coupons ("Mes coupons") ──────────────────────────────────

_COUPONS_UNAVAILABLE = HTTPException(status_code=503, detail="My combos are temporarily unavailable.")
_COUPON_REJECTED = {
    "unknown_fixture": HTTPException(status_code=404, detail="Open each match before kick-off to add it to a combo."),
    "started": HTTPException(status_code=409, detail="A match in this combo has started: it is locked."),
    "daily_limit": HTTPException(status_code=429, detail="You have saved the maximum number of combos for today."),
    "not_found": HTTPException(status_code=404, detail="Combo not found."),
}


@router.get("/my-coupons", response_model=UserCouponsResponse, summary="Your coupons and how they did")
async def list_my_coupons(viewer: Viewer = Depends(get_viewer)):
    user_id = _require_user(viewer)
    try:
        return await user_coupons.list_coupons(user_id)
    except user_coupons.CouponsUnavailable:
        raise _COUPONS_UNAVAILABLE


@router.post("/my-coupons", response_model=UserCoupon, status_code=201, summary="Save a coupon (before kick-off)")
async def create_my_coupon(body: CouponCreate, viewer: Viewer = Depends(get_viewer)):
    user_id = _require_user(viewer)
    try:
        return await user_coupons.create_coupon(user_id, body)
    except user_coupons.CouponsUnavailable:
        raise _COUPONS_UNAVAILABLE
    except user_coupons.CouponRejected as exc:
        raise _COUPON_REJECTED[exc.reason]


@router.delete("/my-coupons/{coupon_id}", status_code=204, summary="Delete a coupon (before its first kick-off)")
async def delete_my_coupon(coupon_id: int = Path(..., gt=0), viewer: Viewer = Depends(get_viewer)):
    user_id = _require_user(viewer)
    try:
        await user_coupons.delete_coupon(user_id, coupon_id)
    except user_coupons.CouponsUnavailable:
        raise _COUPONS_UNAVAILABLE
    except user_coupons.CouponRejected as exc:
        raise _COUPON_REJECTED[exc.reason]


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage]
    locale: Literal["en", "fr"] = "en"


class ChatResponse(BaseModel):
    reply: str
    remaining: int
    limit: int


@router.post("/{fixture_id}/chat", response_model=ChatResponse, summary="Ask OnzScore AI about this match")
async def chat_about_match(
    body: ChatRequest,
    fixture_id: int = Path(..., gt=0),
    viewer: Viewer = Depends(viewer_for_fixture),
):
    if not viewer.authenticated or viewer.user_id is None:
        raise HTTPException(status_code=401, detail="Sign in to chat with OnzScore AI.")
    try:
        history = match_chat.clean_history([m.model_dump() for m in body.messages])
    except ValueError:
        raise HTTPException(status_code=422, detail="The last message must be a question.")
    if not match_chat.settings.llm_api_key:
        raise HTTPException(status_code=503, detail="OnzScore AI is not available right now.")
    try:
        prediction = await predict_fixture_with_markets(fixture_id)
    except MatchServiceError:
        raise HTTPException(status_code=503, detail="Match data is temporarily unavailable. Please try again shortly.")
    except ValueError:
        raise HTTPException(status_code=404, detail="Fixture not found")

    limit = match_chat.daily_limit(viewer.plan)
    try:
        remaining = await match_chat.take_quota(int(viewer.user_id), viewer.plan)
        # The assistant sees exactly what this viewer may see on this match.
        entitled = limit_markets(prediction, viewer.plan, viewer.free_pick)
        reply = await match_chat.complete(
            [{"role": "system", "content": match_chat.system_prompt(entitled, body.locale)}, *history]
        )
    except match_chat.ChatLimitReached:
        raise HTTPException(status_code=429, detail="You have used today's OnzScore AI messages. Come back tomorrow.")
    except match_chat.ChatUnavailable:
        raise HTTPException(status_code=503, detail="OnzScore AI is not available right now.")
    return ChatResponse(reply=reply, remaining=remaining, limit=limit)


class FreePickResponse(BaseModel):
    """Today's free pick, or pick=None when no fixture qualifies (yet)."""
    pick: FreePick | None = None
    prediction: PredictionResult | None = None
    # The previous days' free picks with their results, newest first.
    history: list[FreePickResult] = []


@router.get(
    "/free-pick/today",
    response_model=FreePickResponse,
    summary="Today's free pick",
    description=(
        "One fixture per day whose full analysis (all markets, factor breakdown, "
        "deep analysis) is open to every plan. Chosen once per UTC day: the "
        "highest-confidence prediction among fixtures that have not started."
    ),
)
async def get_free_pick_today():
    pick = await choose_free_pick()
    history = await recent_results()
    if pick is None:
        return FreePickResponse(history=history)
    try:
        prediction = await predict_fixture(pick.fixture_id)
    except HTTPException:
        raise
    except Exception:
        logger.info("Free pick %s: prediction unavailable", pick.fixture_id)
        prediction = None
    # Unshaped on purpose: this fixture is unlocked for everyone today.
    return FreePickResponse(pick=pick, prediction=prediction, history=history)


@router.get(
    "/track-record",
    response_model=TrackRecordResponse,
    summary="Measured track record of past predictions",
    description=(
        "Accuracy of every 1X2 prediction recorded before kick-off and graded "
        "against the 90-minute score. Public by design: the record is the proof, "
        "so it is the same for every plan. Cached for 5 minutes."
    ),
    responses={503: {"model": ErrorResponse, "description": "Track record unavailable"}},
)
async def get_track_record_route():
    try:
        return await get_track_record()
    except TrackRecordUnavailable:
        raise HTTPException(status_code=503, detail="Track record is temporarily unavailable.")
    except HTTPException:
        raise
    except Exception:
        logger.exception("Track record query failed")
        raise HTTPException(status_code=503, detail="Track record is temporarily unavailable.")


@router.get(
    "/today",
    response_model=PredictionListResponse,
    summary="Predictions for today's matches",
    description="Returns predictions for the caller's local day when an IANA time zone is provided via tz; otherwise UTC.",
)
async def get_today_predictions(
    viewer: Viewer = Depends(get_viewer),
    tz: str | None = Query(None, max_length=64),
):
    try:
        zone = normalize_time_zone(tz)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid time zone.")
    today = local_today(zone)
    try:
        predictions = await predict_fixtures_by_date(today, zone)
    except MatchServiceError:
        logger.warning("match-service unavailable for /today")
        raise HTTPException(
            status_code=503,
            detail="Match data is temporarily unavailable. Please try again shortly.",
        )

    shaped = [limit_prediction(p, viewer.plan) for p in predictions]
    return PredictionListResponse(
        count=len(shaped), data=shaped, plan=viewer.plan, limited=viewer.plan != "vip",
    )


# ── GET /predictions/league/{league_id} ──────────────────────────────────────

@router.get(
    "/league/{league_id}",
    response_model=PredictionListResponse,
    summary="Predictions for a league's upcoming fixtures",
    description="Returns predictions for all of today's fixtures in the given league.",
)
async def get_league_predictions(
    league_id: int = Path(..., gt=0, description="API-Football league ID"),
    viewer: Viewer = Depends(get_viewer),
):
    try:
        predictions = await predict_league_fixtures(league_id)
    except MatchServiceError:
        logger.warning("match-service unavailable for league %s", league_id)
        raise HTTPException(
            status_code=503,
            detail="Match data is temporarily unavailable. Please try again shortly.",
        )

    shaped = [limit_prediction(p, viewer.plan) for p in predictions]
    return PredictionListResponse(
        count=len(shaped), data=shaped, plan=viewer.plan, limited=viewer.plan != "vip",
    )


# ── GET /predictions/{fixture_id}/markets ────────────────────────────────────

@router.get(
    "/{fixture_id}/markets",
    response_model=FullPredictionResponse,
    summary="Full multi-market prediction for a single fixture",
    description=(
        "Returns 1x2 probabilities plus secondary market predictions. VIP receives "
        "all 18 markets; free callers receive 6. Cached for 30 minutes."
    ),
    responses={
        404: {"model": ErrorResponse, "description": "Fixture not found"},
        503: {"model": ErrorResponse, "description": "match-service unavailable"},
    },
)
async def get_fixture_markets(
    fixture_id: int = Path(..., gt=0, description="API-Football fixture ID"),
    category: str = Query("all", description="Market category to filter (all, sgp, totals, corners, halftime, spreads)"),
    viewer: Viewer = Depends(viewer_for_fixture),
):
    category_lower = category.lower()
    valid_categories = {"all", "sgp", "totals", "corners", "halftime", "spreads"}
    if category_lower not in valid_categories:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid category query parameter. Valid choices are: {', '.join(valid_categories)}",
        )

    try:
        result = await predict_fixture_with_markets(fixture_id)
    except MatchServiceError:
        logger.warning("match-service unavailable for fixture %s", fixture_id)
        raise HTTPException(
            status_code=503,
            detail="Match data is temporarily unavailable. Please try again shortly.",
        )
    except ValueError:
        raise HTTPException(status_code=404, detail="Fixture not found")
    except HTTPException:
        raise
    except Exception:
        logger.exception("Prediction failed for fixture %s", fixture_id)
        raise HTTPException(status_code=500, detail="Prediction failed")

    # Entitlement is applied before the category filter so a free caller cannot
    # reach a VIP market by asking for its category directly.
    full_market_count = sum(
        1 for field in result.markets.model_fields if getattr(result.markets, field) is not None
    )
    result = limit_markets(result, viewer.plan, viewer.free_pick)

    if category_lower != "all":
        allowed_fields = set()
        if category_lower == "sgp":
            allowed_fields = {"btts_result", "btts_total_goals"}
        elif category_lower == "totals":
            allowed_fields = {"over_under", "team_total_goals", "btts_total_goals"}
        elif category_lower == "corners":
            allowed_fields = {"corners"}
        elif category_lower == "halftime":
            allowed_fields = {
                "halftime_fulltime",
                "halftime_result",
                "win_both_halves",
                "win_either_half",
            }
        elif category_lower == "spreads":
            allowed_fields = {"handicap", "draw_no_bet"}

        filtered_dict = {}
        for field in result.markets.model_fields.keys():
            if field in allowed_fields:
                filtered_dict[field] = getattr(result.markets, field)

        result.markets = MarketsResult(**filtered_dict)

    served_market_count = sum(
        1 for field in result.markets.model_fields if getattr(result.markets, field) is not None
    )

    return FullPredictionResponse(
        data=result,
        plan=viewer.plan,
        limited=served_market_count < full_market_count and category_lower == "all",
    )


# ── Smart picks ────────────────────────────────────────────────────────────────

def _clamp_odds_range(min_odds: float, max_odds: float) -> tuple[float, float]:
    """Sanitise the smart-pick odds window; fall back to the class defaults."""
    lo = min_odds if min_odds and min_odds > 1.0 else SmartMatchFilter.TARGET_MIN_ODDS
    hi = max_odds if max_odds and max_odds > lo else SmartMatchFilter.TARGET_MAX_ODDS
    return lo, hi


async def _smart_picks_for_date(date: str, min_odds: float, max_odds: float, limit: int, viewer: Viewer):
    lo, hi = _clamp_odds_range(min_odds, max_odds)

    flt = SmartMatchFilter()
    flt.TARGET_MIN_ODDS = lo
    flt.TARGET_MAX_ODDS = hi

    try:
        candidates = await deep_analysis_service.collect_candidate_matches(date)
    except MatchServiceError:
        logger.warning("match-service unavailable for smart-picks on %s", date)
        raise HTTPException(status_code=503, detail="Match data is temporarily unavailable. Please try again shortly.")

    interesting = flt.filter_interesting_matches(candidates)[: max(1, limit)]
    shaped, limited = limit_smart_picks(interesting, viewer.plan)

    return SmartPicksListResponse(
        count=len(interesting),
        date=date,
        filters={"min_odds": lo, "max_odds": hi, "limit": limit},
        data=shaped,
        disclaimer=DISCLAIMER,
        plan=viewer.plan,
        limited=limited,
    )


@router.get(
    "/smart-picks/today",
    response_model=SmartPicksListResponse,
    summary="Smart auto-selected picks for today",
    description=(
        "Runs the expert decision tree over today's matches and returns the most "
        "interesting ones, ranked by confidence score, each with a recommended "
        "market and a side-by-side view of 7 candidate markets for VIP. Free "
        "callers receive match identities and the selection flag only. "
        "Additive — does not replace the ticket generator."
    ),
)
async def get_smart_picks_today(
    min_odds: float = Query(1.20, gt=1.0, description="Lower bound of the target odds window"),
    max_odds: float = Query(1.60, gt=1.0, description="Upper bound of the target odds window"),
    limit: int = Query(10, ge=1, le=50, description="Max picks to return"),
    viewer: Viewer = Depends(get_viewer),
):
    today = datetime.utcnow().strftime("%Y-%m-%d")
    return await _smart_picks_for_date(today, min_odds, max_odds, limit, viewer)


@router.get(
    "/smart-picks/date/{date}",
    response_model=SmartPicksListResponse,
    summary="Smart auto-selected picks for a specific date",
    description="Same as /smart-picks/today but for the given YYYY-MM-DD date.",
)
async def get_smart_picks_by_date(
    date: str = Path(..., pattern=r"^\d{4}-\d{2}-\d{2}$", description="Date as YYYY-MM-DD"),
    min_odds: float = Query(1.20, gt=1.0),
    max_odds: float = Query(1.60, gt=1.0),
    limit: int = Query(10, ge=1, le=50),
    viewer: Viewer = Depends(get_viewer),
):
    return await _smart_picks_for_date(date, min_odds, max_odds, limit, viewer)


# ── GET /predictions/{fixture_id}/deep-analysis ─────────────────────────────

@router.get(
    "/{fixture_id}/deep-analysis",
    response_model=DeepAnalysisResponse,
    summary="Full deep match analysis",
    description=(
        "Combines odds analysis, head-to-head, standings comparison, "
        "top-vs-bottom detection and the smart market recommendation into a "
        "single payload. Free callers receive the top-level recommendation "
        "only (market, odds, confidence) — reasoning, the market table and "
        "the supporting sections are VIP."
    ),
    responses={
        404: {"model": ErrorResponse, "description": "Fixture not found"},
        503: {"model": ErrorResponse, "description": "match-service unavailable"},
    },
)
async def get_deep_analysis(
    fixture_id: int = Path(..., gt=0, description="API-Football fixture ID"),
    viewer: Viewer = Depends(viewer_for_fixture),
):
    try:
        match_data = await deep_analysis_service.build_match_data(fixture_id)
    except MatchServiceError:
        logger.warning("match-service unavailable for fixture %s", fixture_id)
        raise HTTPException(status_code=503, detail="Match data is temporarily unavailable. Please try again shortly.")
    except ValueError:
        raise HTTPException(status_code=404, detail="Fixture not found")

    analysis = deep_analysis_service.analyze_match(match_data)
    shaped, limited = limit_deep_analysis(analysis, viewer.plan)

    return DeepAnalysisResponse(
        fixture_id=fixture_id, data=shaped, disclaimer=DISCLAIMER,
        plan=viewer.plan, limited=limited,
    )


# ── GET /predictions/{fixture_id}/top-vs-bottom ─────────────────────────────

@router.get(
    "/{fixture_id}/top-vs-bottom",
    response_model=TopVsBottomResponse,
    summary="Top-3 vs relegation-zone analysis",
    description=(
        "Returns priority-ordered smart market recommendations when the fixture "
        "pits a top-3 side against a relegation-zone side. 404 if it is not a "
        "top-vs-bottom scenario. Free callers receive only the scenario flag."
    ),
    responses={
        404: {"model": ErrorResponse, "description": "Not a top-vs-bottom fixture"},
        503: {"model": ErrorResponse, "description": "match-service unavailable"},
    },
)
async def get_top_vs_bottom(
    fixture_id: int = Path(..., gt=0, description="API-Football fixture ID"),
    viewer: Viewer = Depends(viewer_for_fixture),
):
    try:
        match_data = await deep_analysis_service.build_match_data(fixture_id)
    except MatchServiceError:
        logger.warning("match-service unavailable for fixture %s", fixture_id)
        raise HTTPException(status_code=503, detail="Match data is temporarily unavailable. Please try again shortly.")
    except ValueError:
        raise HTTPException(status_code=404, detail="Fixture not found")

    result = deep_analysis_service.top_vs_bottom.analyze(match_data)
    if not result.get("is_top_vs_bottom"):
        raise HTTPException(status_code=404, detail="This match is not a top-vs-bottom scenario.")
    shaped, limited = limit_top_vs_bottom(result, viewer.plan)

    return TopVsBottomResponse(
        fixture_id=fixture_id, data=shaped, disclaimer=DISCLAIMER,
        plan=viewer.plan, limited=limited,
    )


# ── GET /predictions/{fixture_id}/odds-anomaly ─────────────────────────────

@router.get(
    "/{fixture_id}/odds-anomaly",
    response_model=OddsAnomalyResponse,
    summary="Bookmaker odds anomaly detector",
    description=(
        "Converts 1x2 odds to margin-free implied probabilities, identifies the "
        "favourite and flags anomalies (favourite priced too high, no clear "
        "favourite, draw unusually likely). Free callers receive only the anomaly "
        "and insufficient-data flags; detailed analysis is VIP."
    ),
    responses={
        404: {"model": ErrorResponse, "description": "Fixture not found"},
        503: {"model": ErrorResponse, "description": "match-service unavailable"},
    },
)
async def get_odds_anomaly(
    fixture_id: int = Path(..., gt=0, description="API-Football fixture ID"),
    viewer: Viewer = Depends(viewer_for_fixture),
):
    try:
        match_data = await deep_analysis_service.build_match_data(fixture_id)
    except MatchServiceError:
        logger.warning("match-service unavailable for fixture %s", fixture_id)
        raise HTTPException(status_code=503, detail="Match data is temporarily unavailable. Please try again shortly.")
    except ValueError:
        raise HTTPException(status_code=404, detail="Fixture not found")

    result = deep_analysis_service.odds_analyzer.analyze(match_data)
    shaped, limited = limit_odds_anomaly(result, viewer.plan)
    return OddsAnomalyResponse(
        fixture_id=fixture_id, data=shaped, disclaimer=DISCLAIMER,
        plan=viewer.plan, limited=limited,
    )


# ── GET /predictions/{fixture_id} ─────────────────────────────────────────────

@router.get(
    "/{fixture_id}",
    response_model=PredictionResponse,
    summary="Prediction for a single fixture",
    description=(
        "Returns an AI-powered win/draw/loss probability breakdown for the given fixture. "
        "Results are cached for 30 minutes. The `cached` flag indicates a Redis hit."
    ),
    responses={
        404: {"model": ErrorResponse, "description": "Fixture not found"},
        503: {"model": ErrorResponse, "description": "match-service unavailable"},
    },
)
async def get_fixture_prediction(
    fixture_id: int = Path(..., gt=0, description="API-Football fixture ID"),
    viewer: Viewer = Depends(viewer_for_fixture),
):
    try:
        result = await predict_fixture(fixture_id)
    except MatchServiceError:
        logger.warning("match-service unavailable for fixture %s", fixture_id)
        raise HTTPException(
            status_code=503,
            detail="Match data is temporarily unavailable. Please try again shortly.",
        )
    except ValueError:
        raise HTTPException(status_code=404, detail="Fixture not found")
    except HTTPException:
        raise
    except Exception:
        logger.exception("Prediction failed for fixture %s", fixture_id)
        raise HTTPException(status_code=500, detail="Prediction failed")

    return PredictionResponse(
        data=limit_prediction(result, viewer.plan, viewer.free_pick),
        plan=viewer.plan,
        limited=viewer.plan != "vip" and not viewer.free_pick,
    )
