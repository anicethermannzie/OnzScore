"""
Prediction service — orchestrates the full prediction pipeline:

  1. Check Redis for a cached result.
  2. Fetch fixture details from match-service.
  3. Concurrently fetch team stats, h2h history, and odds.
  4. Run the prediction algorithm (predictor.predict).
  5. Store the result in Redis (TTL = prediction_cache_ttl seconds).
  6. Return the PredictionResult.

If match-service is unavailable and a cached result exists, we return
the cached result with cached=True rather than propagating the error.

Batch entry points (predict_fixtures_by_date, predict_league_fixtures,
generate_today_tickets) bound their own concurrency — see _gather_predictions.
"""

import asyncio
import json
import logging
from fastapi import HTTPException
from datetime import datetime, timedelta, timezone

from src.algorithm.predictor import predict, predict_with_markets
from src.config.redis_client import get_redis, note_redis_failure
from src.config.settings import settings
from src.models.prediction import FullPredictionResult, MatchWinnerPrediction, PredictionResult, Ticket
from src.services.match_data_service import MatchDataService, MatchServiceError, match_data_service
from src.services.ticket_generator import ticket_generator
from src.services.track_record import read_frozen, record_prediction
from src.services import ticket_record
from src.services.usage_limits import charge_compute

logger = logging.getLogger(__name__)

_pending_predictions: dict[tuple[str, int], asyncio.Task] = {}


async def _share_prediction(kind: str, fixture_id: int, build):
    """Join identical work in this worker, including home/free-pick overlaps."""
    key = (kind, fixture_id)
    task = _pending_predictions.get(key)
    if task is None:
        task = asyncio.create_task(build())
        _pending_predictions[key] = task

        def completed(done):
            if _pending_predictions.get(key) is done:
                _pending_predictions.pop(key, None)
            if not done.cancelled():
                done.exception()  # Consume failures even if every waiter disconnected.

        task.add_done_callback(completed)
    # A timed-out browser must not cancel computation shared by another visitor.
    result = await asyncio.shield(task)
    return result.model_copy(deep=True)


# ── Cache helpers ─────────────────────────────────────────────────────────────

def prediction_ttl(result: PredictionResult, now: datetime | None = None) -> int:
    now = now or datetime.now(timezone.utc)
    kickoff = result.kickoff
    if kickoff is not None:
        kickoff = kickoff.replace(tzinfo=kickoff.tzinfo or timezone.utc)
        remaining = int((kickoff - now).total_seconds())
        if remaining > 0 and not result.after_kickoff:
            return max(1, min(remaining, settings.pre_match_prediction_cache_ttl, 86400))
    return settings.prediction_cache_ttl

def _cache_key(fixture_id: int) -> str:
    return f"prediction:{fixture_id}"


def _markets_cache_key(fixture_id: int) -> str:
    return f"markets:{fixture_id}"


def _tickets_cache_key(date: str) -> str:
    return f"tickets:{date}"


async def _read_cache(fixture_id: int) -> PredictionResult | None:
    try:
        raw = await get_redis().get(_cache_key(fixture_id))
        if raw:
            result = PredictionResult.model_validate_json(raw)
            result.cached = True
            return result
    except Exception as exc:
        note_redis_failure(exc, "prediction cache read")
    return None


async def _write_cache(result: PredictionResult) -> None:
    try:
        await get_redis().setex(
            _cache_key(result.fixture_id),
            prediction_ttl(result),
            result.model_dump_json(),
        )
    except Exception as exc:
        logger.warning("Redis write failed: %s", exc)


async def _read_markets_cache(fixture_id: int) -> FullPredictionResult | None:
    try:
        raw = await get_redis().get(_markets_cache_key(fixture_id))
        if raw:
            result = FullPredictionResult.model_validate_json(raw)
            result.cached = True
            return result
    except Exception as exc:
        note_redis_failure(exc, "markets cache read")
    return None


async def _write_markets_cache(result: FullPredictionResult) -> None:
    try:
        await get_redis().setex(
            _markets_cache_key(result.fixture_id),
            prediction_ttl(result),
            result.model_dump_json(),
        )
        # The full analysis already contains the public 1X2/goal summary.
        # Share that authoritative snapshot instead of paying for a second build.
        await _write_cache(PredictionResult.model_validate(result.model_dump()))
    except Exception as exc:
        logger.warning("Redis markets write failed: %s", exc)


