from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_student, get_now
from app.models import Student
from app.schemas.reviews import (
    ReviewCandidatesOut,
    ReviewCreatedOut,
    ReviewCreateRequest,
    ReviewListOut,
)
from app.services import reviews as review_service

router = APIRouter(prefix="/reviews", tags=["reviews"])


@router.get("/candidates", response_model=ReviewCandidatesOut)
def list_review_candidates(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> ReviewCandidatesOut:
    return review_service.list_review_candidates(db, student, now)


@router.post("", response_model=ReviewCreatedOut, status_code=201)
def create_review(
    payload: ReviewCreateRequest,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> ReviewCreatedOut:
    return review_service.create_review(db, student, payload, now)


@router.get("", response_model=ReviewListOut)
def list_reviews(
    provider_id: int | None = Query(default=None),
    meal_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> ReviewListOut:
    return review_service.list_reviews(db, provider_id=provider_id, meal_id=meal_id)
