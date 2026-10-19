"""
Pydantic response models for the deep-analysis / smart-picks endpoints.

VIP analyzer outputs are dynamic and retain additional fields. Public previews
use separate allowlisted models; they never inherit the permissive VIP schema.
"""

from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field

from src.models.prediction import EntitlementMixin


class _Loose(BaseModel):
    """Base that keeps any additional analyzer keys instead of dropping them."""

    model_config = ConfigDict(extra="allow")


class _Preview(BaseModel):
    """Public allowlist: additional analyzer fields never become preview data."""

    model_config = ConfigDict(extra="ignore")


class OddsAnomalyPreview(_Preview):
    anomaly_detected: bool
    insufficient_data: bool


class TopVsBottomPreview(_Preview):
    is_top_vs_bottom: bool


class SmartAnalysisPreview(_Preview):
    is_interesting: bool


class SmartPickPreview(_Preview):
    fixture_id: Optional[int] = None
    home_team: Optional[str] = None
    away_team: Optional[str] = None
    league: Optional[str] = None
    smart_analysis: SmartAnalysisPreview


# ── Odds anomaly ────────────────────────────────────────────────────────────

class OddsAnomalyPayload(_Loose):
    favorite: Optional[str] = None
    favorite_odds: float = 0
    favorite_implied_probability: float = 0.0
    home_implied_probability: float = 0.0
    draw_implied_probability: float = 0.0
    away_implied_probability: float = 0.0
    bookmaker_margin: float = 0.0
    anomaly_detected: bool = False
    anomaly_reasons: list[str] = Field(default_factory=list)
    is_high_value_match: bool = False
    insufficient_data: bool = False


class OddsAnomalyResponse(EntitlementMixin):
    success: bool = True
    fixture_id: int
    data: OddsAnomalyPreview | OddsAnomalyPayload
    disclaimer: str


# ── Top vs bottom ───────────────────────────────────────────────────────────

class TopVsBottomPayload(_Loose):
    is_top_vs_bottom: bool
    top_team: Optional[str] = None
    bottom_team: Optional[str] = None
    top_position: Optional[int] = None
    bottom_position: Optional[int] = None
    position_gap: Optional[int] = None
    has_odds_anomaly: Optional[bool] = None
    alert_message: Optional[str] = None
    is_bottom_low_scoring: Optional[bool] = None
    is_bottom_weak_defense: Optional[bool] = None
    recommended_markets: list[dict[str, Any]] = Field(default_factory=list)


class TopVsBottomResponse(EntitlementMixin):
    success: bool = True
    fixture_id: int
    data: TopVsBottomPreview | TopVsBottomPayload
    disclaimer: str


# ── Deep analysis ───────────────────────────────────────────────────────────

class DeepAnalysisPayload(_Loose):
    odds_analysis: dict[str, Any]
    # home_form/away_form/h2h/standings/top_vs_bottom/smart_filter are withheld
    # (emptied to {}) for free callers — see services/entitlements.py.
    # limit_deep_analysis. "How We Got Here" (the 5-factor breakdown) is a VIP
    # row on the pricing page; the same rule applies to this equivalent
    # decision-tree detail.
    home_form: dict[str, Any]
    away_form: dict[str, Any]
    h2h: dict[str, Any]
    standings: dict[str, Any]
    top_vs_bottom: dict[str, Any]
    smart_filter: dict[str, Any]
    final_recommendation: dict[str, Any]


class DeepAnalysisResponse(EntitlementMixin):
    success: bool = True
    fixture_id: int
    data: DeepAnalysisPayload
    disclaimer: str


# ── Smart picks ─────────────────────────────────────────────────────────────

class SmartAnalysisPayload(_Loose):
    is_interesting: bool
    favorite: Optional[str] = None
    favorite_position: Optional[int] = None
    opponent_position: Optional[int] = None
    position_gap: Optional[int] = None
    consecutive_wins: Optional[int] = None
    recommended_market: Optional[str] = None
    recommended_market_odds: float = 0
    reasoning: Optional[str] = None
    confidence_score: int = 0
    all_markets: list[dict[str, Any]] = Field(default_factory=list)
    target_odds_range: Optional[str] = None


class SmartPickResponse(_Loose):
    """One ranked match. Carries the original match fields plus smart_analysis."""

    fixture_id: Optional[int] = None
    home_team: Optional[str] = None
    away_team: Optional[str] = None
    league: Optional[str] = None
    smart_analysis: SmartAnalysisPayload


class SmartPicksListResponse(EntitlementMixin):
    success: bool = True
    count: int
    date: str
    filters: dict[str, Any]
    data: list[SmartPickPreview | SmartPickResponse]
    disclaimer: str
