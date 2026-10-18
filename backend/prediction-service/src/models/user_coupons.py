"""Models for /predictions/my-coupons ("Mes coupons")."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

LegResult = Literal["pending", "won", "lost", "void"]


class CouponLegIn(BaseModel):
    fixture_id: int = Field(gt=0)
    # Display labels, as the user saw them.
    match: str = Field(min_length=1, max_length=120)
    market: str = Field(min_length=1, max_length=120)
    selection: str = Field(min_length=1, max_length=120)
    # Grading key understood by ticket_record.evaluate_leg ("home_win",
    # "over_2_5", ...). Missing for markets that cannot be checked from the
    # score (corners, comebacks): that leg is then counted as void.
    market_key: Optional[str] = Field(default=None, max_length=40, pattern=r"^[a-z0-9_]+$")
    odds: float = Field(gt=1.0, le=99.0)


class CouponCreate(BaseModel):
    legs: list[CouponLegIn] = Field(min_length=1, max_length=15)

    @field_validator("legs")
    @classmethod
    def _no_duplicates(cls, legs: list[CouponLegIn]) -> list[CouponLegIn]:
        seen = set()
        for leg in legs:
            key = (leg.fixture_id, leg.market)
            if key in seen:
                raise ValueError("The same market appears twice for one match.")
            seen.add(key)
        return legs


class CouponLeg(BaseModel):
    fixture_id: int
    match: str
    market: str
    selection: str
    market_key: Optional[str] = None
    odds: float
    kickoff: datetime
    result: LegResult = "pending"


class UserCoupon(BaseModel):
    id: int
    created_at: datetime
    first_kickoff: datetime
    locked: bool
    combined_odds: float
    combined_probability: float
    status: LegResult
    legs: list[CouponLeg]
    points: int = 0


class UserCouponsSummary(BaseModel):
    total: int
    won: int
    lost: int
    pending: int
    # Share of settled (won + lost) coupons that won; None before the first.
    win_rate: Optional[float] = None
    # Training mode: points, never money. 10 per counted leg of a won coupon.
    points: int = 0


class UserCouponsResponse(BaseModel):
    summary: UserCouponsSummary
    coupons: list[UserCoupon]
