"""Group drops: list, get, create, join, preview and simulated advance.

The deterministic drop engine owns tiers, fee splits and join eligibility. This
service only loads rows, calls the engine and shapes API responses.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.engines import drops as drops_engine
from app.engines import mcp_cart
from app.errors import (
    DROP_CLOSED,
    NOT_DROP_HOST,
    NOT_DROP_PARTICIPANT,
    NOT_FOUND,
    AppError,
)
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
    ProviderCampus,
    Student,
)
from app.schemas.drops import (
    BillLineOut,
    DropBillOut,
    DropCapOut,
    DropCreateRequest,
    DropJoinOut,
    DropJoinPreviewOut,
    DropJoinRequest,
    DropOut,
    DropProgressOut,
    DropSplitLineOut,
    DropTrackingOut,
    DropViewerItemOut,
    DropViewerOut,
    SharedCartLineOut,
    SharedCartOut,
    TierOut,
)
from app.schemas.mcp import TrackFoodOrderOut
from app.services import mcp as mcp_service
from app.services.subscriptions import _student_wallet_total, apply_wallet_credit

DROP_STATUSES = ("open", "locked", "ready", "collected")
NEXT_STATUS = {"open": "locked", "locked": "ready", "ready": "collected"}
DROP_CLOSED_MESSAGE = "This drop is closed and no longer accepts joins."
ALREADY_JOINED_MESSAGE = "You have already joined this drop."


def _participants(db: Session, drop_id: int) -> list[DropParticipant]:
    return list(
        db.scalars(
            select(DropParticipant)
            .where(DropParticipant.drop_id == drop_id)
            .order_by(DropParticipant.joined_at, DropParticipant.id)
        )
    )


def _progress_out(participants: int) -> DropProgressOut:
    prog = drops_engine.progress(participants, get_settings())
    return DropProgressOut(
        current_tier_paise=prog.current_tier_paise,
        next_tier_paise=prog.next_tier_paise,
        participants_needed=prog.participants_needed,
    )


def _tiers_out() -> list[TierOut]:
    return [
        TierOut(min_participants=min_p, discount_paise=disc)
        for min_p, disc in sorted(get_settings().drop_tiers)
    ]


def _cap_out(check: mcp_cart.CapCheck) -> DropCapOut:
    return DropCapOut(
        cap_paise=check.cap_paise,
        exceeded=check.exceeded,
        over_by_paise=check.over_by_paise,
        warning=drops_engine.SHARED_CART_CAP_WARNING if check.exceeded else None,
    )


def _cart_and_bill(
    db: Session, drop: GroupDrop, participants: list[DropParticipant]
) -> tuple[SharedCartOut, DropBillOut]:
    """Aggregate every participant's items into the shared cart and split bill."""
    rows = db.execute(
        select(DropParticipant.id, DropParticipant.student_id, DropItem, Meal)
        .join(DropItem, DropItem.participant_id == DropParticipant.id)
        .join(Meal, DropItem.meal_id == Meal.id)
        .where(DropParticipant.drop_id == drop.id)
        .order_by(DropItem.id)
    ).all()
    items_by_participant: dict[int, list[DropViewerItemOut]] = defaultdict(list)
    shared_qty: dict[int, int] = {}
    meal_by_id: dict[int, Meal] = {}
    student_by_participant: dict[int, int] = {}
    for participant_id, student_id, item, meal in rows:
        items_by_participant[participant_id].append(
            DropViewerItemOut(
                meal_id=meal.id,
                meal_name=meal.name,
                qty=item.qty,
                price_paise=meal.price_paise,
            )
        )
        shared_qty[meal.id] = shared_qty.get(meal.id, 0) + item.qty
        meal_by_id[meal.id] = meal
        student_by_participant[participant_id] = student_id

    bill_participants = [
        drops_engine.BillParticipant(
            participant_id=p.id,
            subtotal_paise=sum(
                item.qty * item.price_paise
                for item in items_by_participant.get(p.id, [])
            ),
        )
        for p in participants
    ]
    bill_lines = drops_engine.compute_bill(bill_participants)
    summary = drops_engine.shared_cart_bill(bill_lines)
    cap = _cap_out(summary.cap)

    shared_lines = [
        SharedCartLineOut(
            meal_id=meal_id,
            meal_name=meal_by_id[meal_id].name,
            qty=qty,
            price_paise=meal_by_id[meal_id].price_paise,
            subtotal_paise=meal_by_id[meal_id].price_paise * qty,
            diet=meal_by_id[meal_id].diet,
        )
        for meal_id, qty in shared_qty.items()
        if qty > 0
    ]
    shared_cart = SharedCartOut(
        items=shared_lines,
        item_count=sum(line.qty for line in shared_lines),
        item_total_paise=summary.item_total_paise,
        total_payable_paise=summary.total_payable_paise,
        cap=cap,
    )

    student_ids = {p.student_id for p in participants}
    names = (
        dict(
            db.execute(
                select(Student.id, Student.name).where(Student.id.in_(student_ids))
            ).all()
        )
        if student_ids
        else {}
    )
    line_by_participant = {line.participant_id: line for line in bill_lines}
    split_lines: list[DropSplitLineOut] = []
    for p in participants:
        line = line_by_participant[p.id]
        split_lines.append(
            DropSplitLineOut(
                participant_id=p.id,
                student_id=p.student_id,
                student_name=names.get(p.student_id, f"Student #{p.student_id}"),
                is_host=p.student_id == drop.host_student_id,
                items=items_by_participant.get(p.id, []),
                subtotal_paise=line.subtotal_paise,
                discount_paise=line.discount_paise,
                delivery_fee_share_paise=line.delivery_fee_share_paise,
                payable_paise=line.payable_paise,
            )
        )
    bill = DropBillOut(
        participants_count=len(participants),
        item_total_paise=summary.item_total_paise,
        discount_total_paise=summary.discount_total_paise,
        delivery_fee_paise=summary.delivery_fee_paise,
        total_payable_paise=summary.total_payable_paise,
        cap=cap,
        lines=split_lines,
    )
    return shared_cart, bill


