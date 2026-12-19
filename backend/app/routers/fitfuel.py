from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.catalog import FitFuelItemOut
from app.services import catalog as catalog_service

router = APIRouter(tags=["fitfuel"])


@router.get("/fitfuel", response_model=list[FitFuelItemOut])
def fitfuel(
    min_protein: int | None = Query(default=None, ge=0),
    max_cal: int | None = Query(default=None, ge=0),
    max_price: int | None = Query(default=None, ge=0),
    diet: str | None = Query(default=None, pattern="^(veg|egg|nonveg)$"),
    sort: str = Query(default="protein_per_rupee"),
    exclude_estimates: bool = Query(default=False),
    campus_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[FitFuelItemOut]:
    return catalog_service.fitfuel(
        db,
        min_protein=min_protein,
        max_cal=max_cal,
        max_price=max_price,
        diet=diet,
        sort=sort,
        exclude_estimates=exclude_estimates,
        campus_id=campus_id,
    )
