from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_student, get_now
from app.models import Student
from app.schemas.subscriptions import (
    PauseOut,
    PausePreviewOut,
    PauseRequest,
    QuoteOut,
    QuoteRequest,
    SkipOut,
    SkipPreviewOut,
    SubscriptionCreateOut,
    SubscriptionsMeOut,
)
from app.services import subscriptions as subscription_service

router = APIRouter(tags=["subscriptions"])


@router.post("/subscriptions/quote", response_model=QuoteOut)
def quote_subscription(
    payload: QuoteRequest, db: Session = Depends(get_db)
) -> QuoteOut:
    return subscription_service.build_quote(db, payload)


@router.post("/subscriptions", response_model=SubscriptionCreateOut, status_code=201)
def create_subscription(
    payload: QuoteRequest,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> SubscriptionCreateOut:
    return subscription_service.create_subscription(db, student, payload, now)


@router.get("/subscriptions/me", response_model=SubscriptionsMeOut)
def my_subscriptions(
    student: Student = Depends(get_current_student), db: Session = Depends(get_db)
) -> SubscriptionsMeOut:
    return subscription_service.get_my_subscriptions(db, student)


@router.get("/meal-instances/{instance_id}/skip-preview", response_model=SkipPreviewOut)
def skip_meal_preview(
    instance_id: int,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> SkipPreviewOut:
    return subscription_service.preview_skip(db, student, instance_id, now)


@router.post("/meal-instances/{instance_id}/skip", response_model=SkipOut)
def skip_meal(
    instance_id: int,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> SkipOut:
    return subscription_service.skip_instance(db, student, instance_id, now)


@router.post("/subscriptions/{subscription_id}/pause-preview", response_model=PausePreviewOut)
def pause_subscription_preview(
    subscription_id: int,
    payload: PauseRequest,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
) -> PausePreviewOut:
    return subscription_service.preview_pause(db, student, subscription_id, payload)


@router.post("/subscriptions/{subscription_id}/pause", response_model=PauseOut)
def pause_subscription(
    subscription_id: int,
    payload: PauseRequest,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> PauseOut:
    return subscription_service.pause_subscription(db, student, subscription_id, payload, now)
