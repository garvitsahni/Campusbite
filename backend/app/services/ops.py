"""Ops dashboard metrics and moderation queue — Phase 7.

Every number is derived from database rows. The deterministic reviews engine
(through `services.catalog.provider_rating_for`) owns the Bayesian ratings;
this module only aggregates.
"""

from __future__ import annotations

from datetime import datetime, time, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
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
    OpsPilotMetricOut,
    OpsPilotOut,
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


def _drop_fill_counts(
    db: Session, settings: Settings
) -> tuple[int, int, int]:
    first_tier = min(threshold for threshold, _discount in settings.drop_tiers)
    rows = db.execute(
        select(GroupDrop.id, func.count(DropParticipant.id))
        .outerjoin(DropParticipant, DropParticipant.drop_id == GroupDrop.id)
        .group_by(GroupDrop.id)
    ).all()
    filled = sum(1 for _drop_id, participants in rows if participants >= first_tier)
    return filled, len(rows), first_tier


def _pilot_metrics(db: Session, settings: Settings) -> OpsPilotOut:
    filled_drops, drops_count, first_tier = _drop_fill_counts(db, settings)
    drop_fill_rate = _pct(filled_drops, drops_count)

    drop_orders = (
        db.scalar(
            select(func.count(Order.id)).where(Order.group_drop_id.is_not(None))
        )
        or 0
    )
    orders_per_drop = (
        round(drop_orders / drops_count, 2) if drops_count > 0 else 0.0
    )

    drop_participants = (
        db.scalar(select(func.count(DropParticipant.id))) or 0
    )
    drops_with_participants = (
        db.scalar(select(func.count(func.distinct(DropParticipant.drop_id)))) or 0
    )
    distinct_students = (
        db.scalar(select(func.count(func.distinct(DropParticipant.student_id)))) or 0
    )
    repeat_students = (
        db.scalar(
            select(func.count()).select_from(
                select(DropParticipant.student_id)
                .group_by(DropParticipant.student_id)
                .having(func.count(DropParticipant.id) >= 2)
                .subquery()
            )
        )
        or 0
    )

    single_fee = settings.single_delivery_fee_paise
    drop_fee = settings.drop_delivery_fee_paise
    total_saved_paise = (
        drop_participants * single_fee - drops_with_participants * drop_fee
    )
    saved_per_student_paise = (
        total_saved_paise // distinct_students if distinct_students > 0 else 0
    )
    repeat_participation_pct = _pct(repeat_students, distinct_students)

    return OpsPilotOut(
        simulated=True,
        metrics=[
            OpsPilotMetricOut(
                key="orders_per_drop",
                label="Orders per drop",
                value=orders_per_drop,
                unit="orders / drop",
                format="decimal",
                counts={"drop_orders": drop_orders, "drops": drops_count},
                formula=(
                    "drop-linked orders (orders.group_drop_id set) / all group "
                    "drops, rounded to 2 decimals"
                ),
            ),
            OpsPilotMetricOut(
                key="drop_fill_rate_pct",
                label="Drop fill rate",
                value=drop_fill_rate,
                unit="%",
                format="percent",
                counts={
                    "filled_drops": filled_drops,
                    "drops": drops_count,
                    "first_tier_participants": first_tier,
                },
                formula=(
                    f"drops with >= {first_tier} participants / all group drops "
                    "* 100, rounded to 1 decimal"
                ),
            ),
            OpsPilotMetricOut(
                key="delivery_fee_saved_per_student_paise",
                label="Delivery fee saved per student",
                value=saved_per_student_paise,
                unit="paise / student",
                format="paise",
                counts={
                    "drop_participants": drop_participants,
                    "drops_with_participants": drops_with_participants,
                    "distinct_students": distinct_students,
                    "single_delivery_fee_paise": single_fee,
                    "drop_delivery_fee_paise": drop_fee,
                    "total_saved_paise": total_saved_paise,
                },
                formula=(
                    f"(drop participant rows * {single_fee} paise single fee - "
                    f"drops with participants * {drop_fee} paise group fee) / "
                    "distinct students in drops, integer paise"
                ),
            ),
            OpsPilotMetricOut(
                key="repeat_participation_pct",
                label="Repeat participation",
                value=repeat_participation_pct,
                unit="%",
                format="percent",
                counts={
                    "repeat_students": repeat_students,
                    "distinct_students": distinct_students,
                },
                formula=(
                    "students in >= 2 drops / distinct students in drops * 100, "
                    "rounded to 1 decimal"
                ),
            ),
        ],
    )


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
    settings = get_settings()
    utilization_pct, skip_rate_pct = _subscription_rates(db)
    pilot = _pilot_metrics(db, settings)
    drop_fill_rate = next(
        metric.value
        for metric in pilot.metrics
        if metric.key == "drop_fill_rate_pct"
    )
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
        drop_fill_rate_pct=float(drop_fill_rate),
        held_reviews_count=held_reviews_count,
        totals=totals,
        pilot=pilot,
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
