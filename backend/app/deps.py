"""FastAPI dependencies: clock, DB session, current student."""

from __future__ import annotations

from datetime import datetime

from fastapi import Depends, Header
from sqlalchemy.orm import Session

from app import clock
from app.db import get_db
from app.errors import UNAUTHORIZED, AppError
from app.models import Student
from app.services import auth as auth_service


def get_now() -> datetime:
    return clock.now_utc()


def get_current_student(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> Student:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AppError(UNAUTHORIZED, "Sign in with your college email to continue.", 401)
    token = authorization.split(" ", 1)[1].strip()
    student = auth_service.student_for_token(db, token, now)
    if student is None:
        raise AppError(
            UNAUTHORIZED,
            "Your session is missing or expired. Verify your college email again.",
            401,
        )
    return student
