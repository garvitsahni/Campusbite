"""Skip and pause rules — ARCHITECTURE 5.1. Pure logic: no DB, no network, no FastAPI."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from app.config import Settings, get_settings
from app.engines.pricing import per_meal_paid

SKIP_PAST_MEAL = "SKIP_PAST_MEAL"
PAUSE_LIMIT_EXCEEDED = "PAUSE_LIMIT_EXCEEDED"


@dataclass(frozen=True)
class SkipRequest:
    status: str
    meal_datetime: datetime
    skipped_at: datetime
    price_paise: int
    discount_bps: int
    now: datetime


@dataclass(frozen=True)
class SkipDecision:
    allowed: bool
    credit_paise: int
    reason: str


def decide_skip(req: SkipRequest, settings: Settings | None = None) -> SkipDecision:
    s = settings or get_settings()
    if req.status != "scheduled" or req.meal_datetime <= req.now:
        return SkipDecision(allowed=False, credit_paise=0, reason=SKIP_PAST_MEAL)
    cutoff = req.meal_datetime - timedelta(hours=s.skip_cutoff_hours)
    if req.skipped_at <= cutoff:
        credit = per_meal_paid(req.price_paise, req.discount_bps)
    else:
        credit = 0
    return SkipDecision(allowed=True, credit_paise=credit, reason="ok")


@dataclass(frozen=True)
class PauseRequest:
    days_requested: int
    paused_days_used_this_month: int


@dataclass(frozen=True)
class PauseDecision:
    allowed: bool
    new_days_used: int
    reason: str


def decide_pause(req: PauseRequest, settings: Settings | None = None) -> PauseDecision:
    s = settings or get_settings()
    if req.days_requested <= 0:
        raise ValueError("days_requested must be positive")
    total = req.paused_days_used_this_month + req.days_requested
    if total > s.max_pause_days_per_month:
        return PauseDecision(
            allowed=False,
            new_days_used=req.paused_days_used_this_month,
            reason=PAUSE_LIMIT_EXCEEDED,
        )
    return PauseDecision(allowed=True, new_days_used=total, reason="ok")


def pause_meal_credit(price_paise: int, discount_bps: int) -> int:
    """Paused days' meals are credited the same as an on-time skip."""
    return per_meal_paid(price_paise, discount_bps)
