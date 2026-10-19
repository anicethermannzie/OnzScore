"""
"Mes coupons": a signed-in user's own coupon, saved on the account and graded.

Same integrity rules as the day's coupons (services/ticket_record.py):
  * every match must be in the prediction ledger and not started yet when the
    coupon is saved — kick-off is read from the ledger, never from the client,
    and compared with the database clock;
  * a coupon can be deleted only before its first match kicks off;
  * grading reads the ledger's scores (no extra API calls); a market that
    cannot be settled from the score is counted as void, as bookmakers drop
    a void leg.
Points only, never money: 10 per counted leg of a won coupon.
"""

import json
import logging
from datetime import datetime, timezone
from typing import Optional

from src.config.database import get_pool
from src.models.user_coupons import (
    CouponCreate, CouponLeg, UserCoupon, UserCouponsResponse, UserCouponsSummary,
)
from src.services.ticket_record import grade_legs, ticket_status

logger = logging.getLogger(__name__)

POINTS_PER_LEG = 10
MAX_COUPONS_PER_DAY = 20
LIST_LIMIT = 50


class CouponsUnavailable(Exception):
    """Ledger database not configured or unreachable."""


class CouponRejected(Exception):
    """unknown_fixture | started | daily_limit | not_found"""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def _pool():
    pool = get_pool()
    if pool is None:
        raise CouponsUnavailable()
    return pool


def coupon_points(status: str, leg_results: list[str]) -> int:
    if status != "won":
        return 0
    return POINTS_PER_LEG * sum(1 for r in leg_results if r == "won")


def _row_to_coupon(row) -> UserCoupon:
    legs = json.loads(row["legs"])
    results = json.loads(row["leg_results"]) if row["leg_results"] else []
    out_legs = []
    for i, leg in enumerate(legs):
        out_legs.append(CouponLeg(**leg, result=results[i] if i < len(results) else "pending"))
    return UserCoupon(
        id=row["id"], created_at=row["created_at"], first_kickoff=row["first_kickoff"],
        # REAL columns: round back to what was stored (3.42, not 3.4200000762).
        locked=row["locked"], combined_odds=round(row["combined_odds"], 2),
        combined_probability=round(row["combined_probability"], 4), status=row["status"], legs=out_legs,
        points=coupon_points(row["status"], [leg.result for leg in out_legs]),
    )


_SELECT = (
    "SELECT id, created_at, first_kickoff, first_kickoff <= now() AS locked, combined_odds, "
    "combined_probability, status, legs::text AS legs, leg_results::text AS leg_results FROM user_coupons"
)


async def create_coupon(user_id: int, body: CouponCreate) -> UserCoupon:
    pool = _pool()
    ids = list({leg.fixture_id for leg in body.legs})
    async with pool.acquire() as conn:
        async with conn.transaction():
            today = await conn.fetchval(
                "SELECT count(*) FROM user_coupons WHERE user_id = $1 AND created_at > now() - interval '1 day'",
                user_id,
            )
            if today >= MAX_COUPONS_PER_DAY:
                raise CouponRejected("daily_limit")
            rows = await conn.fetch(
                "SELECT fixture_id, kickoff, kickoff > now() AS open FROM prediction_ledger "
                "WHERE fixture_id = ANY($1::bigint[])",
                ids,
            )
            by_id = {r["fixture_id"]: r for r in rows}
            if len(by_id) != len(ids):
                raise CouponRejected("unknown_fixture")
            if not all(r["open"] for r in by_id.values()):
                raise CouponRejected("started")

            legs = [{**leg.model_dump(), "kickoff": by_id[leg.fixture_id]["kickoff"].isoformat()} for leg in body.legs]
            combined = 1.0
            for leg in body.legs:
                combined *= leg.odds
            first = min(r["kickoff"] for r in by_id.values())
            row = await conn.fetchrow(
                "INSERT INTO user_coupons (user_id, legs, first_kickoff, combined_odds, combined_probability) "
                "VALUES ($1, $2::jsonb, $3, $4, $5) RETURNING id",
                user_id, json.dumps(legs), first, round(combined, 2), round(1 / combined, 4),
            )
            saved = await conn.fetchrow(_SELECT + " WHERE id = $1", row["id"])
    return _row_to_coupon(saved)


async def delete_coupon(user_id: int, coupon_id: int) -> None:
    pool = _pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT first_kickoff > now() AS open FROM user_coupons WHERE id = $1 AND user_id = $2",
            coupon_id, user_id,
        )
        if row is None:
            raise CouponRejected("not_found")
        if not row["open"]:
            raise CouponRejected("started")
        await conn.execute(
            "DELETE FROM user_coupons WHERE id = $1 AND user_id = $2 AND first_kickoff > now()", coupon_id, user_id,
        )


async def list_coupons(user_id: int) -> UserCouponsResponse:
    pool = _pool()
    rows = await pool.fetch(_SELECT + " WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2", user_id, LIST_LIMIT)
    coupons = [_row_to_coupon(r) for r in rows]
    counts = await pool.fetchrow(
        "SELECT count(*) AS total, count(*) FILTER (WHERE status = 'won') AS won, "
        "count(*) FILTER (WHERE status = 'lost') AS lost, count(*) FILTER (WHERE status = 'pending') AS pending "
        "FROM user_coupons WHERE user_id = $1",
        user_id,
    )
    # Points over every won coupon, not just the listed page.
    won_rows = await pool.fetch(
        "SELECT leg_results::text AS r FROM user_coupons WHERE user_id = $1 AND status = 'won'", user_id,
    )
    points = sum(coupon_points("won", json.loads(r["r"]) if r["r"] else []) for r in won_rows)
    settled = counts["won"] + counts["lost"]
    return UserCouponsResponse(
        summary=UserCouponsSummary(
            total=counts["total"], won=counts["won"], lost=counts["lost"], pending=counts["pending"],
            win_rate=round(counts["won"] / settled, 4) if settled else None, points=points,
        ),
        coupons=coupons,
    )


async def grade_open_coupons(now: Optional[datetime] = None) -> int:
    """Grade users' pending coupons whose first match has started. Returns how many settled."""
    pool = get_pool()
    if pool is None:
        return 0
    now = now or datetime.now(timezone.utc)
    rows = await pool.fetch(
        "SELECT id, legs::text AS legs FROM user_coupons "
        "WHERE status = 'pending' AND first_kickoff <= now() ORDER BY first_kickoff LIMIT 500"
    )
    settled = 0
    for row in rows:
        legs = json.loads(row["legs"])
        spec = [(leg["fixture_id"], leg.get("market_key"), datetime.fromisoformat(leg["kickoff"])) for leg in legs]
        results = await grade_legs(pool, spec, now)
        status = ticket_status(results)
        await pool.execute(
            "UPDATE user_coupons SET leg_results = $2::jsonb, status = $3::varchar, "
            "graded_at = CASE WHEN $3::varchar = 'pending' THEN NULL ELSE now() END "
            "WHERE id = $1 AND status = 'pending'",
            row["id"], json.dumps(results), status,
        )
        if status != "pending":
            settled += 1
    return settled


async def run_user_coupon_grading_job() -> None:
    try:
        n = await grade_open_coupons()
        if n:
            logger.info("Settled %d user coupon(s)", n)
    except Exception:
        logger.warning("User coupon grading failed", exc_info=True)
