from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_now
from app.schemas.auth import VerifyEmailRequest, VerifyEmailResponse
from app.services import auth as auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/verify-email", response_model=VerifyEmailResponse)
def verify_email(
    payload: VerifyEmailRequest,
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> VerifyEmailResponse:
    return auth_service.verify_email(db, payload.campus_id, payload.email, now)
