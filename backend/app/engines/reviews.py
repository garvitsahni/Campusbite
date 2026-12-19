"""Review eligibility, safety routing and ratings — ARCHITECTURE 5.2.

Pure logic: no DB, no network, no FastAPI.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from app.config import Settings, get_settings

REVIEW_NOT_ELIGIBLE = "REVIEW_NOT_ELIGIBLE"


@dataclass(frozen=True)
class EligibilityCheck:
    order_item_id: int | None
    delivered_at: datetime | None
    already_reviewed: bool
    now: datetime


@dataclass(frozen=True)
class EligibilityDecision:
    eligible: bool
    reason: str


def decide_eligibility(
    check: EligibilityCheck, settings: Settings | None = None
) -> EligibilityDecision:
    s = settings or get_settings()
    if check.order_item_id is None or check.delivered_at is None:
        return EligibilityDecision(False, REVIEW_NOT_ELIGIBLE)
    if check.already_reviewed:
        return EligibilityDecision(False, REVIEW_NOT_ELIGIBLE)
    age = check.now - check.delivered_at
    if age < timedelta(0) or age > timedelta(hours=s.review_window_hours):
        return EligibilityDecision(False, REVIEW_NOT_ELIGIBLE)
    return EligibilityDecision(True, "ok")


def safety_flagged(text: str | None, settings: Settings | None = None) -> bool:
    s = settings or get_settings()
    if not text:
        return False
    lowered = text.casefold()
    return any(keyword.casefold() in lowered for keyword in s.safety_keywords)


@dataclass(frozen=True)
class ReviewVerdict:
    status: str  # published | held_for_safety | rejected
    needs_report: bool
    reason: str


def classify_review(
    check: EligibilityCheck, text: str | None, settings: Settings | None = None
) -> ReviewVerdict:
    """Eligibility is decided first; only an eligible review can be held for safety."""
    s = settings or get_settings()
    if not decide_eligibility(check, s).eligible:
        return ReviewVerdict(
            status="rejected", needs_report=False, reason=REVIEW_NOT_ELIGIBLE
        )
    if safety_flagged(text, s):
        return ReviewVerdict(
            status="held_for_safety", needs_report=True, reason="safety_keyword"
        )
    return ReviewVerdict(status="published", needs_report=False, reason="ok")


def overall_rating(taste: int, portion: int, value: int) -> float:
    return (taste + portion + value) / 3


def bayesian_average(
    ratings: Sequence[float], campus_mean: float, settings: Settings | None = None
) -> float:
    """(C * m + sum(ratings)) / (C + n)."""
    s = settings or get_settings()
    c = s.bayes_prior_count
    n = len(ratings)
    return (c * campus_mean + sum(ratings)) / (c + n)


@dataclass(frozen=True)
class ReviewScore:
    status: str
    taste: int
    portion: int
    value: int


@dataclass(frozen=True)
class RatingSummary:
    is_new: bool
    score: float | None
    review_count: int


def published_overall_ratings(reviews: Sequence[ReviewScore]) -> list[float]:
    return [
        overall_rating(r.taste, r.portion, r.value)
        for r in reviews
        if r.status == "published"
    ]


def mean_rating(ratings: Sequence[float]) -> float:
    return sum(ratings) / len(ratings) if ratings else 0.0


def provider_rating(
    reviews: Sequence[ReviewScore],
    campus_mean: float,
    settings: Settings | None = None,
) -> RatingSummary:
    """Published reviews only; fewer than MIN_REVIEWS_FOR_SCORE -> "New"."""
    s = settings or get_settings()
    ratings = published_overall_ratings(reviews)
    n = len(ratings)
    if n < s.min_reviews_for_score:
        return RatingSummary(is_new=True, score=None, review_count=n)
    return RatingSummary(
        is_new=False,
        score=bayesian_average(ratings, campus_mean, s),
        review_count=n,
    )
