"""Models for /predictions/my-picks."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel

Outcome = Literal["HOME_WIN", "DRAW", "AWAY_WIN"]


class MyPickRequest(BaseModel):
    pick: Outcome


class MyPick(BaseModel):
    fixture_id: int
    pick: Outcome
    home_team: str
    away_team: str
    league_name: str
    kickoff: datetime
    # The model's own call on the same match, so the user can compare.
    model_pick: Outcome
    locked: bool
    # "pending" until the ledger grades the match, then "correct" / "missed",
    # or "void" when the match was cancelled or abandoned.
    status: Literal["pending", "correct", "missed", "void"]
    actual: Optional[Outcome] = None
    home_goals: Optional[int] = None
    away_goals: Optional[int] = None


class MyPicksSummary(BaseModel):
    graded: int
    correct: int
    accuracy: Optional[float] = None
    pending: int
    # Same matches, the model's calls: graded / correct over the user's picks.
    model_correct: int
    model_accuracy: Optional[float] = None
    # Training mode: points, no money. 10 per correct pick, +5 when the user
    # was right and the model was wrong. Same numbers over the last 14 days.
    points: int = 0
    beat_model: int = 0
    last_14_days: Optional["MyPicksWindow"] = None


class MyPicksWindow(BaseModel):
    graded: int
    correct: int
    model_correct: int
    points: int


class MyPicksResponse(BaseModel):
    summary: MyPicksSummary
    picks: list[MyPick]


MyPicksSummary.model_rebuild()
