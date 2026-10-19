"""
Response models for GET /predictions/track-record.

Every number here is computed from the prediction ledger — predictions written
before kick-off and graded against the final score. Nothing is estimated.
"""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict

Outcome = Literal["HOME_WIN", "DRAW", "AWAY_WIN"]


class RecordSummary(BaseModel):
    graded: int
    correct: int
    # None until at least one prediction is graded: 0 graded is "no data", not 0%.
    accuracy: Optional[float] = None
    # Mean three-outcome Brier score (0 = perfect, 2 = worst; always guessing
    # 1/3 each scores 0.667). Lower is better.
    brier: Optional[float] = None


class OverallRecord(RecordSummary):
    pending: int
    voided: int
    # Share of graded matches won by the home side: the hit rate of the naive
    # "always pick home" strategy, shown so the accuracy has a yardstick.
    home_baseline: Optional[float] = None
    since: Optional[datetime] = None


class ConfidenceRecord(RecordSummary):
    confidence: Literal["high", "medium", "low"]
    # Mean probability the model gave its own pick. Compare with accuracy:
    # a well-calibrated model hits about as often as it says it will.
    avg_predicted_prob: Optional[float] = None


class CalibrationBucket(BaseModel):
    """
    "When we say 60-70%, how often does it happen?" — predictions grouped by
    the probability the model gave its own pick, with the real hit rate.
    """
    low: float
    high: float
    graded: int
    correct: int
    hit_rate: Optional[float] = None
    avg_predicted_prob: Optional[float] = None


class LeagueRecord(RecordSummary):
    league_id: int
    league_name: str


class SettledPrediction(BaseModel):
    fixture_id: int
    league_name: str
    home_team: str
    away_team: str
    kickoff: datetime
    predicted: Outcome
    confidence: Literal["high", "medium", "low"]
    predicted_prob: float
    actual: Optional[Outcome] = None
    home_goals: Optional[int] = None
    away_goals: Optional[int] = None
    is_correct: Optional[bool] = None
    void_reason: Optional[str] = None


class TrackRecordResponse(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_version: str
    generated_at: datetime
    # Below this many graded predictions the frontend shows the numbers as
    # "too early to judge" rather than as a headline accuracy.
    min_sample: int
    overall: OverallRecord
    last_30_days: RecordSummary
    by_confidence: list[ConfidenceRecord]
    calibration: list[CalibrationBucket] = []
    by_league: list[LeagueRecord]
    recent: list[SettledPrediction]
    methodology: str
