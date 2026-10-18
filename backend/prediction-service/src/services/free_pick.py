"""
Free pick of the day: one fixture per day whose full analysis — every market,
the factor breakdown, deep analysis — is open to everyone, free plan and
anonymous visitors included.

Why: competitors convert with "one free prediction a day". Showing the whole
product on one match, every day, is the honest version of a free trial.

Selection rules:
  * among today's fixtures that have not started and kick off at least
    MIN_LEAD later, pick the highest-confidence 1X2 prediction (ties broken by
    the probability of the predicted outcome);
  * the choice is written once per UTC day with SET NX, so every user and every
    replica sees the same match and it never changes during the day;
  * picking reuses today's predictions, which the home page already computes
    and caches, so it does not add API-Football quota in normal use.

Entitlement: fixture routes resolve the viewer through viewer_for_fixture(),
which flags that one fixture as the free pick: a free viewer then also sees
both teams to score and total goals there (and the factor breakdown), enough
to check the model the next day — never all 18 markets, or the free pick
would hand out a whole coupon. It only *reads* the
stored pick, so opening any match never triggers the selection itself.
"""

import logging
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import Depends, Path
from pydantic import BaseModel

from src.config.database import get_pool
from src.config.redis_client import get_redis, note_redis_failure
from src.middleware.auth import Viewer, get_viewer
from src.models.prediction import PredictionResult
from src.services.match_data_service import MatchServiceError, match_data_service

logger = logging.getLogger(__name__)

MIN_LEAD = timedelta(minutes=30)
# Kept a week so the last free picks and their results can be shown (only
# today's key unlocks anything, see viewer_for_fixture).
KEY_TTL_SECONDS = 8 * 24 * 3600
HISTORY_DAYS = 7
# When no fixture qualifies, remember that briefly instead of recomputing on
# every request; a later fixture list (or tomorrow) gets a fresh attempt.
NONE_TTL_SECONDS = 30 * 60
CONFIDENCE_RANK = {"high": 3, "medium": 2, "low": 1}


class FreePick(BaseModel):
    date: str
    fixture_id: int
    home_team: str
    away_team: str
    league_name: str
    kickoff: Optional[datetime] = None
    chosen_at: datetime


class FreePickResult(BaseModel):
    """A past free pick and how it ended (from the track-record ledger)."""
    date: str
    fixture_id: int
    home_team: str
    away_team: str
    league_name: str
    predicted: Optional[str] = None
    outcome: Literal["won", "lost", "pending", "void"]
    home_goals: Optional[int] = None
    away_goals: Optional[int] = None


def _key(date: str) -> str:
    return f"free-pick:{date}"


def _today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _kickoff(fx: dict) -> Optional[datetime]:
    raw = (fx.get("fixture") or {}).get("date")
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def rank(prediction: PredictionResult) -> tuple[int, float]:
    top = max(prediction.home_win, prediction.draw, prediction.away_win)
    return CONFIDENCE_RANK.get(prediction.confidence, 0), top


def eligible_fixtures(fixtures: list[dict], now: datetime) -> list[dict]:
    out = []
    for fx in fixtures:
        status = ((fx.get("fixture") or {}).get("status") or {}).get("short")
        kickoff = _kickoff(fx)
        if status in {"NS", "TBD"} and kickoff and kickoff - now >= MIN_LEAD:
            out.append(fx)
    return out


async def read_free_pick(date: Optional[str] = None) -> Optional[FreePick]:
    """The stored pick for `date` (default today), or None. Never computes."""
    try:
        raw = await get_redis().get(_key(date or _today()))
    except Exception as exc:
        note_redis_failure(exc, "free pick read")
        return None
    if not raw or raw in (b"none", "none"):
        return None
    try:
        return FreePick.model_validate_json(raw)
    except ValueError:
        return None


