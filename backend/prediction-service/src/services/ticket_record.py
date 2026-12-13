"""
Coupons (tickets) that can be checked, like the 1X2 track record.

  * Freeze: each tier's coupon is stored per UTC day. It may be rebuilt while
    none of its matches has started; once its first match kicks off it is
    locked (enforced in SQL with the database clock).
  * Grade: every leg is settled from the final and half-time scores the
    prediction ledger already collects (no extra API calls). A coupon is lost
    as soon as one leg loses, won when every remaining leg has won; a void leg
    (cancelled match, push on draw-no-bet) is dropped, as bookmakers do.
  * Results: the last days' coupons with their outcome, for everyone.

Markets that cannot be settled from the score (corners, comebacks, leads)
are kept out of coupons by the ticket generator (_NEVER_IN_TICKETS).
"""

import json
import logging
import re
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from src.config.database import get_pool
from src.models.prediction import Ticket

logger = logging.getLogger(__name__)

# A leg whose match never reaches the ledger as graded/voided after this long
# is treated as void, so a coupon cannot stay pending forever.
UNRESOLVED_AFTER = timedelta(days=4)
TIER_ORDER = ["ultra_safe", "safe", "moderate", "risky"]

Score = tuple[int, int]


def _result(h: int, a: int) -> str:
    return "home" if h > a else "away" if a > h else "draw"


def evaluate_leg(market: str, ft: Score, ht: Optional[Score]) -> Optional[str]:
    """
    'won' | 'lost' | 'void' for a market given the 90-minute score `ft` and
    the half-time score `ht`; None when the market cannot be settled from
    the scores available (unknown market, or half-time score missing).
    """
    h, a = ft
    total = h + a
    res = _result(h, a)
    win = lambda ok: "won" if ok else "lost"  # noqa: E731

    simple = {
        "home_win": res == "home", "draw": res == "draw", "away_win": res == "away",
        "btts_yes": h > 0 and a > 0, "btts_no": h == 0 or a == 0,
        "dc_1x": res != "away", "dc_12": res != "draw", "dc_x2": res != "home",
        "home_clean_sheet": a == 0, "away_clean_sheet": h == 0,
        "home_clean_sheet_no": a > 0, "away_clean_sheet_no": h > 0,
    }
    if market in simple:
        return win(simple[market])

    if market in ("home_dnb", "away_dnb"):
        if res == "draw":
            return "void"
        return win(res == ("home" if market == "home_dnb" else "away"))

    # Goal lines only (0.5-5.5). over_8_5 and up are CORNER lines in this
    # model (see ticket_generator) and cannot be graded from the score.
    m = re.fullmatch(r"(over|under)_([0-5])_5", market)
    if m:
        line = int(m.group(2))
        return win(total > line if m.group(1) == "over" else total <= line)

    m = re.fullmatch(r"(home|away)_(over|under)_(\d)_5", market)
    if m:
        goals = h if m.group(1) == "home" else a
        line = int(m.group(3))
        return win(goals > line if m.group(2) == "over" else goals <= line)

    m = re.fullmatch(r"correct_score_(\d+)_(\d+)", market)
    if m:
        return win((h, a) == (int(m.group(1)), int(m.group(2))))

    m = re.fullmatch(r"(home_minus|tie_minus|away_plus)_(\d)", market)
    if m:
        k, margin = int(m.group(2)), h - a
        return win(margin > k if m.group(1) == "home_minus" else margin == k if m.group(1) == "tie_minus" else margin < k)

    m = re.fullmatch(r"btts_(yes|no)_(home|draw|away)", market)
    if m:
        btts = h > 0 and a > 0
        return win((btts if m.group(1) == "yes" else not btts) and res == m.group(2))

    m = re.fullmatch(r"btts_(yes|no)_(over|under)_(\d)_5", market)
    if m:
        btts = h > 0 and a > 0
        line = int(m.group(3))
        goals_ok = total > line if m.group(2) == "over" else total <= line
        return win((btts if m.group(1) == "yes" else not btts) and goals_ok)

    # Everything below needs the half-time score.
    if ht is None:
        return None
    hh, ha = ht
    ht_res = _result(hh, ha)
    second = _result(h - hh, a - ha)

    if market in ("home_win_ht", "draw_ht", "away_win_ht"):
        return win(ht_res == market.split("_")[0])
    m = re.fullmatch(r"htft_(home|draw|away)_(home|draw|away)", market)
    if m:
        return win(ht_res == m.group(1) and res == m.group(2))
    if market in ("home_win_both", "away_win_both"):
        side = market.split("_")[0]
        return win(ht_res == side and second == side)
    if market in ("home_win_either", "away_win_either"):
        side = market.split("_")[0]
        return win(ht_res == side or second == side)
    return None


def ticket_status(leg_results: list[Optional[str]]) -> str:
    """Overall coupon status from its legs ('pending' for a leg not settled yet)."""
    if any(r == "lost" for r in leg_results):
        return "lost"
    if any(r in (None, "pending") for r in leg_results):
        return "pending"
    if all(r == "void" for r in leg_results):
        return "void"
    return "won"


