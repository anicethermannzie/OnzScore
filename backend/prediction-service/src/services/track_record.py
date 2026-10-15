"""
Prediction ledger: record every 1X2 prediction before kick-off, grade it after
the final whistle, and report the measured track record.

Why this exists: an accuracy figure that is typed into a landing page cannot be
checked. One computed from predictions that were locked in before the match
started can. The rules that make the record honest:

  1. Only a prediction for a fixture that has NOT started is recorded
     (status NS/TBD and kickoff in the future — checked here and again in SQL
     against the database clock).
  2. A pending prediction may be refreshed until kick-off (users always saw the
     latest one), but never after. Graded and voided rows are never touched.
  3. Every recorded prediction is graded or voided — nothing is dropped because
     it lost. Postponed-then-rescheduled fixtures stay pending on the new date;
     cancelled, abandoned or awarded ones are voided and shown as such.
  4. 1X2 settles on the 90-minute score (score.fulltime), like the market itself:
     a match decided in extra time or on penalties was a draw after 90 minutes.

Ledger failures are logged and swallowed: a prediction is never withheld from a
user because the ledger could not be written.
"""

import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional

from src.config.database import get_pool
from src.config.redis_client import get_redis, note_redis_failure
from src.config.settings import settings
from src.models.prediction import FullPredictionResult, PredictionResult
from src.models.track_record import (
    CalibrationBucket,
    ConfidenceRecord,
    LeagueRecord,
    OverallRecord,
    RecordSummary,
    SettledPrediction,
    TrackRecordResponse,
)
from src.services.match_data_service import MatchDataService, MatchServiceError, match_data_service

logger = logging.getLogger(__name__)

NOT_STARTED = {"NS", "TBD"}
FINISHED = {"FT", "AET", "PEN"}
VOID_STATUSES = {"CANC": "cancelled", "ABD": "abandoned", "AWD": "awarded", "WO": "walkover"}
POSTPONED = {"PST", "SUSP", "INT"}

# A fixture still not final this long after kick-off is voided as unresolved,
# so a stuck row cannot sit in "pending" forever.
UNRESOLVED_AFTER = timedelta(days=4)
# Matches last ~2h; grading earlier only spends a lookup to learn "not yet".
GRADE_AFTER = timedelta(hours=2, minutes=15)

MIN_SAMPLE = 30
RECORD_WRITE_TIMEOUT = 2.0
CACHE_KEY = "track-record:summary"
CACHE_TTL = 300

METHODOLOGY = (
    "Every match-result (1X2) prediction Matchwise shows before kick-off is saved "
    "with its probabilities and locked when the match starts. After the final "
    "whistle it is graded against the 90-minute score. Cancelled or abandoned "
    "matches are voided, never removed. Accuracy is correct picks divided by "
    "graded picks. The Brier score measures how good the probabilities were "
    "(0 is perfect; guessing one third each scores 0.667)."
)


# ── Pure helpers (no I/O) ────────────────────────────────────────────────────

def outcome_from_score(home_goals: int, away_goals: int) -> str:
    if home_goals > away_goals:
        return "HOME_WIN"
    if home_goals < away_goals:
        return "AWAY_WIN"
    return "DRAW"


def brier_score(home_p: float, draw_p: float, away_p: float, actual: str) -> float:
    """Three-outcome Brier score: sum of squared errors over the outcomes."""
    observed = {"HOME_WIN": (1, 0, 0), "DRAW": (0, 1, 0), "AWAY_WIN": (0, 0, 1)}[actual]
    return sum((p - o) ** 2 for p, o in zip((home_p, draw_p, away_p), observed))


@dataclass(frozen=True)
class Settlement:
    """What a fixture lookup says about an open prediction."""
    kind: str  # "final" | "void" | "pending"
    actual: Optional[str] = None
    home_goals: Optional[int] = None
    away_goals: Optional[int] = None
    void_reason: Optional[str] = None
    new_kickoff: Optional[datetime] = None
    # Half-time score, used to grade half-time markets in coupons. None when
    # the provider did not report it.
    ht_home_goals: Optional[int] = None
    ht_away_goals: Optional[int] = None


