"""Pure functions turning API-Football payloads into rows. No I/O, so they are tested on real shapes."""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

FINISHED = ("FT", "AET", "PEN")


def season_for(day: date) -> int:
    """API-Football names a season by its starting year; the European season starts in August."""
    return day.year if day.month >= 7 else day.year - 1


def _num(value: Any) -> float | None:
    """'69%' -> 69.0, '0.33' -> 0.33, None -> None."""
    if value is None:
        return None
    try:
        return float(str(value).strip().rstrip("%"))
    except ValueError:
        return None


def _int(value: Any) -> int | None:
    n = _num(value)
    return None if n is None else int(n)


def parse_fixture(item: dict) -> dict:
    fixture, league, teams = item["fixture"], item["league"], item["teams"]
    goals, score = item.get("goals") or {}, item.get("score") or {}
    half = score.get("halftime") or {}
    return {
        "fixture_id": fixture["id"],
        "league_id": league["id"],
        "season": league["season"],
        "round": league.get("round"),
        "kickoff": datetime.fromisoformat(fixture["date"]),
        "status": fixture["status"]["short"],
        "home_team_id": teams["home"]["id"],
        "away_team_id": teams["away"]["id"],
        "home_name": teams["home"]["name"],
        "away_name": teams["away"]["name"],
        "home_goals": goals.get("home"),
        "away_goals": goals.get("away"),
        "ht_home_goals": half.get("home"),
        "ht_away_goals": half.get("away"),
        "raw": item,
    }


def parse_stats(fixture_id: int, item: dict) -> dict:
    """One team's statistics for one match. `xg` is the provider's expected_goals, None when absent."""
    stats = {s["type"]: s["value"] for s in item.get("statistics", [])}
    return {
        "fixture_id": fixture_id,
        "team_id": item["team"]["id"],
        "xg": _num(stats.get("expected_goals")),
        "shots": _int(stats.get("Total Shots")),
        "shots_on_target": _int(stats.get("Shots on Goal")),
        "stats": stats,
    }


def parse_lineup(fixture_id: int, item: dict) -> dict:
    return {
        "fixture_id": fixture_id,
        "team_id": item["team"]["id"],
        "formation": item.get("formation"),
        "raw": item,
    }


def parse_injury(item: dict) -> dict | None:
    fixture = item.get("fixture") or {}
    if not fixture.get("id") or not item.get("player", {}).get("id") or not item.get("team", {}).get("id"):
        return None
    return {
        "fixture_id": fixture["id"],
        "team_id": item["team"]["id"],
        "player_id": item["player"]["id"],
        "league_id": item["league"]["id"],
        "season": item["league"]["season"],
        "kind": item["player"].get("type"),
        "reason": item["player"].get("reason"),
        "raw": item,
    }


def _price(value: Any) -> Decimal | None:
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


def parse_odds(item: dict, captured_at: datetime) -> list[dict]:
    """One row per bookmaker. Nothing is returned for a match that has already kicked off at capture time:
    a price taken then could carry the match itself (this is the leakage rule, also enforced by a CHECK)."""
    kickoff = datetime.fromtimestamp(item["fixture"]["timestamp"], tz=timezone.utc)
    if captured_at >= kickoff:
        return []
    update = item.get("update")
    rows = []
    for book in item.get("bookmakers", []):
        bets = {bet["name"]: {v["value"]: _price(v["odd"]) for v in bet["values"]} for bet in book.get("bets", [])}
        winner = bets.get("Match Winner", {})
        if not winner:
            continue
        totals = bets.get("Goals Over/Under", {})
        btts = bets.get("Both Teams Score", {})
        rows.append({
            "fixture_id": item["fixture"]["id"],
            "bookmaker_id": book["id"],
            "captured_at": captured_at,
            "league_id": item["league"]["id"],
            "kickoff": kickoff,
            "bookmaker": book["name"],
            "home_odd": winner.get("Home"),
            "draw_odd": winner.get("Draw"),
            "away_odd": winner.get("Away"),
            "over25_odd": totals.get("Over 2.5"),
            "under25_odd": totals.get("Under 2.5"),
            "btts_yes_odd": btts.get("Yes"),
            "btts_no_odd": btts.get("No"),
            "provider_update": datetime.fromisoformat(update) if update else None,
        })
    return rows