async def choose_free_pick(now: Optional[datetime] = None) -> Optional[FreePick]:
    """Return today's pick, choosing and storing it on the first call of the day."""
    from src.services.prediction_service import _extract_date_fixtures, _gather_predictions, predict_fixture

    now = now or datetime.now(timezone.utc)
    date = now.strftime("%Y-%m-%d")
    key = _key(date)
    try:
        stored = await get_redis().get(key)
    except Exception as exc:
        note_redis_failure(exc, "free pick read")
        stored = None
    if stored in (b"none", "none"):
        return None
    if stored:
        try:
            return FreePick.model_validate_json(stored)
        except ValueError:
            pass

    try:
        envelope = await match_data_service.get_fixtures_by_date(date)
    except MatchServiceError as exc:
        logger.info("Free pick: fixtures unavailable (%s)", exc)
        return None
    candidates = eligible_fixtures(_extract_date_fixtures(envelope), now)
    by_id = {fx["fixture"]["id"]: fx for fx in candidates}
    predictions: list[PredictionResult] = await _gather_predictions(candidates, predict_fixture)
    predictions = [p for p in predictions if p.fixture_id in by_id]

    if not predictions:
        try:
            await get_redis().set(key, "none", ex=NONE_TTL_SECONDS, nx=True)
        except Exception as exc:
            note_redis_failure(exc, "free pick write")
        return None

    best = max(predictions, key=rank)
    fx = by_id[best.fixture_id]
    pick = FreePick(
        date=date,
        fixture_id=best.fixture_id,
        home_team=best.home_team,
        away_team=best.away_team,
        league_name=(fx.get("league") or {}).get("name", ""),
        kickoff=_kickoff(fx),
        chosen_at=now,
    )
    try:
        stored_now = await get_redis().set(key, pick.model_dump_json(), ex=KEY_TTL_SECONDS, nx=True)
        if not stored_now:
            # Another request or replica chose first: theirs is the pick.
            existing = await get_redis().get(key)
            if existing and existing not in (b"none", "none"):
                return FreePick.model_validate_json(existing)
    except Exception as exc:
        note_redis_failure(exc, "free pick write")
    return pick


async def viewer_for_fixture(
    fixture_id: int = Path(..., gt=0, description="API-Football fixture ID"),
    viewer: Viewer = Depends(get_viewer),
) -> Viewer:
    """Dependency for fixture routes: flags today's free pick for a free viewer."""
    if viewer.is_vip:
        return viewer
    pick = await read_free_pick()
    if pick is not None and pick.fixture_id == fixture_id:
        return replace(viewer, free_pick=True)
    return viewer


async def recent_results(days: int = HISTORY_DAYS, now: Optional[datetime] = None) -> list[FreePickResult]:
    """
    The free picks of the previous `days` days, newest first, each with its
    graded outcome — wins and losses alike, so visitors can judge for
    themselves. Picks never recorded in the ledger are left out. Never raises.
    """
    now = now or datetime.now(timezone.utc)
    dates = [(now - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(1, days + 1)]
    try:
        raws = await get_redis().mget([_key(d) for d in dates])
    except Exception as exc:
        note_redis_failure(exc, "free pick history read")
        return []
    picks: list[FreePick] = []
    for raw in raws or []:
        if not raw or raw in (b"none", "none"):
            continue
        try:
            picks.append(FreePick.model_validate_json(raw))
        except ValueError:
            continue
    pool = get_pool()
    if not picks or pool is None:
        return []
    try:
        rows = await pool.fetch(
            "SELECT fixture_id, predicted, is_correct, home_goals, away_goals, voided_at "
            "FROM prediction_ledger WHERE fixture_id = ANY($1::bigint[])",
            [p.fixture_id for p in picks],
        )
    except Exception:
        logger.warning("Free pick history: ledger read failed", exc_info=True)
        return []
    by_id = {r["fixture_id"]: r for r in rows}
    out: list[FreePickResult] = []
    for p in picks:
        row = by_id.get(p.fixture_id)
        if row is None:
            continue
        if row["voided_at"] is not None:
            outcome = "void"
        elif row["is_correct"] is None:
            outcome = "pending"
        else:
            outcome = "won" if row["is_correct"] else "lost"
        out.append(FreePickResult(
            date=p.date, fixture_id=p.fixture_id, home_team=p.home_team, away_team=p.away_team,
            league_name=p.league_name, predicted=row["predicted"], outcome=outcome,
            home_goals=row["home_goals"], away_goals=row["away_goals"],
        ))
    return out
