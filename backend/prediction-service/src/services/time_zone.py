"""
The caller's time zone, so "today" is their today.

The browser sends its IANA zone (e.g. ``America/New_York``) as ``?tz=``.
Match lists and "today's predictions" then cover the caller's local day:
at 21:00 in New York it is still the 19th there, even though it is already
the 20th in UTC. Coupons are the exception: they follow one official day for
everyone (UTC, which is Abidjan time) so the public results stay one record.
"""

from datetime import datetime, timezone
from typing import Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

_UTC_ALIASES = {"UTC", "Etc/UTC", "GMT", "Etc/GMT"}

# The coupons' official day. Abidjan is UTC+0 all year (no daylight saving).
COUPON_TIME_ZONE = "Africa/Abidjan"


def normalize_time_zone(raw: Optional[str]) -> Optional[str]:
    """A valid IANA zone, or None for "none / UTC". Raises ValueError otherwise."""
    if raw is None or raw == "":
        return None
    if len(raw) > 64 or not all(c.isalnum() or c in "_+-/" for c in raw):
        raise ValueError("Invalid time zone")
    try:
        ZoneInfo(raw)
    except (ZoneInfoNotFoundError, ValueError):
        raise ValueError("Invalid time zone")
    return None if raw in _UTC_ALIASES else raw


def local_today(tz: Optional[str], now: Optional[datetime] = None) -> str:
    """Today's date (YYYY-MM-DD) in ``tz`` (UTC when None)."""
    now = now or datetime.now(timezone.utc)
    return now.astimezone(ZoneInfo(tz) if tz else timezone.utc).strftime("%Y-%m-%d")
