"""
"My picks": a signed-in user's own 1X2 calls, graded like the model's.

Rules (same integrity as the public track record):
  * a pick can be made or changed only while the match has not started — the
    database checks kick-off against its own clock;
  * a pick needs the match to be in the prediction ledger, i.e. a prediction
    was shown for it before kick-off (opening the match page does that);
  * grading is read from the ledger: no extra match-service calls.
"""

from typing import Optional

from src.config.database import get_pool
from src.models.my_picks import MyPick, MyPicksResponse, MyPicksSummary, MyPicksWindow


class MyPicksUnavailable(Exception):
    """Ledger database not configured or unreachable."""


class PickRejected(Exception):
    """The pick cannot be stored (unknown match, or it has started)."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


_SELECT = """
SELECT p.fixture_id, p.pick, l.home_team, l.away_team, l.league_name, l.kickoff,
       l.predicted AS model_pick, l.kickoff <= now() AS locked,
       CASE WHEN l.voided_at IS NOT NULL THEN 'void'
            WHEN l.graded_at IS NULL THEN 'pending'
            WHEN l.actual = p.pick THEN 'correct'
            ELSE 'missed' END AS status,
       l.actual, l.home_goals, l.away_goals
FROM user_picks p
JOIN prediction_ledger l USING (fixture_id)
"""


def _pool():
    pool = get_pool()
    if pool is None:
        raise MyPicksUnavailable()
    return pool


async def set_pick(user_id: int, fixture_id: int, pick: str) -> MyPick:
    pool = _pool()
    async with pool.acquire() as conn:
        async with conn.transaction():
            row = await conn.fetchrow(
                "SELECT kickoff > now() AS open FROM prediction_ledger WHERE fixture_id = $1",
                fixture_id,
            )
            if row is None:
                raise PickRejected("unknown_fixture")
            if not row["open"]:
                raise PickRejected("started")
            await conn.execute(
                """
                INSERT INTO user_picks (user_id, fixture_id, pick) VALUES ($1, $2, $3)
                ON CONFLICT (user_id, fixture_id) DO UPDATE SET pick = EXCLUDED.pick, updated_at = now()
                """,
                user_id, fixture_id, pick,
            )
            saved = await conn.fetchrow(_SELECT + " WHERE p.user_id = $1 AND p.fixture_id = $2", user_id, fixture_id)
    return MyPick(**dict(saved))


async def delete_pick(user_id: int, fixture_id: int) -> bool:
    """Remove a pick before kick-off. Returns False when there was nothing to remove."""
    pool = _pool()
    status = await pool.execute(
        """
        DELETE FROM user_picks p USING prediction_ledger l
        WHERE p.user_id = $1 AND p.fixture_id = $2 AND l.fixture_id = p.fixture_id AND l.kickoff > now()
        """,
        user_id, fixture_id,
    )
    if status.endswith(" 1"):
        return True
    locked = await pool.fetchval(
        "SELECT 1 FROM user_picks p JOIN prediction_ledger l USING (fixture_id) WHERE p.user_id = $1 AND p.fixture_id = $2",
        user_id, fixture_id,
    )
    if locked:
        raise PickRejected("started")
    return False


async def get_pick(user_id: int, fixture_id: int) -> Optional[MyPick]:
    row = await _pool().fetchrow(_SELECT + " WHERE p.user_id = $1 AND p.fixture_id = $2", user_id, fixture_id)
    return MyPick(**dict(row)) if row else None


POINTS_CORRECT = 10
POINTS_BEAT_MODEL = 5


def points(correct: int, beat_model: int) -> int:
    """Training-mode score: no money, just how often the user called it."""
    return correct * POINTS_CORRECT + beat_model * POINTS_BEAT_MODEL


async def list_picks(user_id: int, limit: int = 50) -> MyPicksResponse:
    pool = _pool()
    rows = await pool.fetch(_SELECT + " WHERE p.user_id = $1 ORDER BY l.kickoff DESC LIMIT $2", user_id, limit)
    totals = await pool.fetchrow(
        """
        SELECT count(*) FILTER (WHERE l.graded_at IS NOT NULL)                      AS graded,
               count(*) FILTER (WHERE l.graded_at IS NOT NULL AND l.actual = p.pick)  AS correct,
               count(*) FILTER (WHERE l.graded_at IS NULL AND l.voided_at IS NULL)    AS pending,
               count(*) FILTER (WHERE l.graded_at IS NOT NULL AND l.is_correct)       AS model_correct,
               count(*) FILTER (WHERE l.graded_at IS NOT NULL AND l.actual = p.pick AND NOT l.is_correct) AS beat_model,
               count(*) FILTER (WHERE l.graded_at IS NOT NULL AND l.kickoff >= now() - interval '14 days') AS graded_14,
               count(*) FILTER (WHERE l.graded_at IS NOT NULL AND l.kickoff >= now() - interval '14 days'
                                  AND l.actual = p.pick)                               AS correct_14,
               count(*) FILTER (WHERE l.graded_at IS NOT NULL AND l.kickoff >= now() - interval '14 days'
                                  AND l.is_correct)                                    AS model_correct_14,
               count(*) FILTER (WHERE l.graded_at IS NOT NULL AND l.kickoff >= now() - interval '14 days'
                                  AND l.actual = p.pick AND NOT l.is_correct)          AS beat_model_14
        FROM user_picks p JOIN prediction_ledger l USING (fixture_id)
        WHERE p.user_id = $1
        """,
        user_id,
    )
    graded = totals["graded"]

    def rate(n: int) -> Optional[float]:
        return round(n / graded, 4) if graded else None

    return MyPicksResponse(
        summary=MyPicksSummary(
            graded=graded,
            correct=totals["correct"],
            accuracy=rate(totals["correct"]),
            pending=totals["pending"],
            model_correct=totals["model_correct"],
            model_accuracy=rate(totals["model_correct"]),
            points=points(totals["correct"], totals["beat_model"]),
            beat_model=totals["beat_model"],
            last_14_days=MyPicksWindow(
                graded=totals["graded_14"],
                correct=totals["correct_14"],
                model_correct=totals["model_correct_14"],
                points=points(totals["correct_14"], totals["beat_model_14"]),
            ),
        ),
        picks=[MyPick(**dict(r)) for r in rows],
    )
