from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_student, get_now
from app.models import Student
from app.schemas.ai import (
    AiExplainOut,
    AiSearchOut,
    AiSearchRequest,
    AiSummaryOut,
    GroupPlanOut,
    GroupPlanRequest,
)
from app.services import ai as ai_service

router = APIRouter(prefix="/ai", tags=["ai"])


@router.post("/search", response_model=AiSearchOut)
def ai_search(payload: AiSearchRequest, db: Session = Depends(get_db)) -> AiSearchOut:
    return ai_service.search(db, payload)


@router.get("/summary/{provider_id}", response_model=AiSummaryOut)
def ai_summary(provider_id: int, db: Session = Depends(get_db)) -> AiSummaryOut:
    return ai_service.provider_summary(db, provider_id)


@router.get("/explain", response_model=AiExplainOut)
def ai_explain(
    meal_id: int = Query(...),
    campus_id: int | None = Query(default=None, ge=1),
    diet: str | None = Query(default=None, pattern="^(veg|egg|nonveg)$"),
    db: Session = Depends(get_db),
) -> AiExplainOut:
    return ai_service.explain_meal(db, meal_id, campus_id=campus_id, diet=diet)


@router.post("/group-plan", response_model=GroupPlanOut)
def ai_group_plan(
    payload: GroupPlanRequest,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> GroupPlanOut:
    return ai_service.group_plan(db, student, payload, now)
