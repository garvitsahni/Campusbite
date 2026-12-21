from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_student, get_now
from app.models import Student
from app.schemas.auth import (
    StudentCreatedResponse,
    StudentCreateRequest,
    StudentOut,
    StudentUpdateRequest,
)
from app.services import auth as auth_service

router = APIRouter(prefix="/students", tags=["students"])


@router.post("", response_model=StudentCreatedResponse, status_code=201)
def create_student(
    payload: StudentCreateRequest,
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> StudentCreatedResponse:
    return auth_service.create_student(db, payload, now)


@router.patch("/me", response_model=StudentOut)
def update_me(
    payload: StudentUpdateRequest,
    db: Session = Depends(get_db),
    student: Student = Depends(get_current_student),
) -> StudentOut:
    updated = auth_service.update_student(db, student, payload)
    return StudentOut.model_validate(updated)
