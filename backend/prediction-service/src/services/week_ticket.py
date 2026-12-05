"""One immutable nine-leg UTC weekend, stored in the existing ticket ledger."""
import json
import logging
from datetime import date, datetime, timedelta, timezone
from itertools import product, zip_longest

from src.config.database import get_pool
from src.models.prediction import Ticket
from src.services import ticket_record
from src.services.ticket_generator import _flatten, _confidence_label

logger = logging.getLogger(__name__)
TIER = "week_ticket"
MARKETS = ({"home_win", "away_win"}, {"btts_yes"}, {"over_2_5"})


def interleave_slates(slates):
    """Share a bounded prediction budget across all three days, not Friday first."""
    return [fixture for batch in zip_longest(*slates) for fixture in batch if fixture is not None]


def dates_for(today: date) -> list[date]:
    # Show the coming weekend Monday–Thursday, the current one Friday–Sunday.
    friday = today + timedelta(days=4 - today.weekday())
    return [friday + timedelta(days=i) for i in range(3)]


def select_day(predictions, now: datetime):
    options = [o for o in _flatten(predictions) if 0 < o.probability < 1 and o.kickoff
               and o.kickoff.replace(tzinfo=o.kickoff.tzinfo or timezone.utc) > now + timedelta(minutes=15)]
    # Only the top three distinct fixtures per category are needed: at most two
    # can conflict with the other categories. Maximise joint probability instead
    # of a greedy choice which can needlessly sacrifice the best BTTS/goal pick.
    groups = []
    for markets in MARKETS:
        unique = {}
        for o in sorted(options, key=lambda x: (-x.probability, x.fixture_id, x.market)):
            if o.market in markets:
                unique.setdefault(o.fixture_id, o)
        groups.append(list(unique.values())[:3])
    choices = [c for c in product(*groups) if len({o.fixture_id for o in c}) == 3]
    if not choices:
        return None
    return max(choices, key=lambda c: c[0].probability * c[1].probability * c[2].probability)


async def publish(now: datetime | None = None):
    from src.services.prediction_service import (
        _extract_date_fixtures, _gather_predictions, _upcoming, predict_fixture_with_markets,
    )
    from src.services.match_data_service import match_data_service
    pool = get_pool()
    now = now or datetime.now(timezone.utc)
    if pool is None or now.weekday() not in (3, 4):
        return
    dates = dates_for(now.date())
    if await pool.fetchval("SELECT 1 FROM ticket_ledger WHERE ticket_date=$1 AND tier=$2", dates[0], TIER):
        return
    # A database advisory lock prevents concurrent replicas from spending quota.
    async with pool.acquire() as conn:
        if not await conn.fetchval("SELECT pg_try_advisory_lock(71422019)"):
            return
        try:
            if await conn.fetchval("SELECT 1 FROM ticket_ledger WHERE ticket_date=$1 AND tier=$2", dates[0], TIER):
                return
            slates = []
            fixture_days = {}
            for day in dates:
                envelope = await match_data_service.get_fixtures_by_date(day.isoformat(), "UTC")
                fixtures = _upcoming(_extract_date_fixtures(envelope), now)
                slates.append(fixtures)
                fixture_days.update({fixture["fixture"]["id"]: day for fixture in fixtures})
            predictions = await _gather_predictions(interleave_slates(slates), predict_fixture_with_markets)
            legs = []
            for day in dates:
                selected = select_day([prediction for prediction in predictions
                                       if fixture_days.get(prediction.fixture_id) == day], now)
                if not selected:
                    return  # Never publish a partial or fabricated nine-leg ticket.
                if any(o.kickoff.replace(tzinfo=o.kickoff.tzinfo or timezone.utc).astimezone(timezone.utc).date() != day for o in selected):
                    return
                legs.extend(o.to_leg() for o in selected)
            if len({leg.fixture_id for leg in legs}) != 9:
                return
            probability = odds = 1.0
            for leg in legs:
                probability *= leg.probability
                odds *= leg.odds
            ticket = Ticket(id=f"week-ticket-{dates[0]}", tier=TIER, name="Week Ticket", emoji="",
                            description="Nine selections, Friday to Sunday (UTC).", legs=legs,
                            combined_odds=round(odds, 2), combined_probability=probability,
                            potential_return_per_unit=round(odds, 2), confidence=_confidence_label(probability))
            # Immutable from publication, with a database-clock pre-kickoff gate.
            await conn.execute("INSERT INTO ticket_ledger(ticket_date,tier,ticket,first_kickoff) "
                               "SELECT $1,$2,$3::jsonb,$4 WHERE $4 > now() "
                               "ON CONFLICT(ticket_date,tier) DO NOTHING",
                               dates[0], TIER, ticket.model_dump_json(), min(leg.kickoff for leg in legs))
        finally:
            await conn.execute("SELECT pg_advisory_unlock(71422019)")


