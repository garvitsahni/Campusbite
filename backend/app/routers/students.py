from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_now
from app.schemas.auth import StudentCreatedResponse, StudentCreateRequest
from app.services import auth as auth_service

router = APIRouter(prefix="/students", tags=["students"])


@router.post("", response_model=StudentCreatedResponse, status_code=201)
def create_student(
    payload: StudentCreateRequest,
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> StudentCreatedResponse:
    return auth_service.create_student(db, payload, now)
