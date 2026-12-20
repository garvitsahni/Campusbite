from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_now
from app.schemas.ops import OpsHeldReviewOut, OpsMetrics
from app.services import ops as ops_service

router = APIRouter(prefix="/ops", tags=["ops"])


@router.get("/metrics", response_model=OpsMetrics)
def ops_metrics(
    db: Session = Depends(get_db), now: datetime = Depends(get_now)
) -> OpsMetrics:
    return ops_service.metrics(db, now)


@router.get("/moderation", response_model=list[OpsHeldReviewOut])
def ops_moderation(db: Session = Depends(get_db)) -> list[OpsHeldReviewOut]:
    return ops_service.list_held_reviews(db)