def _parse_kickoff(fx: dict) -> Optional[datetime]:
    raw = (fx.get("fixture") or {}).get("date")
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def settle_fixture(fx: dict, recorded_kickoff: datetime, now: datetime) -> Settlement:
    """
    Decide how an open prediction settles from a raw API-Football fixture.
    """
    status = ((fx.get("fixture") or {}).get("status") or {}).get("short", "")

    if status in FINISHED:
        # score.fulltime is the 90-minute score, even when the match went to
        # extra time; goals{} would include extra-time goals.
        fulltime = (fx.get("score") or {}).get("fulltime") or {}
        home, away = fulltime.get("home"), fulltime.get("away")
        if (home is None or away is None) and status == "FT":
            goals = fx.get("goals") or {}
            home, away = goals.get("home"), goals.get("away")
        if home is None or away is None:
            return Settlement("pending")
        halftime = (fx.get("score") or {}).get("halftime") or {}
        ht_home, ht_away = halftime.get("home"), halftime.get("away")
        ht = (int(ht_home), int(ht_away)) if ht_home is not None and ht_away is not None else (None, None)
        return Settlement("final", outcome_from_score(home, away), int(home), int(away),
                          ht_home_goals=ht[0], ht_away_goals=ht[1])

    if status in VOID_STATUSES:
        return Settlement("void", void_reason=VOID_STATUSES[status])

    if status in POSTPONED:
        new_kickoff = _parse_kickoff(fx)
        if new_kickoff and new_kickoff > now and new_kickoff != recorded_kickoff:
            return Settlement("pending", new_kickoff=new_kickoff)

    if now - recorded_kickoff > UNRESOLVED_AFTER:
        return Settlement("void", void_reason="postponed" if status in POSTPONED else "unresolved")

    return Settlement("pending")


# Probability bands for the calibration chart: the model's probability for its
# own pick is always at least 1/3. width_bucket returns i for EDGES[i-1] <= p < EDGES[i].
CALIBRATION_EDGES = [0.0, 0.4, 0.5, 0.6, 0.7, 0.8, 1.01]


def _calibration(rows) -> list[CalibrationBucket]:
    by_bucket = {r["bucket"]: r for r in rows}
    out = []
    for i in range(1, len(CALIBRATION_EDGES)):
        r = by_bucket.get(i)
        graded = r["graded"] if r else 0
        correct = r["correct"] if r else 0
        out.append(CalibrationBucket(
            low=CALIBRATION_EDGES[i - 1] if i > 1 else 0.33,
            high=min(CALIBRATION_EDGES[i], 1.0),
            graded=graded,
            correct=correct,
            hit_rate=_accuracy(correct, graded),
            avg_predicted_prob=_round(r["avg_prob"]) if r else None,
        ))
    return out


def _accuracy(correct: int, graded: int) -> Optional[float]:
    return round(correct / graded, 4) if graded else None


def _round(value) -> Optional[float]:
    return round(float(value), 4) if value is not None else None


# ── Recording ────────────────────────────────────────────────────────────────

_UPSERT_SQL = """
INSERT INTO prediction_ledger (
    fixture_id, league_id, league_name, home_team, away_team, kickoff,
    predicted, confidence, home_win_prob, draw_prob, away_win_prob, model_version,
    snapshot, markets_snapshot
)
SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb
WHERE $6 > now()
ON CONFLICT (fixture_id) DO UPDATE SET
    league_name   = EXCLUDED.league_name,
    kickoff       = EXCLUDED.kickoff,
    predicted     = EXCLUDED.predicted,
    confidence    = EXCLUDED.confidence,
    home_win_prob = EXCLUDED.home_win_prob,
    draw_prob     = EXCLUDED.draw_prob,
    away_win_prob = EXCLUDED.away_win_prob,
    model_version = EXCLUDED.model_version,
    snapshot      = EXCLUDED.snapshot,
    -- A 1X2-only refresh keeps the last full multi-market snapshot.
    markets_snapshot = COALESCE(EXCLUDED.markets_snapshot, prediction_ledger.markets_snapshot),
    predicted_at  = now()
WHERE prediction_ledger.graded_at IS NULL
  AND prediction_ledger.voided_at IS NULL
  AND prediction_ledger.kickoff > now()
"""