def _viewer_out(db: Session, drop: GroupDrop, student: Student) -> DropViewerOut | None:
    participant = db.scalar(
        select(DropParticipant).where(
            DropParticipant.drop_id == drop.id,
            DropParticipant.student_id == student.id,
        )
    )
    if participant is None:
        return None

    item_rows = db.execute(
        select(DropItem, Meal)
        .join(Meal, DropItem.meal_id == Meal.id)
        .where(DropItem.participant_id == participant.id)
        .order_by(DropItem.id)
    ).all()
    items = [
        DropViewerItemOut(
            meal_id=meal.id,
            meal_name=meal.name,
            qty=item.qty,
            price_paise=meal.price_paise,
        )
        for item, meal in item_rows
    ]

    line = next(
        (line for line in _bill_lines(db, drop.id) if line.participant_id == participant.id),
        None,
    )
    if line is None:
        line = drops_engine.DropBillLine(
            participant_id=participant.id,
            subtotal_paise=0,
            discount_paise=0,
            delivery_fee_share_paise=0,
            payable_paise=0,
        )

    order = db.scalar(
        select(Order)
        .where(Order.group_drop_id == drop.id, Order.student_id == student.id)
        .order_by(Order.id.desc())
    )
    return DropViewerOut(
        participant_id=participant.id,
        order_id=order.id if order else None,
        joined_at=participant.joined_at,
        items=items,
        bill=BillLineOut(
            participant_id=line.participant_id,
            subtotal_paise=line.subtotal_paise,
            discount_paise=line.discount_paise,
            delivery_fee_share_paise=line.delivery_fee_share_paise,
            payable_paise=line.payable_paise,
        ),
        order_status=order.status if order else None,
        delivered_at=order.delivered_at if order else None,
    )


def _drop_out(
    db: Session,
    drop: GroupDrop,
    now: datetime,
    viewer_student: Student | None = None,
) -> DropOut:
    settings = get_settings()
    provider = db.get(Provider, drop.provider_id)
    pickup = db.get(PickupPoint, drop.pickup_point_id)
    assert provider is not None and pickup is not None
    participants = _participants(db, drop.id)
    count = len(participants)
    shared_cart, bill = _cart_and_bill(db, drop, participants)
    host = db.get(Student, drop.host_student_id) if drop.host_student_id else None
    viewer = _viewer_out(db, drop, viewer_student) if viewer_student is not None else None
    block = drops_engine.join_block_reason(drop.status, drop.cutoff_at, now)
    if viewer is not None:
        joinable = False
        join_block_reason = "ALREADY_JOINED"
        join_block_message = ALREADY_JOINED_MESSAGE
    elif block is not None:
        joinable = False
        join_block_reason = block
        join_block_message = DROP_CLOSED_MESSAGE
    else:
        joinable = True
        join_block_reason = None
        join_block_message = None

    return DropOut(
        id=drop.id,
        provider_id=drop.provider_id,
        provider_name=provider.name,
        host_student_id=drop.host_student_id,
        host_name=host.name if host is not None else None,
        pickup_point_id=drop.pickup_point_id,
        pickup_point_name=pickup.name,
        campus_id=pickup.campus_id,
        window_start=drop.window_start,
        window_end=drop.window_end,
        cutoff_at=drop.cutoff_at,
        status=drop.status,
        participants_count=count,
        progress=_progress_out(count),
        tiers=_tiers_out(),
        delivery_fee_paise=settings.drop_delivery_fee_paise,
        joinable=joinable,
        join_block_reason=join_block_reason,
        join_block_message=join_block_message,
        shared_cart=shared_cart,
        bill=bill,
        viewer=viewer,
    )