async def run_publish_job():
    from src.services.prediction_service import generate_today_tickets
    # An unavailable daily slate must not prevent the weekend publication,
    # and an unavailable weekend must not prevent the ordinary daily coupons.
    for job in (publish, generate_today_tickets):
        try:
            await job()
        except Exception:
            logger.warning("Coupon publication unavailable: %s", job.__name__, exc_info=True)


async def view(today: date):
    pool = get_pool()
    if pool is None:
        return None
    dates = dates_for(today)
    row = await pool.fetchrow("SELECT ticket::text AS t,leg_results::text AS r,status "
                              "FROM ticket_ledger WHERE ticket_date=$1 AND tier=$2", dates[0], TIER)
    ticket = json.loads(row["t"]) if row else None
    results = json.loads(row["r"]) if row and row["r"] else {}
    days, won = [], 0
    for day in dates:
        legs = [dict(leg, result=results.get(str(leg["fixture_id"]), "pending"))
                for leg in ticket["legs"] if datetime.fromisoformat(leg["kickoff"].replace("Z", "+00:00")).date() == day] if ticket else []
        won += sum(leg["result"] == "won" for leg in legs)
        status = ticket_record.ticket_status([leg["result"] for leg in legs]) if legs else "upcoming"
        days.append({"date": day.isoformat(), "status": status,
                     "ticket": {**ticket, "legs": legs} if ticket else None})
    return {"weekend_start": dates[0].isoformat(), "weekend_end": dates[-1].isoformat(),
            "status": row["status"] if row else "none", "legs_total": len(ticket["legs"]) if ticket else 0,
            "legs_won": won, "combined_probability": ticket["combined_probability"] if ticket else None, "days": days}


async def history():
    pool = get_pool()
    if pool is None:
        return None
    rows = await pool.fetch("SELECT ticket_date FROM ticket_ledger WHERE tier=$1 "
                            "AND status <> 'pending' ORDER BY ticket_date DESC LIMIT 8", TIER)
    return [await view(row["ticket_date"]) for row in rows]


async def announcements():
    """Public, completed result summaries; never disclose unsettled VIP picks."""
    pool = get_pool()
    if pool is None:
        return None
    rows = await pool.fetch("SELECT ticket_date,tier,status,graded_at FROM ticket_ledger "
                            "WHERE ticket_date >= (now() AT TIME ZONE 'UTC')::date - 7 "
                            "ORDER BY ticket_date DESC,tier")
    groups = {}
    events = []
    for row in rows:
        if row["tier"] == TIER:
            if row["status"] == "won" and row["graded_at"]:
                events.append({"id": f"week-ticket-{row['ticket_date']}", "kind": "week_ticket",
                               "date": row["ticket_date"].isoformat(), "won": 1, "total": 1, "tiers": [],
                               "settled_at": row["graded_at"].isoformat()})
        elif row["tier"] in ticket_record.TIER_ORDER:
            groups.setdefault(row["ticket_date"], []).append(row)
    for day, group in groups.items():
        wins = [r["tier"] for r in group if r["status"] == "won"]
        wins.sort(key=ticket_record.TIER_ORDER.index)
        if wins and all(r["graded_at"] for r in group if r["status"] == "won"):
            events.append({"id": f"daily-{day}-{'-'.join(wins)}", "kind": "daily", "date": day.isoformat(),
                           "won": len(wins), "total": len(group), "tiers": wins,
                           "pending": sum(r["status"] == "pending" for r in group),
                           "settled_at": max(r["graded_at"] for r in group if r["status"] == "won").isoformat()})
    return sorted(events, key=lambda e: e["settled_at"], reverse=True)
