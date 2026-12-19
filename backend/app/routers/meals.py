from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.catalog import MealOut
from app.services import catalog as catalog_service

router = APIRouter(prefix="/meals", tags=["meals"])


@router.get("", response_model=list[MealOut])
def list_meals(
    provider_id: int | None = Query(default=None),
    diet: str | None = Query(default=None, pattern="^(veg|egg|nonveg)$"),
    max_price: int | None = Query(default=None, ge=0),
    min_protein: int | None = Query(default=None, ge=0),
    slot: str | None = Query(default=None, pattern="^(breakfast|lunch|dinner|snack)$"),
    db: Session = Depends(get_db),
) -> list[MealOut]:
    return catalog_service.list_meals(
        db,
        provider_id=provider_id,
        diet=diet,
        max_price=max_price,
        min_protein=min_protein,
        slot=slot,
    )