def _base_json(result: PredictionResult) -> str:
    """The 1X2 part of a prediction (a FullPredictionResult minus its markets)."""
    return result.model_dump_json(include=set(PredictionResult.model_fields), exclude={"cached"})


async def read_frozen(fixture_id: int, *, full: bool) -> Optional[PredictionResult]:
    """
    The prediction served before kick-off, or None (no ledger, never shown
    before kick-off, voided, or recorded before snapshots existed).
    full=True asks for the multi-market snapshot. Never raises.
    """
    pool = get_pool()
    if pool is None:
        return None
    try:
        row = await asyncio.wait_for(
            pool.fetchrow(
                "SELECT snapshot::text AS s, markets_snapshot::text AS m FROM prediction_ledger "
                "WHERE fixture_id = $1 AND voided_at IS NULL",
                fixture_id,
            ),
            timeout=RECORD_WRITE_TIMEOUT,
        )
    except Exception:
        logger.warning("Frozen prediction read failed for fixture %s", fixture_id, exc_info=True)
        return None
    if row is None:
        return None
    try:
        if full:
            return FullPredictionResult.model_validate_json(row["m"]) if row["m"] else None
        return PredictionResult.model_validate_json(row["s"]) if row["s"] else None
    except Exception:
        logger.warning("Frozen prediction for fixture %s does not parse", fixture_id, exc_info=True)
        return None


async def record_prediction(
    result: PredictionResult,
    *,
    kickoff: Optional[datetime],
    status: str,
    league_name: str = "",
    now: Optional[datetime] = None,
) -> bool:
    """
    Write a pre-kick-off prediction to the ledger. Returns True when a row was
    inserted or refreshed. Never raises.
    """
    pool = get_pool()
    if pool is None or kickoff is None:
        return False
    now = now or datetime.now(timezone.utc)
    if status not in NOT_STARTED or kickoff <= now:
        return False

    try:
        outcome = await asyncio.wait_for(
            pool.execute(
                _UPSERT_SQL,
                result.fixture_id,
                result.league_id,
                league_name,
                result.home_team,
                result.away_team,
                kickoff,
                result.prediction,
                result.confidence,
                result.home_win,
                result.draw,
                result.away_win,
                settings.model_version,
                _base_json(result),
                result.model_dump_json() if isinstance(result, FullPredictionResult) else None,
            ),
            timeout=RECORD_WRITE_TIMEOUT,
        )
        return outcome.endswith(" 1")
    except Exception:
        logger.warning("Track record write failed for fixture %s", result.fixture_id, exc_info=True)
        return False


# ── Grading ──────────────────────────────────────────────────────────────────

