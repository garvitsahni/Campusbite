from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_student, get_now
from app.models import Student
from app.schemas.orders import OrderCreateRequest, OrderOut, OrderPreviewOut
from app.services import orders as order_service

router = APIRouter(prefix="/orders", tags=["orders"])


@router.post("/preview", response_model=OrderPreviewOut)
def preview_order(
    payload: OrderCreateRequest,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
) -> OrderPreviewOut:
    return order_service.preview_order(db, student, payload)


@router.post("", response_model=OrderOut, status_code=201)
def create_order(
    payload: OrderCreateRequest,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> OrderOut:
    return order_service.create_order(db, student, payload, now)


@router.get("/me", response_model=list[OrderOut])
def list_my_orders(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
) -> list[OrderOut]:
    return order_service.list_my_orders(db, student)


@router.post("/{order_id}/simulate-delivery", response_model=OrderOut)
def simulate_delivery(
    order_id: int,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> OrderOut:
    return order_service.simulate_delivery(db, student, order_id, now)