async def _read_tickets_cache(date: str) -> list[Ticket] | None:
    try:
        raw = await get_redis().get(_tickets_cache_key(date))
        if raw:
            data = json.loads(raw)
            return [Ticket.model_validate(t) for t in data]
    except Exception as exc:
        note_redis_failure(exc, "tickets cache read")
    return None


async def _write_tickets_cache(date: str, tickets: list[Ticket]) -> None:
    try:
        payload = json.dumps([t.model_dump(mode="json") for t in tickets])
        await get_redis().setex(
            _tickets_cache_key(date),
            settings.prediction_cache_ttl,
            payload,
        )
    except Exception as exc:
        logger.warning("Redis tickets write failed: %s", exc)


# ── Shared fixture data extraction ────────────────────────────────────────────

def _extract_fixture_meta(fx: dict) -> dict:
    """Extract common fields from a raw API-Football fixture dict."""
    kickoff_str = fx.get("fixture", {}).get("date")
    kickoff = None
    if kickoff_str:
        try:
            kickoff = datetime.fromisoformat(kickoff_str.replace("Z", "+00:00"))
        except ValueError:
            pass

    return {
        "home_team_id": fx["teams"]["home"]["id"],
        "away_team_id": fx["teams"]["away"]["id"],
        "home_team_name": fx["teams"]["home"]["name"],
        "away_team_name": fx["teams"]["away"]["name"],
        "league_id": fx["league"]["id"],
        "league_name": fx["league"].get("name", ""),
        "season": fx["league"]["season"],
        "kickoff": kickoff,
        "status": (fx.get("fixture", {}).get("status") or {}).get("short", ""),
    }


# Statuses where the match has kicked off (in play, interrupted or over).
# Postponed/cancelled matches are not here: they have not been played.
STARTED = {"1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE", "FT", "AET", "PEN"}


def _started(meta: dict) -> bool:
    return meta.get("status") in STARTED


async def _record(result: PredictionResult, meta: dict) -> None:
    """Lock a pre-kick-off prediction into the track-record ledger (never raises)."""
    await record_prediction(
        result,
        kickoff=meta["kickoff"],
        status=meta["status"],
        league_name=meta["league_name"],
    )


async def _fetch_supporting_data(
    meta: dict,
    fixture_id: int,
    svc: MatchDataService,
) -> tuple[dict, dict, list[dict], list[dict]]:
    """Fetch team stats, h2h, and odds concurrently. Degrades gracefully."""
    await charge_compute()
    home_stats_env, away_stats_env, h2h_env, odds_env = await asyncio.gather(
        svc.get_team_stats(meta["home_team_id"], meta["league_id"], meta["season"]),
        svc.get_team_stats(meta["away_team_id"], meta["league_id"], meta["season"]),
        svc.get_h2h(meta["home_team_id"], meta["away_team_id"]),
        svc.get_match_odds(fixture_id),
        return_exceptions=True,
    )

    def _safe(env, fallback):
        if isinstance(env, HTTPException):
            raise env
        if isinstance(env, Exception):
            logger.info("Supporting data fetch failed for fixture %s: %s", fixture_id, env)
            return fallback
        return env.get("response", fallback)

    return (
        _safe(home_stats_env, {}),
        _safe(away_stats_env, {}),
        _safe(h2h_env, []),
        _safe(odds_env, []),
    )


# ── Bounded batch execution ───────────────────────────────────────────────────

async def _gather_predictions(fixtures: list[dict], builder) -> list:
    """
    Run `builder(fixture_id)` over every fixture with bounded concurrency.

    Each fixture costs five upstream calls, so an unbounded asyncio.gather over a
    full matchday opened hundreds of simultaneous connections to match-service —
    exhausting its rate limit and the API-Football quota on a single request.
    The semaphore keeps total in-flight upstream work at roughly
    max_concurrent_predictions × 5.

    Failures are isolated: one bad fixture is logged and skipped, never raised.
    """
    semaphore = asyncio.Semaphore(settings.max_concurrent_predictions)

    async def run(fixture: dict):
        fixture_id = fixture["fixture"]["id"]
        async with semaphore:
            try:
                return await builder(fixture_id)
            except Exception as exc:
                logger.info("Skipping fixture %s: %s", fixture_id, exc)
                return None

    results = await asyncio.gather(*(run(fx) for fx in fixtures))
    return [r for r in results if r is not None]


# ── Core prediction pipeline ──────────────────────────────────────────────────