async def grade_open_predictions(
    svc: MatchDataService = match_data_service,
    now: Optional[datetime] = None,
) -> dict[str, int]:
    """
    Settle open predictions whose match should be over. Bounded per run (each
    row costs one fixture lookup). Returns counts by outcome for logging/tests.
    """
    counts = {"graded": 0, "voided": 0, "rescheduled": 0, "pending": 0, "errors": 0}
    pool = get_pool()
    if pool is None:
        return counts
    now = now or datetime.now(timezone.utc)

    rows = await pool.fetch(
        """
        SELECT fixture_id, kickoff, home_win_prob, draw_prob, away_win_prob, predicted
        FROM prediction_ledger
        WHERE graded_at IS NULL AND voided_at IS NULL AND kickoff < $1
        ORDER BY kickoff
        LIMIT $2
        """,
        now - GRADE_AFTER,
        settings.track_record_grading_batch,
    )

    for row in rows:
        fixture_id = row["fixture_id"]
        try:
            envelope = await svc.get_fixture(fixture_id)
        except MatchServiceError as exc:
            logger.info("Grading lookup failed for fixture %s: %s", fixture_id, exc)
            counts["errors"] += 1
            continue
        fixtures = envelope.get("response") or []
        if not fixtures:
            counts["errors"] += 1
            continue

        s = settle_fixture(fixtures[0], row["kickoff"], now)
        if s.kind == "final":
            await pool.execute(
                """
                UPDATE prediction_ledger
                SET actual = $2, home_goals = $3, away_goals = $4,
                    is_correct = (predicted = $2), brier = $5, graded_at = now(),
                    ht_home_goals = $6, ht_away_goals = $7
                WHERE fixture_id = $1 AND graded_at IS NULL AND voided_at IS NULL
                """,
                fixture_id, s.actual, s.home_goals, s.away_goals,
                brier_score(row["home_win_prob"], row["draw_prob"], row["away_win_prob"], s.actual),
                s.ht_home_goals, s.ht_away_goals,
            )
            counts["graded"] += 1
        elif s.kind == "void":
            await pool.execute(
                """
                UPDATE prediction_ledger SET voided_at = now(), void_reason = $2
                WHERE fixture_id = $1 AND graded_at IS NULL AND voided_at IS NULL
                """,
                fixture_id, s.void_reason,
            )
            counts["voided"] += 1
        elif s.new_kickoff is not None:
            await pool.execute(
                """
                UPDATE prediction_ledger SET kickoff = $2
                WHERE fixture_id = $1 AND graded_at IS NULL AND voided_at IS NULL
                """,
                fixture_id, s.new_kickoff,
            )
            counts["rescheduled"] += 1
        else:
            counts["pending"] += 1

    if counts["graded"] or counts["voided"]:
        await _invalidate_cache()
    return counts


async def run_grading_job() -> None:
    """Scheduler entry point."""
    try:
        counts = await grade_open_predictions()
        if any(counts.values()):
            logger.info("Track record grading: %s", counts)
    except Exception:
        logger.exception("Track record grading failed")


# ── Reporting ────────────────────────────────────────────────────────────────

async def _invalidate_cache() -> None:
    try:
        await get_redis().delete(CACHE_KEY)
    except Exception as exc:
        note_redis_failure(exc, "track record cache invalidate")


async def _read_cache() -> Optional[TrackRecordResponse]:
    try:
        raw = await get_redis().get(CACHE_KEY)
        if raw:
            return TrackRecordResponse.model_validate_json(raw)
    except Exception as exc:
        note_redis_failure(exc, "track record cache read")
    return None


async def _write_cache(report: TrackRecordResponse) -> None:
    try:
        await get_redis().setex(CACHE_KEY, CACHE_TTL, report.model_dump_json())
    except Exception as exc:
        logger.warning("Redis track record write failed: %s", exc)


class TrackRecordUnavailable(Exception):
    """The ledger is not configured or not reachable."""