def list_drops(
    db: Session,
    now: datetime,
    campus_id: int | None = None,
    status: str | None = None,
    viewer_student: Student | None = None,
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
    return [_drop_out(db, d, now, viewer_student) for d in drops]


def get_drop(
    db: Session, drop_id: int, now: datetime, viewer_student: Student | None = None
) -> DropOut:
    drop = db.get(GroupDrop, drop_id)
    if drop is None:
        raise AppError(NOT_FOUND, "Drop not found.", 404)
    return _drop_out(db, drop, now, viewer_student)


def create_drop(
    db: Session, payload: DropCreateRequest, now: datetime, student: Student
) -> DropOut:
    provider = db.get(Provider, payload.provider_id)
    pickup = db.get(PickupPoint, payload.pickup_point_id)
    if provider is None:
        raise AppError(NOT_FOUND, "Provider not found.", 404)
    if pickup is None or pickup.campus_id != student.campus_id:
        raise AppError(NOT_FOUND, "Pickup point not found.", 404)
    link = db.scalar(
        select(ProviderCampus.provider_id).where(
            ProviderCampus.provider_id == provider.id,
            ProviderCampus.campus_id == pickup.campus_id,
        )
    )
    if link is None:
        raise AppError(
            "PROVIDER_NOT_ON_CAMPUS",
            "This kitchen is not available at the selected pickup point.",
            400,
        )
    if payload.window_end <= payload.window_start:
        raise AppError("VALIDATION_ERROR", "window_end must be after window_start.", 422)
    if payload.cutoff_at > payload.window_end:
        raise AppError("VALIDATION_ERROR", "cutoff_at must be at or before window_end.", 422)
    drop = GroupDrop(
        provider_id=provider.id,
        pickup_point_id=pickup.id,
        host_student_id=student.id,
        window_start=payload.window_start,
        window_end=payload.window_end,
        cutoff_at=payload.cutoff_at,
        status="open",
    )
    db.add(drop)
    db.commit()
    db.refresh(drop)
    return _drop_out(db, drop, now, student)


def _subtotals(db: Session, participants: list[DropParticipant]) -> dict[int, int]:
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


def _load_joinable_drop(db: Session, student: Student, drop_id: int) -> GroupDrop:
    drop = db.get(GroupDrop, drop_id)
    if drop is None:
        raise AppError(NOT_FOUND, "Drop not found.", 404)
    pickup = db.get(PickupPoint, drop.pickup_point_id)
    if pickup is None or pickup.campus_id != student.campus_id:
        raise AppError(NOT_FOUND, "Drop not found.", 404)
    return drop


def _validate_join_items(
    db: Session, drop: GroupDrop, payload: DropJoinRequest
) -> dict[int, Meal]:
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
    return meals


def _preview_denied(
    db: Session, student: Student, drop: GroupDrop, reason: str, message: str
) -> DropJoinPreviewOut:
    participants = _participants(db, drop.id)
    count = len(participants)
    wallet_before = _student_wallet_total(db, student.id)
    return DropJoinPreviewOut(
        drop_id=drop.id,
        allowed=False,
        reason=reason,
        message=message,
        subtotal_paise=0,
        discount_paise=0,
        delivery_fee_share_paise=0,
        delivery_fee_paise=get_settings().drop_delivery_fee_paise,
        payable_paise=0,
        wallet_total_before_paise=wallet_before,
        wallet_applied_paise=0,
        payable_after_wallet_paise=0,
        wallet_total_after_paise=wallet_before,
        participants_after_join=count,
        progress_after_join=_progress_out(count),
        tiers=_tiers_out(),
    )


def preview_join(
    db: Session,
    student: Student,
    drop_id: int,
    payload: DropJoinRequest,
    now: datetime,
) -> DropJoinPreviewOut:
    drop = _load_joinable_drop(db, student, drop_id)
    existing = db.scalar(
        select(DropParticipant.id).where(
            DropParticipant.drop_id == drop.id, DropParticipant.student_id == student.id
        )
    )
    if existing is not None:
        return _preview_denied(
            db, student, drop, "ALREADY_JOINED", ALREADY_JOINED_MESSAGE
        )
    block = drops_engine.join_block_reason(drop.status, drop.cutoff_at, now)
    if block is not None:
        return _preview_denied(db, student, drop, block, DROP_CLOSED_MESSAGE)

    meals = _validate_join_items(db, drop, payload)
    participants = _participants(db, drop.id)
    subtotals = _subtotals(db, participants)
    subtotal_paise = sum(item.qty * meals[item.meal_id].price_paise for item in payload.items)
    prospective = [
        drops_engine.BillParticipant(participant_id=p.id, subtotal_paise=subtotals[p.id])
        for p in participants
    ]
    prospective.append(
        drops_engine.BillParticipant(participant_id=-1, subtotal_paise=subtotal_paise)
    )
    line = next(
        line for line in drops_engine.compute_bill(prospective) if line.participant_id == -1
    )
    wallet_before = _student_wallet_total(db, student.id)
    wallet_applied = min(wallet_before, line.payable_paise)
    participants_after = len(participants) + 1
    return DropJoinPreviewOut(
        drop_id=drop.id,
        allowed=True,
        reason="",
        message="",
        subtotal_paise=line.subtotal_paise,
        discount_paise=line.discount_paise,
        delivery_fee_share_paise=line.delivery_fee_share_paise,
        delivery_fee_paise=get_settings().drop_delivery_fee_paise,
        payable_paise=line.payable_paise,
        wallet_total_before_paise=wallet_before,
        wallet_applied_paise=wallet_applied,
        payable_after_wallet_paise=line.payable_paise - wallet_applied,
        wallet_total_after_paise=wallet_before - wallet_applied,
        participants_after_join=participants_after,
        progress_after_join=_progress_out(participants_after),
        tiers=_tiers_out(),
    )


def join_drop(
    db: Session, student: Student, drop_id: int, payload: DropJoinRequest, now: datetime
) -> DropJoinOut:
    drop = _load_joinable_drop(db, student, drop_id)
    existing = db.scalar(
        select(DropParticipant.id).where(
            DropParticipant.drop_id == drop.id, DropParticipant.student_id == student.id
        )
    )
    if existing is not None:
        raise AppError("ALREADY_JOINED", ALREADY_JOINED_MESSAGE, 409)
    block = drops_engine.join_block_reason(drop.status, drop.cutoff_at, now)
    if block is not None:
        raise AppError(DROP_CLOSED, DROP_CLOSED_MESSAGE, 409)

    meals = _validate_join_items(db, drop, payload)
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
        drop=_drop_out(db, drop, now, student),
    )