async def _build_prediction(
    fixture_id: int,
    svc: MatchDataService = match_data_service,
) -> PredictionResult:
    """
    Fetch all required data and run the algorithm.
    Raises MatchServiceError if match-service calls fail.
    """
    fixture_envelope = await svc.get_fixture(fixture_id)
    fixtures_list: list[dict] = fixture_envelope.get("response", [])

    if not fixtures_list:
        raise ValueError(f"Fixture {fixture_id} not found in match-service response")

    meta = _extract_fixture_meta(fixtures_list[0])
    # After kick-off, serve exactly what was published before it: a
    # recomputation would use live odds and stats that already contain this
    # match, and the call would drift toward the result.
    frozen_base = await read_frozen(fixture_id, full=False) if _started(meta) else None
    if frozen_base is not None:
        return frozen_base.model_copy(update={"locked": True, "cached": False})

    home_stats, away_stats, h2h_fixtures, odds_response = await _fetch_supporting_data(
        meta, fixture_id, svc
    )

    result = predict(
        fixture_id=fixture_id,
        home_team_id=meta["home_team_id"],
        away_team_id=meta["away_team_id"],
        home_team_name=meta["home_team_name"],
        away_team_name=meta["away_team_name"],
        league_id=meta["league_id"],
        season=meta["season"],
        home_team_stats=home_stats,
        away_team_stats=away_stats,
        h2h_fixtures=h2h_fixtures,
        odds_response=odds_response,
    )
    result = result.model_copy(update={"kickoff": meta["kickoff"]})
    if _started(meta):
        result = result.model_copy(update={"after_kickoff": True})
    await _record(result, meta)
    return result


async def _build_full_prediction(
    fixture_id: int,
    svc: MatchDataService = match_data_service,
) -> FullPredictionResult:
    """
    Fetch all required data and run the full multi-market algorithm.
    Raises MatchServiceError if match-service calls fail.
    """
    fixture_envelope = await svc.get_fixture(fixture_id)
    fixtures_list: list[dict] = fixture_envelope.get("response", [])

    if not fixtures_list:
        raise ValueError(f"Fixture {fixture_id} not found in match-service response")

    meta = _extract_fixture_meta(fixtures_list[0])
    started = _started(meta)
    if started:
        frozen = await read_frozen(fixture_id, full=True)
        if frozen is not None:
            return frozen.model_copy(update={"locked": True, "cached": False})

    home_stats, away_stats, h2h_fixtures, odds_response = await _fetch_supporting_data(
        meta, fixture_id, svc
    )

    result = predict_with_markets(
        fixture_id=fixture_id,
        home_team_id=meta["home_team_id"],
        away_team_id=meta["away_team_id"],
        home_team_name=meta["home_team_name"],
        away_team_name=meta["away_team_name"],
        league_id=meta["league_id"],
        league_name=meta["league_name"],
        season=meta["season"],
        home_team_stats=home_stats,
        away_team_stats=away_stats,
        h2h_fixtures=h2h_fixtures,
        odds_response=odds_response,
        kickoff=meta["kickoff"],
    )
    if started:
        # Only the 1X2 call was published before kick-off: keep it, and say
        # the other markets were computed afterwards.
        base = await read_frozen(fixture_id, full=False)
        keep = {"home_win", "draw", "away_win", "prediction", "confidence", "factors",
                "home_market_odds", "draw_market_odds", "away_market_odds"}
        update: dict = {"after_kickoff": True}
        if base is not None:
            update.update({k: getattr(base, k) for k in keep if k in type(base).model_fields})
            update["markets"] = result.markets.model_copy(update={"one_x_two": MatchWinnerPrediction(
                home_win=base.home_win, draw=base.draw, away_win=base.away_win)})
        result = result.model_copy(update=update)
    await _record(result, meta)
    return result


# ── Public service functions ──────────────────────────────────────────────────

async def predict_fixture(fixture_id: int) -> PredictionResult:
    return await _share_prediction("base", fixture_id, lambda: _predict_fixture(fixture_id))


async def _predict_fixture(fixture_id: int) -> PredictionResult:
    """
    Return a prediction for a single fixture.

    Checks Redis first. If match-service is down and a cached result
    exists, returns the cached result. Otherwise re-raises the error.
    """
    cached = await _read_cache(fixture_id)
    if cached:
        return cached

    try:
        result = await _build_prediction(fixture_id)
        await _write_cache(result)
        return result
    except MatchServiceError:
        stale = await _read_cache(fixture_id)
        if stale:
            return stale
        raise


