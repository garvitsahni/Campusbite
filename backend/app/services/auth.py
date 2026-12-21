"""Mock college-email verification and opaque session tokens (ARCHITECTURE 7)."""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import (
    EMAIL_ALREADY_REGISTERED,
    EMAIL_DOMAIN_MISMATCH,
    NOT_FOUND,
    VALIDATION_ERROR,
    AppError,
)
from app.models import Campus, Session as SessionModel, Student
from app.schemas.auth import (
    StudentCreatedResponse,
    StudentCreateRequest,
    StudentOut,
    StudentUpdateRequest,
    VerifyEmailResponse,
)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _issue_session(db: Session, student: Student, now: datetime) -> str:
    settings = get_settings()
    token = secrets.token_urlsafe(32)
    db.add(
        SessionModel(
            student_id=student.id,
            token_hash=hash_token(token),
            expires_at=now + timedelta(hours=settings.session_ttl_hours),
            created_at=now,
        )
    )
    db.commit()
    return token


def student_for_token(db: Session, token: str, now: datetime) -> Student | None:
    row = db.scalar(select(SessionModel).where(SessionModel.token_hash == hash_token(token)))
    if row is None or row.expires_at < now:
        return None
    return db.get(Student, row.student_id)


def _normalise_email(email: str) -> str:
    return email.strip().lower()


def _require_campus_domain(email: str, campus: Campus) -> None:
    local, sep, domain = email.rpartition("@")
    if (
        not sep
        or not local
        or domain.lower() != campus.email_domain.lower()
    ):
        raise AppError(
            EMAIL_DOMAIN_MISMATCH,
            f"Use your college email ending in @{campus.email_domain}.",
            400,
        )


def verify_email(db: Session, campus_id: int, email: str, now: datetime) -> VerifyEmailResponse:
    campus = db.get(Campus, campus_id)
    if campus is None:
        raise AppError(NOT_FOUND, "Campus not found.", 404)
    normalised = _normalise_email(email)
    _require_campus_domain(normalised, campus)

    student = db.scalar(select(Student).where(Student.email == normalised))
    if student is None:
        return VerifyEmailResponse(
            verified=True,
            email=normalised,
            campus_id=campus.id,
            needs_profile=True,
        )
    token = _issue_session(db, student, now)
    return VerifyEmailResponse(
        verified=True,
        email=normalised,
        campus_id=campus.id,
        needs_profile=False,
        student_id=student.id,
        token=token,
        student=StudentOut.model_validate(student),
    )


def create_student(
    db: Session, payload: StudentCreateRequest, now: datetime
) -> StudentCreatedResponse:
    campus = db.get(Campus, payload.campus_id)
    if campus is None:
        raise AppError(NOT_FOUND, "Campus not found.", 404)
    email = _normalise_email(payload.email)
    _require_campus_domain(email, campus)
    if db.scalar(select(Student).where(Student.email == email)) is not None:
        raise AppError(
            EMAIL_ALREADY_REGISTERED,
            "This email is already registered. Verify your email to sign in.",
            409,
        )
    student = Student(
        campus_id=campus.id,
        name=payload.name.strip(),
        email=email,
        diet=payload.diet,
        monthly_budget_paise=payload.monthly_budget_paise,
        protein_goal_g=payload.protein_goal_g,
        verified_at=now,
    )
    db.add(student)
    db.flush()
    token = _issue_session(db, student, now)
    return StudentCreatedResponse(student=StudentOut.model_validate(student), token=token)


def update_student(db: Session, student: Student, payload: StudentUpdateRequest) -> Student:
    """Apply a partial preference update to the signed-in student.

    Omitted fields stay as they are; sending ``protein_goal_g: null`` clears the
    goal. Email and campus are immutable in the prototype.
    """
    changes = payload.model_dump(exclude_unset=True)
    if "name" in changes:
        name = (changes["name"] or "").strip()
        if not name:
            raise AppError(VALIDATION_ERROR, "Name can't be blank.", 422)
        student.name = name
    if "diet" in changes and changes["diet"] is not None:
        student.diet = changes["diet"]
    if "monthly_budget_paise" in changes and changes["monthly_budget_paise"] is not None:
        student.monthly_budget_paise = changes["monthly_budget_paise"]
    if "protein_goal_g" in changes:
        student.protein_goal_g = changes["protein_goal_g"]
    db.add(student)
    db.commit()
    db.refresh(student)
    return student