def first_kickoff(ticket: Ticket) -> Optional[datetime]:
    kickoffs = [leg.kickoff for leg in ticket.legs if leg.kickoff is not None]
    return min(kickoffs) if kickoffs else None


# ── Freeze ───────────────────────────────────────────────────────────────────

async def locked_tickets(day: date) -> Optional[dict[str, Ticket]]:
    """
    Coupons of `day` whose first match has started (database clock), by tier.
    None when the ledger is unavailable.
    """
    pool = get_pool()
    if pool is None:
        return None
    try:
        rows = await pool.fetch(
            "SELECT tier, ticket::text AS t FROM ticket_ledger WHERE ticket_date = $1 AND first_kickoff <= now()",
            day,
        )
    except Exception:
        logger.warning("Ticket ledger read failed", exc_info=True)
        return None
    out: dict[str, Ticket] = {}
    for r in rows:
        try:
            out[r["tier"]] = Ticket.model_validate_json(r["t"])
        except ValueError:
            logger.warning("Stored ticket %s/%s does not parse", day, r["tier"])
    return out


async def store_tickets(day: date, tickets: list[Ticket]) -> None:
    """
    Save today's freshly built coupons. A tier already locked (first match
    started) is never overwritten — the WHERE clause runs on the database
    clock, so a stale caller cannot slip a change in. Never raises.
    """
    pool = get_pool()
    if pool is None:
        return
    for ticket in tickets:
        kickoff = first_kickoff(ticket)
        if kickoff is None:
            continue
        try:
            await pool.execute(
                """
                INSERT INTO ticket_ledger (ticket_date, tier, ticket, first_kickoff)
                SELECT $1, $2, $3::jsonb, $4 WHERE $4 > now()
                ON CONFLICT (ticket_date, tier) DO UPDATE
                   SET ticket = EXCLUDED.ticket, first_kickoff = EXCLUDED.first_kickoff, updated_at = now()
                 WHERE ticket_ledger.first_kickoff > now()
                """,
                day, ticket.tier, ticket.model_dump_json(), kickoff,
            )
        except Exception:
            logger.warning("Ticket ledger write failed for %s/%s", day, ticket.tier, exc_info=True)


def order_tickets(tickets: list[Ticket]) -> list[Ticket]:
    rank = {t: i for i, t in enumerate(TIER_ORDER)}
    return sorted(tickets, key=lambda t: rank.get(t.tier, len(rank)))


# ── Grading ──────────────────────────────────────────────────────────────────

async def grade_legs(
    pool, legs: list[tuple[int, Optional[str], Optional[datetime]]], now: datetime,
) -> list[str]:
    """
    Result of each (fixture_id, market_key, kickoff) leg, in order: 'won',
    'lost', 'void' or 'pending', read from the prediction ledger's scores.
    A market that cannot be settled from the score (or has no key) is void; a
    match still unresolved UNRESOLVED_AFTER its kick-off is void too.
    Shared by the day's coupons and the users' own coupons.
    """
    ids = list({fid for fid, _, _ in legs})
    scores = await pool.fetch(
        "SELECT fixture_id, home_goals, away_goals, ht_home_goals, ht_away_goals, graded_at, voided_at "
        "FROM prediction_ledger WHERE fixture_id = ANY($1::bigint[])",
        ids,
    )
    by_id = {s["fixture_id"]: s for s in scores}
    out: list[str] = []
    for fid, market, kickoff in legs:
        s = by_id.get(fid)
        overdue = kickoff is not None and now - kickoff > UNRESOLVED_AFTER
        if s is not None and s["voided_at"] is not None:
            r = "void"
        elif s is not None and s["graded_at"] is not None:
            ht = (s["ht_home_goals"], s["ht_away_goals"]) if s["ht_home_goals"] is not None else None
            r = evaluate_leg(market, (s["home_goals"], s["away_goals"]), ht) if market else None
            r = r if r is not None else "void"  # cannot be settled from the score
        else:
            r = "void" if overdue else "pending"
        out.append(r)
    return out


async def grade_open_tickets(now: Optional[datetime] = None) -> int:
    """Grade pending coupons from the prediction ledger's scores. Returns how many settled."""
    pool = get_pool()
    if pool is None:
        return 0
    now = now or datetime.now(timezone.utc)
    rows = await pool.fetch(
        "SELECT ticket_date, tier, ticket::text AS t FROM ticket_ledger "
        "WHERE status = 'pending' AND first_kickoff <= now() ORDER BY ticket_date LIMIT 200"
    )
    settled = 0
    for row in rows:
        ticket = Ticket.model_validate_json(row["t"])
        graded = await grade_legs(pool, [(leg.fixture_id, leg.market, leg.kickoff) for leg in ticket.legs], now)
        results = {str(leg.fixture_id): r for leg, r in zip(ticket.legs, graded)}
        status = ticket_status(list(results.values()))
        if row["tier"] == "week_ticket":
            # The complete weekend settles only after every leg, including
            # Sunday's matches. A cancelled leg is not a nine-of-nine success.
            values = list(results.values())
            status = ("pending" if "pending" in values else
                      "void" if "void" in values else ticket_status(values))
        await pool.execute(
            """
            UPDATE ticket_ledger
               SET leg_results = $3::jsonb, status = $4::varchar,
                   graded_at = CASE WHEN $4::varchar = 'pending' THEN NULL ELSE now() END, updated_at = now()
             WHERE ticket_date = $1 AND tier = $2 AND status = 'pending'
            """,
            row["ticket_date"], row["tier"], json.dumps(results), status,
        )
        if status != "pending":
            settled += 1
    return settled


