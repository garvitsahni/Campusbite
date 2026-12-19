from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.catalog import ProviderDetailOut, ProviderOut
from app.services import catalog as catalog_service

router = APIRouter(prefix="/providers", tags=["providers"])


@router.get("", response_model=list[ProviderOut])
def list_providers(
    campus_id: int | None = Query(default=None),
    diet: str | None = Query(default=None, pattern="^(veg|egg|nonveg)$"),
    max_price: int | None = Query(default=None, ge=0),
    min_protein: int | None = Query(default=None, ge=0),
    db: Session = Depends(get_db),
) -> list[ProviderOut]:
    return catalog_service.list_providers(
        db,
        campus_id=campus_id,
        diet=diet,
        max_price=max_price,
        min_protein=min_protein,
    )


@router.get("/{provider_id}", response_model=ProviderDetailOut)
def provider_detail(provider_id: int, db: Session = Depends(get_db)) -> ProviderDetailOut:
    return catalog_service.provider_detail(db, provider_id)
