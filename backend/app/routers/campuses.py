from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.catalog import CampusOut
from app.services import catalog as catalog_service

router = APIRouter(tags=["campuses"])


@router.get("/campuses", response_model=list[CampusOut])
def list_campuses(db: Session = Depends(get_db)) -> list[CampusOut]:
    return catalog_service.list_campuses(db)
