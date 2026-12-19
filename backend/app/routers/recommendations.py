from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.catalog import RecommendationItemOut
from app.services import catalog as catalog_service

router = APIRouter(tags=["recommendations"])


@router.get("/recommendations", response_model=list[RecommendationItemOut])
def recommendations(
    campus_id: int = Query(...),
    diet: str | None = Query(default=None, pattern="^(veg|egg|nonveg)$"),
    limit: int = Query(default=6, ge=1, le=20),
    db: Session = Depends(get_db),
) -> list[RecommendationItemOut]:
    return catalog_service.recommendations(
        db, campus_id=campus_id, diet=diet, limit=limit
    )