async def predict_fixture_with_markets(fixture_id: int) -> FullPredictionResult:
    return await _share_prediction("markets", fixture_id, lambda: _predict_fixture_with_markets(fixture_id))


async def _predict_fixture_with_markets(fixture_id: int) -> FullPredictionResult:
    """
    Return a full multi-market prediction for a single fixture.

    Uses a separate cache key (markets:{fixture_id}) from the 1x2 cache.
    """
    cached = await _read_markets_cache(fixture_id)
    if cached:
        return cached

    try:
        result = await _build_full_prediction(fixture_id)
        await _write_markets_cache(result)
        return result
    except MatchServiceError:
        stale = await _read_markets_cache(fixture_id)
        if stale:
            return stale
        raise


def _extract_date_fixtures(envelope: dict) -> list[dict]:
    """
    match-service's GET /matches/date/:date groups fixtures as
    {success, club: [...], international: [...]} (see matchController
    .getMatchesByDate) — a different shape from the raw API-Football
    envelope ({response: [...]}) that single-fixture lookups return.
    Reading "response" here always silently returned [], which is why
    predict_fixtures_by_date/predict_league_fixtures/generate_today_tickets
    produced zero results regardless of how many real fixtures existed.
    """
    return [*envelope.get("club", []), *envelope.get("international", [])]


async def predict_fixtures_by_date(date: str, tz: str | None = None) -> list[PredictionResult]:
    """
    Return predictions for all fixtures on a given date (YYYY-MM-DD).
    Fixtures that fail individually are skipped (logged, not raised).
    """
    envelope = await match_data_service.get_fixtures_by_date(date, tz)
    fixtures = _extract_date_fixtures(envelope)

    return await _gather_predictions(fixtures, predict_fixture)


async def predict_league_fixtures(league_id: int) -> list[PredictionResult]:
    """
    Return predictions for upcoming fixtures in a league.
    Fetches today's fixtures for the league.
    """
    today = datetime.utcnow().strftime("%Y-%m-%d")
    envelope = await match_data_service.get_fixtures_by_date(today)

    fixtures: list[dict] = [
        fx for fx in _extract_date_fixtures(envelope)
        if fx.get("league", {}).get("id") == league_id
    ]

    return await _gather_predictions(fixtures, predict_fixture)


# Matches starting sooner than this are not put in a new coupon: nobody could
# act on it, and the coupon must be complete before its first kick-off.
TICKET_MIN_LEAD = timedelta(minutes=15)


def _upcoming(fixtures: list[dict], now: datetime) -> list[dict]:
    out = []
    for fx in fixtures:
        meta = _extract_fixture_meta(fx)
        if meta["status"] in ("NS", "TBD") and meta["kickoff"] is not None and meta["kickoff"] - now >= TICKET_MIN_LEAD:
            out.append(fx)
    return out


async def generate_today_tickets() -> list[Ticket]:
    """
    Today's risk-tiered coupons.

      * Built only from matches that have not started (at least 15 minutes
        ahead) — a coupon with a match already under way is not a pick.
      * Each tier's coupon is stored; once its first match kicks off it is
        locked and served as is for the rest of the day (ticket_record).
      * Redis caches the answer for 30 minutes. If match-service is down the
        locked coupons are still served; nothing is ever invented.
    """
    now = datetime.now(timezone.utc)
    today = now.strftime("%Y-%m-%d")

    cached = await _read_tickets_cache(today)
    if cached is not None:
        return cached

    locked = await ticket_record.locked_tickets(now.date()) or {}

    try:
        envelope = await match_data_service.get_fixtures_by_date(today)
    except MatchServiceError:
        logger.warning("match-service unavailable — serving locked coupons only")
        return ticket_record.order_tickets([t for tier, t in locked.items() if tier in ticket_record.TIER_ORDER])

    fixtures = _upcoming(_extract_date_fixtures(envelope), now)
    full_predictions = await _gather_predictions(fixtures, predict_fixture_with_markets)
    fresh = [t for t in ticket_generator.generate_daily_tickets(full_predictions) if t.tier not in locked]
    # The immutable nine-leg Week Ticket is published separately, before Friday.
    await ticket_record.store_tickets(now.date(), fresh)

    daily_locked = [t for tier, t in locked.items() if tier in ticket_record.TIER_ORDER]
    tickets = ticket_record.order_tickets([*daily_locked, *fresh])
    # Only cache a real result. Caching an empty list would hide a recovered
    # upstream for the next 30 minutes.
    if tickets:
        await _write_tickets_cache(today, tickets)
    return tickets