async def build_track_record() -> TrackRecordResponse:
    pool = get_pool()
    if pool is None:
        raise TrackRecordUnavailable()

    async with pool.acquire() as conn:
        overall = await conn.fetchrow(
            """
            SELECT
                count(*) FILTER (WHERE graded_at IS NOT NULL)                       AS graded,
                count(*) FILTER (WHERE is_correct)                                  AS correct,
                count(*) FILTER (WHERE graded_at IS NULL AND voided_at IS NULL)     AS pending,
                count(*) FILTER (WHERE voided_at IS NOT NULL)                       AS voided,
                avg(brier)                                                          AS brier,
                avg((actual = 'HOME_WIN')::int) FILTER (WHERE graded_at IS NOT NULL) AS home_baseline,
                min(kickoff) FILTER (WHERE graded_at IS NOT NULL)                   AS since
            FROM prediction_ledger
            """
        )
        recent30 = await conn.fetchrow(
            """
            SELECT count(*) AS graded, count(*) FILTER (WHERE is_correct) AS correct, avg(brier) AS brier
            FROM prediction_ledger
            WHERE graded_at IS NOT NULL AND kickoff >= now() - interval '30 days'
            """
        )
        by_conf = await conn.fetch(
            """
            SELECT confidence,
                   count(*) AS graded,
                   count(*) FILTER (WHERE is_correct) AS correct,
                   avg(brier) AS brier,
                   avg(CASE predicted WHEN 'HOME_WIN' THEN home_win_prob
                                      WHEN 'DRAW'     THEN draw_prob
                                      ELSE away_win_prob END) AS avg_predicted_prob
            FROM prediction_ledger
            WHERE graded_at IS NOT NULL
            GROUP BY confidence
            ORDER BY array_position(ARRAY['high','medium','low'], confidence)
            """
        )
        calibration = await conn.fetch(
            """
            WITH p AS (
              SELECT is_correct,
                     CASE predicted WHEN 'HOME_WIN' THEN home_win_prob
                                    WHEN 'DRAW'     THEN draw_prob
                                    ELSE away_win_prob END AS prob
              FROM prediction_ledger WHERE graded_at IS NOT NULL
            )
            SELECT width_bucket(prob, $1::float8[]) AS bucket,
                   count(*) AS graded,
                   count(*) FILTER (WHERE is_correct) AS correct,
                   avg(prob) AS avg_prob
            FROM p GROUP BY bucket ORDER BY bucket
            """,
            CALIBRATION_EDGES,
        )
        by_league = await conn.fetch(
            """
            SELECT league_id, max(league_name) AS league_name,
                   count(*) AS graded,
                   count(*) FILTER (WHERE is_correct) AS correct,
                   avg(brier) AS brier
            FROM prediction_ledger
            WHERE graded_at IS NOT NULL
            GROUP BY league_id
            HAVING count(*) >= 5
            ORDER BY count(*) DESC, league_id
            LIMIT 12
            """
        )
        recent = await conn.fetch(
            """
            SELECT fixture_id, league_name, home_team, away_team, kickoff, predicted, confidence,
                   CASE predicted WHEN 'HOME_WIN' THEN home_win_prob
                                  WHEN 'DRAW'     THEN draw_prob
                                  ELSE away_win_prob END AS predicted_prob,
                   actual, home_goals, away_goals, is_correct, void_reason
            FROM prediction_ledger
            WHERE graded_at IS NOT NULL OR voided_at IS NOT NULL
            ORDER BY kickoff DESC, fixture_id DESC
            LIMIT 20
            """
        )

    return TrackRecordResponse(
        model_version=settings.model_version,
        generated_at=datetime.now(timezone.utc),
        min_sample=MIN_SAMPLE,
        overall=OverallRecord(
            graded=overall["graded"],
            correct=overall["correct"],
            accuracy=_accuracy(overall["correct"], overall["graded"]),
            brier=_round(overall["brier"]),
            pending=overall["pending"],
            voided=overall["voided"],
            home_baseline=_round(overall["home_baseline"]),
            since=overall["since"],
        ),
        last_30_days=RecordSummary(
            graded=recent30["graded"],
            correct=recent30["correct"],
            accuracy=_accuracy(recent30["correct"], recent30["graded"]),
            brier=_round(recent30["brier"]),
        ),
        by_confidence=[
            ConfidenceRecord(
                confidence=r["confidence"],
                graded=r["graded"],
                correct=r["correct"],
                accuracy=_accuracy(r["correct"], r["graded"]),
                brier=_round(r["brier"]),
                avg_predicted_prob=_round(r["avg_predicted_prob"]),
            )
            for r in by_conf
        ],
        calibration=_calibration(calibration),
        by_league=[
            LeagueRecord(
                league_id=r["league_id"],
                league_name=r["league_name"],
                graded=r["graded"],
                correct=r["correct"],
                accuracy=_accuracy(r["correct"], r["graded"]),
                brier=_round(r["brier"]),
            )
            for r in by_league
        ],
        recent=[
            SettledPrediction(**{**dict(r), "predicted_prob": round(float(r["predicted_prob"]), 4)})
            for r in recent
        ],
        methodology=METHODOLOGY,
    )


async def get_track_record() -> TrackRecordResponse:
    cached = await _read_cache()
    if cached:
        return cached
    report = await build_track_record()
    await _write_cache(report)
    return report
