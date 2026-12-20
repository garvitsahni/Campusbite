"""Ops dashboard metrics and moderation queue — Phase 7.

Every number is derived from database rows. The deterministic reviews engine
(through `services.catalog.provider_rating_for`) owns the Bayesian ratings;
this module only aggregates.
"""

from __future__ import annotations

from datetime import datetime, time, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    DropParticipant,
    GroupDrop,
    Meal,
    MealInstance,
    Order,
    Provider,
    Review,
    ReviewReport,
    Student,
    Subscription,
)
from app.schemas.ops import (
    OpsHeldReviewOut,
    OpsMetrics,
    OpsOrdersPoint,
    OpsProviderRating,
    OpsTotals,
)
from app.services.catalog import provider_rating_for

# Meal instances that represent a finished subscription slot (delivered or not).
COMPLETED_INSTANCE_STATUSES = ("delivered", "skipped", "missed", "paused")


def _pct(numerator: int, denominator: int) -> float:
    if denominator <= 0:
        return 0.0
    return round(100.0 * numerator / denominator, 1)


def _orders_per_day(db: Session, now: datetime) -> list[OpsOrdersPoint]:
    window_days = get_settings().ops_window_days
    today = now.date()
    start = today - timedelta(days=window_days - 1)
    buckets: dict = {
        start + timedelta(days=offset): {
            "orders": 0,
            "delivered": 0,
            "skipped": 0,
            "missed": 0,
        }
        for offset in range(window_days)
    }

    order_rows = db.execute(
        select(Order.placed_at, Order.status).where(
            Order.placed_at >= datetime.combine(start, time.min),
            Order.placed_at < datetime.combine(today + timedelta(days=1), time.min),
        )
    ).all()
    for placed_at, status in order_rows:
        bucket = buckets.get(placed_at.date())
        if bucket is None:
            continue
        bucket["orders"] += 1
        if status == "delivered":
            bucket["delivered"] += 1

    instance_rows = db.execute(
        select(MealInstance.date, MealInstance.status).where(
            MealInstance.date >= start,
            MealInstance.date <= today,
            MealInstance.status.in_(("skipped", "missed")),
        )
    ).all()
    for meal_date, status in instance_rows:
        bucket = buckets.get(meal_date)
        if bucket is not None:
            bucket[status] += 1

    return [
        OpsOrdersPoint(date=day, **counts) for day, counts in sorted(buckets.items())
    ]


def _subscription_rates(db: Session) -> tuple[float, float]:
    rows = db.execute(
        select(MealInstance.status, func.count(MealInstance.id))
        .where(MealInstance.status.in_(COMPLETED_INSTANCE_STATUSES))
        .group_by(MealInstance.status)
    ).all()
    counts = {status: count for status, count in rows}
    completed = sum(counts.values())
    return (
        _pct(counts.get("delivered", 0), completed),
        _pct(counts.get("skipped", 0), completed),
    )


def _drop_fill_rate(db: Session) -> float:
    settings = get_settings()
    first_tier = min(threshold for threshold, _discount in settings.drop_tiers)
    rows = db.execute(
        select(GroupDrop.id, func.count(DropParticipant.id))
        .outerjoin(DropParticipant, DropParticipant.drop_id == GroupDrop.id)
        .group_by(GroupDrop.id)
    ).all()
    total_drops = len(rows)
    filled = sum(1 for _drop_id, participants in rows if participants >= first_tier)
    return _pct(filled, total_drops)


def _ratings_by_provider(db: Session) -> list[OpsProviderRating]:
    providers = db.scalars(select(Provider).order_by(Provider.id)).all()
    out: list[OpsProviderRating] = []
    for provider in providers:
        rating = provider_rating_for(db, provider.id)
        out.append(
            OpsProviderRating(
                provider_id=provider.id,
                provider_name=provider.name,
                rating=rating.score,
                review_count=rating.review_count,
            )
        )
    return out


def _count(db: Session, model) -> int:
    return db.scalar(select(func.count()).select_from(model)) or 0


def metrics(db: Session, now: datetime) -> OpsMetrics:
    utilization_pct, skip_rate_pct = _subscription_rates(db)
    held_reviews_count = (
        db.scalar(
            select(func.count(Review.id)).where(Review.status == "held_for_safety")
        )
        or 0
    )
    totals = OpsTotals(
        students=_count(db, Student),
        providers=_count(db, Provider),
        subscriptions=_count(db, Subscription),
        orders=_count(db, Order),
        meal_instances=_count(db, MealInstance),
    )
    return OpsMetrics(
        orders_per_day=_orders_per_day(db, now),
        subscription_utilization_pct=utilization_pct,
        skip_rate_pct=skip_rate_pct,
        average_rating_by_provider=_ratings_by_provider(db),
        drop_fill_rate_pct=_drop_fill_rate(db),
        held_reviews_count=held_reviews_count,
        totals=totals,
    )


def list_held_reviews(db: Session) -> list[OpsHeldReviewOut]:
    rows = db.execute(
        select(Review, Meal, Provider, Student, ReviewReport)
        .join(Meal, Review.meal_id == Meal.id)
        .join(Provider, Meal.provider_id == Provider.id)
        .join(Student, Review.student_id == Student.id)
        .outerjoin(ReviewReport, ReviewReport.review_id == Review.id)
        .where(Review.status == "held_for_safety")
        .order_by(Review.created_at.desc(), Review.id.desc(), ReviewReport.id.asc())
    ).all()

    out: list[OpsHeldReviewOut] = []
    seen: set[int] = set()
    for review, meal, provider, student, report in rows:
        if review.id in seen:
            continue
        seen.add(review.id)
        out.append(
            OpsHeldReviewOut(
                review_id=review.id,
                meal_id=meal.id,
                meal_name=meal.name,
                provider_id=provider.id,
                provider_name=provider.name,
                student_name=student.name,
                taste=review.taste,
                portion=review.portion,
                value=review.value,
                text=review.text,
                created_at=review.created_at,
                report_reason=report.reason if report is not None else None,
                reported_at=report.created_at if report is not None else None,
            )
        )
    return out
