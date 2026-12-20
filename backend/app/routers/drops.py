from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_student, get_now, get_optional_student
from app.models import Student
from app.schemas.drops import (
    DropCreateRequest,
    DropJoinOut,
    DropJoinPreviewOut,
    DropJoinRequest,
    DropOut,
)
from app.services import drops as drop_service

router = APIRouter(tags=["drops"])


@router.get("/drops", response_model=list[DropOut])
def list_drops(
    campus_id: int | None = Query(default=None),
    status: str | None = Query(default=None),
    student: Student | None = Depends(get_optional_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> list[DropOut]:
    return drop_service.list_drops(
        db, now, campus_id=campus_id, status=status, viewer_student=student
    )


@router.post("/drops", response_model=DropOut, status_code=201)
def create_drop(
    payload: DropCreateRequest,
    _student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> DropOut:
    return drop_service.create_drop(db, payload, now)


@router.get("/drops/{drop_id}", response_model=DropOut)
def get_drop(
    drop_id: int,
    student: Student | None = Depends(get_optional_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> DropOut:
    return drop_service.get_drop(db, drop_id, now, viewer_student=student)


@router.post("/drops/{drop_id}/join-preview", response_model=DropJoinPreviewOut)
def preview_join_drop(
    drop_id: int,
    payload: DropJoinRequest,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> DropJoinPreviewOut:
    return drop_service.preview_join(db, student, drop_id, payload, now)


@router.post("/drops/{drop_id}/join", response_model=DropJoinOut)
def join_drop(
    drop_id: int,
    payload: DropJoinRequest,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> DropJoinOut:
    return drop_service.join_drop(db, student, drop_id, payload, now)


@router.post("/admin/drops/{drop_id}/advance", response_model=DropOut)
def advance_drop(
    drop_id: int,
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> DropOut:
    return drop_service.advance_drop(db, drop_id, now)
