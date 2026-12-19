"""Review creation (eligibility + safety verdicts come from the reviews engine) and listing."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.engines import reviews as review_engine
from app.errors import NOT_FOUND, REVIEW_NOT_ELIGIBLE, AppError
from app.models import Meal, Order, OrderItem, Provider, Review, ReviewReport, Student
from app.schemas.reviews import (
    ReviewCreatedOut,
    ReviewCreateRequest,
    ReviewListOut,
    ReviewOut,
)
from app.services.catalog import provider_rating_for


def create_review(
    db: Session, student: Student, payload: ReviewCreateRequest, now: datetime
) -> ReviewCreatedOut:
    order_item = db.get(OrderItem, payload.order_item_id)
    order = db.get(Order, order_item.order_id) if order_item is not None else None
    owns_item = (
        order_item is not None and order is not None and order.student_id == student.id
    )
    already = (
        db.scalar(select(Review.id).where(Review.order_item_id == order_item.id)) is not None
        if order_item is not None
        else False
    )
    check = review_engine.EligibilityCheck(
        order_item_id=order_item.id if owns_item else None,
        delivered_at=order.delivered_at if owns_item and order is not None else None,
        already_reviewed=already,
        now=now,
    )
    verdict = review_engine.classify_review(check, payload.text)
    if verdict.status == "rejected":
        raise AppError(
            REVIEW_NOT_ELIGIBLE,
            "You can review a delivered meal once, within 72 hours of delivery.",
            403,
        )

    review = Review(
        student_id=student.id,
        order_item_id=order_item.id,  # type: ignore[union-attr]
        meal_id=order_item.meal_id,  # type: ignore[union-attr]
        taste=payload.taste,
        portion=payload.portion,
        value=payload.value,
        text=payload.text.strip() if payload.text else None,
        status=verdict.status,
        created_at=now,
    )
    db.add(review)
    db.flush()
    if verdict.needs_report:
        db.add(
            ReviewReport(
                review_id=review.id,
                reason="Safety keyword matched in review text",
                created_at=now,
            )
        )
    db.commit()
    published = verdict.status == "published"
    message = (
        "Thanks! Your review is published."
        if published
        else "Your review was held for safety review because it mentions a possible safety issue. It will not be published as a rating."
    )
    return ReviewCreatedOut(
        review_id=review.id,
        status=verdict.status,
        published=published,
        needs_report=verdict.needs_report,
        message=message,
    )


def list_reviews(
    db: Session, provider_id: int | None = None, meal_id: int | None = None
) -> ReviewListOut:
    if provider_id is not None and db.get(Provider, provider_id) is None:
        raise AppError(NOT_FOUND, "Provider not found.", 404)
    if meal_id is not None and db.get(Meal, meal_id) is None:
        raise AppError(NOT_FOUND, "Meal not found.", 404)

    stmt = (
        select(Review, Meal, Provider, Student)
        .join(Meal, Review.meal_id == Meal.id)
        .join(Provider, Meal.provider_id == Provider.id)
        .join(Student, Review.student_id == Student.id)
        .where(Review.status == "published")
    )
    if provider_id is not None:
        stmt = stmt.where(Meal.provider_id == provider_id)
    if meal_id is not None:
        stmt = stmt.where(Review.meal_id == meal_id)
    rows = db.execute(stmt.order_by(Review.created_at.desc(), Review.id.desc())).all()

    reviews = [
        ReviewOut(
            id=review.id,
            meal_id=meal.id,
            meal_name=meal.name,
            provider_id=provider.id,
            provider_name=provider.name,
            student_name=student.name,
            taste=review.taste,
            portion=review.portion,
            value=review.value,
            overall=review_engine.overall_rating(review.taste, review.portion, review.value),
            text=review.text,
            created_at=review.created_at,
        )
        for review, meal, provider, student in rows
    ]
    return ReviewListOut(
        provider_rating=provider_rating_for(db, provider_id) if provider_id is not None else None,
        reviews=reviews,
    )
