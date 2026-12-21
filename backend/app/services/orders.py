"""Single-meal cart orders: server-priced preview, simulated checkout and delivery.

All money comes from ``engines/orders.compute_bill`` using current database menu
prices; the client only sends meal ids and quantities. Payment and delivery are
simulated in the prototype (every response carries ``simulated: true``).
"""

from __future__ import annotations

from collections import Counter
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.engines import orders as orders_engine
from app.errors import (
    INVALID_MEAL,
    MIXED_PROVIDERS,
    NOT_FOUND,
    ORDER_ALREADY_DELIVERED,
    PROVIDER_NOT_ON_CAMPUS,
    VALIDATION_ERROR,
    AppError,
)
from app.models import Meal, Order, OrderItem, Provider, ProviderCampus, Student
from app.schemas.orders import (
    OrderCreateRequest,
    OrderItemOut,
    OrderOut,
    OrderPreviewOut,
)


def _load_cart(
    db: Session, student: Student, payload: OrderCreateRequest
) -> tuple[Provider, list[tuple[Meal, int]]]:
    counts = Counter(item.meal_id for item in payload.items)
    if any(count > 1 for count in counts.values()):
        raise AppError(
            VALIDATION_ERROR, "Each meal can appear only once per order.", 422
        )
    meal_ids = [item.meal_id for item in payload.items]
    meals = {
        meal.id: meal for meal in db.scalars(select(Meal).where(Meal.id.in_(meal_ids)))
    }
    ordered: list[tuple[Meal, int]] = []
    for item in payload.items:
        meal = meals.get(item.meal_id)
        if meal is None:
            raise AppError(INVALID_MEAL, f"Meal {item.meal_id} is not on the menu.", 400)
        ordered.append((meal, item.qty))

    provider_ids = {meal.provider_id for meal, _ in ordered}
    if len(provider_ids) > 1:
        raise AppError(
            MIXED_PROVIDERS, "Your cart can only contain meals from one kitchen.", 400
        )
    provider = db.get(Provider, ordered[0][0].provider_id)
    assert provider is not None
    serves_campus = db.scalar(
        select(ProviderCampus.provider_id).where(
            ProviderCampus.provider_id == provider.id,
            ProviderCampus.campus_id == student.campus_id,
        )
    )
    if serves_campus is None:
        raise AppError(
            PROVIDER_NOT_ON_CAMPUS,
            f"{provider.name} doesn't deliver to your campus.",
            400,
        )
    return provider, ordered


def _compute_bill(ordered: list[tuple[Meal, int]]) -> orders_engine.OrderBill:
    return orders_engine.compute_bill(
        [
            orders_engine.OrderLine(
                meal_id=meal.id, qty=qty, price_paise=meal.price_paise
            )
            for meal, qty in ordered
        ],
        delivery_fee_paise=get_settings().single_delivery_fee_paise,
    )


def preview_order(
    db: Session, student: Student, payload: OrderCreateRequest
) -> OrderPreviewOut:
    provider, ordered = _load_cart(db, student, payload)
    bill = _compute_bill(ordered)
    return OrderPreviewOut(
        provider_id=provider.id,
        provider_name=provider.name,
        items=[
            OrderItemOut(
                order_item_id=None,
                meal_id=meal.id,
                meal_name=meal.name,
                qty=qty,
                price_paise=meal.price_paise,
                line_total_paise=meal.price_paise * qty,
            )
            for meal, qty in ordered
        ],
        subtotal_paise=bill.subtotal_paise,
        delivery_fee_paise=bill.delivery_fee_paise,
        total_paise=bill.total_paise,
    )


def create_order(
    db: Session, student: Student, payload: OrderCreateRequest, now: datetime
) -> OrderOut:
    _provider, ordered = _load_cart(db, student, payload)
    order = Order(
        student_id=student.id,
        source="single",
        status="placed",
        placed_at=now,
        delivered_at=None,
        group_drop_id=None,
    )
    db.add(order)
    db.flush()
    for meal, qty in ordered:
        db.add(
            OrderItem(
                order_id=order.id,
                meal_id=meal.id,
                qty=qty,
                price_paise=meal.price_paise,
            )
        )
    db.commit()
    db.refresh(order)
    return _order_out(db, order)


def list_my_orders(db: Session, student: Student) -> list[OrderOut]:
    orders = db.scalars(
        select(Order)
        .where(Order.student_id == student.id, Order.source == "single")
        .order_by(Order.placed_at.desc(), Order.id.desc())
    ).all()
    return [_order_out(db, order) for order in orders]


def simulate_delivery(
    db: Session, student: Student, order_id: int, now: datetime
) -> OrderOut:
    order = db.get(Order, order_id)
    if order is None or order.student_id != student.id or order.source != "single":
        raise AppError(NOT_FOUND, "Order not found.", 404)
    if order.status == "delivered":
        raise AppError(
            ORDER_ALREADY_DELIVERED, "This order has already been delivered.", 409
        )
    order.status = "delivered"
    order.delivered_at = now
    db.commit()
    db.refresh(order)
    return _order_out(db, order)


def _order_out(db: Session, order: Order) -> OrderOut:
    rows = db.execute(
        select(OrderItem, Meal, Provider)
        .join(Meal, OrderItem.meal_id == Meal.id)
        .join(Provider, Meal.provider_id == Provider.id)
        .where(OrderItem.order_id == order.id)
        .order_by(OrderItem.id)
    ).all()
    assert rows, "Order has no items"
    items = [
        OrderItemOut(
            order_item_id=item.id,
            meal_id=meal.id,
            meal_name=meal.name,
            qty=item.qty,
            price_paise=item.price_paise,
            line_total_paise=item.price_paise * item.qty,
        )
        for item, meal, _provider in rows
    ]
    subtotal = sum(item.line_total_paise for item in items)
    delivery_fee = get_settings().single_delivery_fee_paise
    first_provider = rows[0][2]
    return OrderOut(
        id=order.id,
        source=order.source,
        status=order.status,
        placed_at=order.placed_at,
        delivered_at=order.delivered_at,
        provider_id=first_provider.id,
        provider_name=first_provider.name,
        items=items,
        subtotal_paise=subtotal,
        delivery_fee_paise=delivery_fee,
        total_paise=subtotal + delivery_fee,
    )