async def run_ticket_grading_job() -> None:
    try:
        n = await grade_open_tickets()
        if n:
            logger.info("Settled %d coupon(s)", n)
    except Exception:
        logger.warning("Coupon grading failed", exc_info=True)


# ── Results ──────────────────────────────────────────────────────────────────

async def recent_ticket_results(days: int = 7) -> Optional[list[dict]]:
    """
    The last `days` days' coupons (before today), newest first, with their
    outcome and per-leg results. None when the ledger is unavailable.
    """
    pool = get_pool()
    if pool is None:
        return None
    rows = await pool.fetch(
        """
        SELECT ticket_date, tier, ticket::text AS t, status, leg_results::text AS r
          FROM ticket_ledger
         WHERE ticket_date < (now() AT TIME ZONE 'UTC')::date
           AND ticket_date >= (now() AT TIME ZONE 'UTC')::date - $1::int
           AND tier NOT IN ('weekend', 'week_ticket')
         ORDER BY ticket_date DESC
        """,
        days,
    )
    rank = {t: i for i, t in enumerate(TIER_ORDER)}
    out = []
    for row in sorted(rows, key=lambda r: (r["ticket_date"], -rank.get(r["tier"], 9)), reverse=True):
        ticket = json.loads(row["t"])
        legs = json.loads(row["r"]) if row["r"] else {}
        for leg in ticket.get("legs", []):
            leg["result"] = legs.get(str(leg["fixture_id"]), "pending")
        out.append({"date": row["ticket_date"].isoformat(), "status": row["status"], "ticket": ticket})
    return out



# ── Weekend ticket ─────────────────────────────────────────────────────────

WEEKEND_TIER = "weekend"
WEEKEND_WEEKDAYS = (4, 5, 6)  # Friday, Saturday, Sunday (UTC)


def weekend_dates(today: date) -> list[date]:
    """Friday to Sunday of the current weekend, or of the last one from Monday to Thursday."""
    friday = today - timedelta(days=(today.weekday() - 4) % 7)
    return [friday + timedelta(days=i) for i in range(3)]


def day_status(row_status: Optional[str], day: date, today: date) -> str:
    """won / lost / void / pending for a stored day; upcoming or none without one."""
    if row_status is not None:
        return row_status
    return "upcoming" if day >= today else "none"


def weekend_status(day_statuses: list[str]) -> str:
    """
    lost as soon as one day is lost; won once no day is still open and at least
    one was won; on_track while every settled day is won and some are still to
    play; pending before the first day settles; none when no day had a coupon.
    """
    if "lost" in day_statuses:
        return "lost"
    if all(s == "none" for s in day_statuses):
        return "none"
    won = "won" in day_statuses
    if not any(s in ("pending", "upcoming") for s in day_statuses):
        return "won" if won else "void"
    return "on_track" if won else "pending"


async def weekend_view(today: date) -> Optional[dict]:
    """The weekend's three days with their coupon, results and the overall status."""
    pool = get_pool()
    if pool is None:
        return None
    dates = weekend_dates(today)
    try:
        rows = await pool.fetch(
            "SELECT ticket_date, ticket::text AS t, status, leg_results::text AS r "
            "FROM ticket_ledger WHERE tier = $1 AND ticket_date = ANY($2::date[])",
            WEEKEND_TIER, dates,
        )
    except Exception:
        logger.warning("Weekend ticket read failed", exc_info=True)
        return None
    by_day = {r["ticket_date"]: r for r in rows}
    days = []
    legs_total = legs_won = 0
    combined = 1.0
    for d in dates:
        row = by_day.get(d)
        ticket = json.loads(row["t"]) if row else None
        results = json.loads(row["r"]) if row and row["r"] else {}
        if ticket:
            for leg in ticket.get("legs", []):
                leg["result"] = results.get(str(leg["fixture_id"]), "pending")
                legs_total += 1
                legs_won += leg["result"] == "won"
                combined *= leg.get("probability", 1.0)
        days.append({"date": d.isoformat(), "status": day_status(row["status"] if row else None, d, today),
                     "ticket": ticket})
    return {
        "weekend_start": dates[0].isoformat(),
        "weekend_end": dates[-1].isoformat(),
        "status": weekend_status([x["status"] for x in days]),
        "legs_total": legs_total,
        "legs_won": legs_won,
        "combined_probability": round(combined, 4) if legs_total else None,
        "days": days,
    }