def _advance(db: Session, drop: GroupDrop, now: datetime) -> None:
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


def advance_drop(db: Session, drop_id: int, now: datetime) -> DropOut:
    drop = db.get(GroupDrop, drop_id)
    if drop is None:
        raise AppError(NOT_FOUND, "Drop not found.", 404)
    _advance(db, drop, now)
    db.commit()
    return _drop_out(db, drop, now)


def advance_drop_as_host(
    db: Session, student: Student, drop_id: int, now: datetime
) -> DropOut:
    drop = db.get(GroupDrop, drop_id)
    if drop is None:
        raise AppError(NOT_FOUND, "Drop not found.", 404)
    if drop.host_student_id != student.id:
        raise AppError(
            NOT_DROP_HOST, "Only the drop host can advance this drop.", 403
        )
    _advance(db, drop, now)
    db.commit()
    return _drop_out(db, drop, now, student)


def get_drop_tracking(
    db: Session, student: Student, drop_id: int, now: datetime
) -> DropTrackingOut:
    drop = db.get(GroupDrop, drop_id)
    if drop is None:
        raise AppError(NOT_FOUND, "Drop not found.", 404)
    provider = db.get(Provider, drop.provider_id)
    pickup = db.get(PickupPoint, drop.pickup_point_id)
    assert provider is not None and pickup is not None
    participant = db.scalar(
        select(DropParticipant).where(
            DropParticipant.drop_id == drop.id,
            DropParticipant.student_id == student.id,
        )
    )
    if drop.host_student_id != student.id and participant is None:
        raise AppError(
            NOT_DROP_PARTICIPANT,
            "Only the drop host or its participants can track this drop.",
            403,
        )
    own_order = (
        db.scalar(
            select(Order)
            .where(
                Order.group_drop_id == drop.id,
                Order.student_id == student.id,
            )
            .order_by(Order.id.desc())
        )
        if participant is not None
        else None
    )
    arguments = {"orderId": own_order.id} if own_order is not None else {}
    call = mcp_service.call_tool(
        db, student, "track_food_order", arguments, now
    )
    result = TrackFoodOrderOut.model_validate(call.result)
    orders = [order for order in result.orders if order.drop_id == drop.id]
    status_message = result.status_message
    if not orders and drop.status != "collected":
        status_message = "No simulated order has been placed for this drop yet."
    return DropTrackingOut(
        drop_id=drop.id,
        drop_status=drop.status,
        provider_name=provider.name,
        pickup_point_name=pickup.name,
        window_start=drop.window_start,
        window_end=drop.window_end,
        orders=orders,
        status_message=status_message,
        source=call.source,
        simulated=call.simulated,
        duration_ms=call.duration_ms,
    )
