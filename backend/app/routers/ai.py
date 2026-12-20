from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.ai import AiExplainOut, AiSearchOut, AiSearchRequest, AiSummaryOut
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
