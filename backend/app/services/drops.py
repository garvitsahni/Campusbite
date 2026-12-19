"""Group drops: list, get, create, join, simulated advance. Engine owns all money/eligibility."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.engines import drops as drops_engine
from app.errors import DROP_CLOSED, NOT_FOUND, AppError
from app.models import (
    Campus,
    DropItem,
    DropParticipant,
    GroupDrop,
    Meal,
    Order,
    OrderItem,
    PickupPoint,
    Provider,
    Student,
)
from app.schemas.drops import (
    BillLineOut,
    DropCreateRequest,
    DropJoinOut,
    DropJoinRequest,
    DropOut,
    DropProgressOut,
    TierOut,
)
from app.services.subscriptions import apply_wallet_credit

DROP_STATUSES = ("open", "locked", "ready", "collected")
NEXT_STATUS = {"open": "locked", "locked": "ready", "ready": "collected"}


def _participants(db: Session, drop_id: int) -> list[DropParticipant]:
    return list(
        db.scalars(
            select(DropParticipant)
            .where(DropParticipant.drop_id == drop_id)
            .order_by(DropParticipant.joined_at, DropParticipant.id)
        )
    )


def _drop_out(db: Session, drop: GroupDrop) -> DropOut:
    settings = get_settings()
    provider = db.get(Provider, drop.provider_id)
    pickup = db.get(PickupPoint, drop.pickup_point_id)
    assert provider is not None and pickup is not None
    participants = _participants(db, drop.id)
    count = len(participants)
    prog = drops_engine.progress(count, settings)
    return DropOut(
        id=drop.id,
        provider_id=drop.provider_id,
        provider_name=provider.name,
        pickup_point_id=drop.pickup_point_id,
        pickup_point_name=pickup.name,
        campus_id=pickup.campus_id,
        window_start=drop.window_start,
        window_end=drop.window_end,
        cutoff_at=drop.cutoff_at,
        status=drop.status,
        participants_count=count,
        progress=DropProgressOut(
            current_tier_paise=prog.current_tier_paise,
            next_tier_paise=prog.next_tier_paise,
            participants_needed=prog.participants_needed,
        ),
        tiers=[
            TierOut(min_participants=min_p, discount_paise=disc)
            for min_p, disc in sorted(settings.drop_tiers)
        ],
    )


def list_drops(
    db: Session, campus_id: int | None = None, status: str | None = None
) -> list[DropOut]:
    stmt = select(GroupDrop)
    if campus_id is not None:
        if db.get(Campus, campus_id) is None:
            raise AppError(NOT_FOUND, "Campus not found.", 404)
        stmt = stmt.join(PickupPoint, GroupDrop.pickup_point_id == PickupPoint.id).where(
            PickupPoint.campus_id == campus_id
        )
    if status is not None:
        if status not in DROP_STATUSES:
            raise AppError("VALIDATION_ERROR", f"Unknown drop status: {status}", 422)
        stmt = stmt.where(GroupDrop.status == status)
    drops = db.scalars(stmt.order_by(GroupDrop.cutoff_at, GroupDrop.id)).all()
    return [_drop_out(db, d) for d in drops]


def get_drop(db: Session, drop_id: int) -> DropOut:
    drop = db.get(GroupDrop, drop_id)
    if drop is None:
        raise AppError(NOT_FOUND, "Drop not found.", 404)
    return _drop_out(db, drop)


def create_drop(db: Session, payload: DropCreateRequest, now: datetime) -> DropOut:
    provider = db.get(Provider, payload.provider_id)
    pickup = db.get(PickupPoint, payload.pickup_point_id)
    if provider is None:
        raise AppError(NOT_FOUND, "Provider not found.", 404)
    if pickup is None:
        raise AppError(NOT_FOUND, "Pickup point not found.", 404)
    if payload.window_end <= payload.window_start:
        raise AppError("VALIDATION_ERROR", "window_end must be after window_start.", 422)
    if payload.cutoff_at > payload.window_end:
        raise AppError("VALIDATION_ERROR", "cutoff_at must be at or before window_end.", 422)
    drop = GroupDrop(
        provider_id=provider.id,
        pickup_point_id=pickup.id,
        window_start=payload.window_start,
        window_end=payload.window_end,
        cutoff_at=payload.cutoff_at,
        status="open",
    )
    db.add(drop)
    db.commit()
    db.refresh(drop)
    return _drop_out(db, drop)


def _subtotals(
    db: Session, participants: list[DropParticipant]
) -> dict[int, int]:
    subtotals: dict[int, int] = defaultdict(int)
    if not participants:
        return subtotals
    ids = [p.id for p in participants]
    rows = db.execute(
        select(DropItem.participant_id, DropItem.qty, Meal.price_paise)
        .join(Meal, DropItem.meal_id == Meal.id)
        .where(DropItem.participant_id.in_(ids))
    ).all()
    for participant_id, qty, price in rows:
        subtotals[participant_id] += qty * price
    return subtotals


def _bill_lines(db: Session, drop_id: int) -> list[drops_engine.DropBillLine]:
    participants = _participants(db, drop_id)
    subtotals = _subtotals(db, participants)
    return drops_engine.compute_bill(
        [
            drops_engine.BillParticipant(participant_id=p.id, subtotal_paise=subtotals[p.id])
            for p in participants
        ]
    )


def join_drop(
    db: Session, student: Student, drop_id: int, payload: DropJoinRequest, now: datetime
) -> DropJoinOut:
    drop = db.get(GroupDrop, drop_id)
    if drop is None:
        raise AppError(NOT_FOUND, "Drop not found.", 404)
    pickup = db.get(PickupPoint, drop.pickup_point_id)
    if pickup is None or pickup.campus_id != student.campus_id:
        raise AppError(NOT_FOUND, "Drop not found.", 404)
    existing = db.scalar(
        select(DropParticipant.id).where(
            DropParticipant.drop_id == drop.id, DropParticipant.student_id == student.id
        )
    )
    if existing is not None:
        raise AppError("ALREADY_JOINED", "You have already joined this drop.", 409)
    block = drops_engine.join_block_reason(drop.status, drop.cutoff_at, now)
    if block is not None:
        raise AppError(DROP_CLOSED, "This drop is closed and no longer accepts joins.", 409)

    meal_ids = [item.meal_id for item in payload.items]
    meals = {m.id: m for m in db.scalars(select(Meal).where(Meal.id.in_(meal_ids)))}
    for item in payload.items:
        meal = meals.get(item.meal_id)
        if meal is None or meal.provider_id != drop.provider_id:
            raise AppError(
                "INVALID_MEAL",
                f"Meal {item.meal_id} is not offered by this drop's provider.",
                400,
            )

    participant = DropParticipant(drop_id=drop.id, student_id=student.id, joined_at=now)
    db.add(participant)
    db.flush()
    for item in payload.items:
        db.add(
            DropItem(participant_id=participant.id, meal_id=item.meal_id, qty=item.qty)
        )
    order = Order(
        student_id=student.id,
        source="drop",
        status="placed",
        placed_at=now,
        delivered_at=None,
        group_drop_id=drop.id,
    )
    db.add(order)
    db.flush()
    for item in payload.items:
        db.add(
            OrderItem(
                order_id=order.id,
                meal_id=item.meal_id,
                qty=item.qty,
                price_paise=meals[item.meal_id].price_paise,
            )
        )
    db.flush()

    lines = _bill_lines(db, drop.id)
    line = next(l for l in lines if l.participant_id == participant.id)
    wallet_applied = apply_wallet_credit(db, student.id, line.payable_paise)
    db.commit()
    return DropJoinOut(
        participant_id=participant.id,
        order_id=order.id,
        bill=BillLineOut(
            participant_id=line.participant_id,
            subtotal_paise=line.subtotal_paise,
            discount_paise=line.discount_paise,
            delivery_fee_share_paise=line.delivery_fee_share_paise,
            payable_paise=line.payable_paise,
        ),
        wallet_applied_paise=wallet_applied,
        payable_after_wallet_paise=line.payable_paise - wallet_applied,
        drop=_drop_out(db, drop),
    )


def advance_drop(db: Session, drop_id: int, now: datetime) -> DropOut:
    drop = db.get(GroupDrop, drop_id)
    if drop is None:
        raise AppError(NOT_FOUND, "Drop not found.", 404)
    next_status = NEXT_STATUS.get(drop.status)
    if next_status is None:
        raise AppError(
            "INVALID_DROP_TRANSITION", "This drop has already been collected.", 409
        )
    drop.status = next_status
    if next_status == "collected":
        orders = db.scalars(
            select(Order).where(
                Order.group_drop_id == drop.id, Order.delivered_at.is_(None)
            )
        ).all()
        for order in orders:
            order.status = "delivered"
            order.delivered_at = now
    db.commit()
    return _drop_out(db, drop)
