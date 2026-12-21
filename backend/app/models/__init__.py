"""SQLAlchemy 2.x models — docs/ARCHITECTURE.md section 3.

All money is integer paise. All datetimes are naive UTC.
Types are kept PostgreSQL-compatible (no SQLite-only constructs).
"""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Campus(Base):
    __tablename__ = "campuses"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    email_domain: Mapped[str] = mapped_column(String(120), unique=True)
    city: Mapped[str] = mapped_column(String(80))


class Student(Base):
    __tablename__ = "students"

    id: Mapped[int] = mapped_column(primary_key=True)
    campus_id: Mapped[int] = mapped_column(ForeignKey("campuses.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(160), unique=True)
    diet: Mapped[str] = mapped_column(String(10))
    monthly_budget_paise: Mapped[int] = mapped_column(Integer)
    protein_goal_g: Mapped[int | None] = mapped_column(Integer, nullable=True)
    verified_at: Mapped[datetime] = mapped_column(DateTime)

    __table_args__ = (
        CheckConstraint("monthly_budget_paise >= 0", name="ck_student_budget_nonneg"),
    )


class Provider(Base):
    __tablename__ = "providers"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    kind: Mapped[str] = mapped_column(String(20))
    distance_m: Mapped[int] = mapped_column(Integer)
    rating_seed_note: Mapped[str] = mapped_column(String(200), default="")


class ProviderCampus(Base):
    __tablename__ = "provider_campuses"

    provider_id: Mapped[int] = mapped_column(
        ForeignKey("providers.id"), primary_key=True
    )
    campus_id: Mapped[int] = mapped_column(ForeignKey("campuses.id"), primary_key=True)


class Meal(Base):
    __tablename__ = "meals"

    id: Mapped[int] = mapped_column(primary_key=True)
    provider_id: Mapped[int] = mapped_column(ForeignKey("providers.id"))
    name: Mapped[str] = mapped_column(String(120))
    slot: Mapped[str] = mapped_column(String(12))
    diet: Mapped[str] = mapped_column(String(10))
    price_paise: Mapped[int] = mapped_column(Integer)
    calories: Mapped[int] = mapped_column(Integer)
    protein_g: Mapped[int | None] = mapped_column(Integer, nullable=True)
    carbs_g: Mapped[int] = mapped_column(Integer)
    fat_g: Mapped[int] = mapped_column(Integer)
    nutrition_source: Mapped[str] = mapped_column(String(10))
    image_url: Mapped[str | None] = mapped_column(String(255), nullable=True)

    __table_args__ = (
        CheckConstraint("price_paise >= 0", name="ck_meal_price_nonneg"),
        CheckConstraint("calories >= 0", name="ck_meal_calories_nonneg"),
        Index("ix_meals_provider_id", "provider_id"),
    )


class Plan(Base):
    __tablename__ = "plans"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    term_days: Mapped[int] = mapped_column(Integer, unique=True)
    discount_bps: Mapped[int] = mapped_column(Integer)

    __table_args__ = (
        CheckConstraint("discount_bps >= 0 AND discount_bps <= 10000", name="ck_plan_bps"),
    )


class Subscription(Base):
    __tablename__ = "subscriptions"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id"), index=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("plans.id"))
    start_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(10))
    wallet_credit_paise: Mapped[int] = mapped_column(Integer, default=0)

    __table_args__ = (
        CheckConstraint("wallet_credit_paise >= 0", name="ck_sub_wallet_nonneg"),
    )


class SubscriptionItem(Base):
    __tablename__ = "subscription_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    subscription_id: Mapped[int] = mapped_column(
        ForeignKey("subscriptions.id"), index=True
    )
    meal_id: Mapped[int] = mapped_column(ForeignKey("meals.id"))
    weekday: Mapped[int] = mapped_column(Integer)

    __table_args__ = (
        CheckConstraint("weekday >= 0 AND weekday <= 6", name="ck_sub_item_weekday"),
    )


class MealInstance(Base):
    __tablename__ = "meal_instances"

    id: Mapped[int] = mapped_column(primary_key=True)
    subscription_item_id: Mapped[int] = mapped_column(
        ForeignKey("subscription_items.id"), index=True
    )
    date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(12))
    skipped_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    credit_paise: Mapped[int] = mapped_column(Integer, default=0)

    __table_args__ = (
        CheckConstraint("credit_paise >= 0", name="ck_instance_credit_nonneg"),
        Index("ix_meal_instances_date_status", "date", "status"),
    )


class PauseGrant(Base):
    """Each granted pause, so the monthly pause limit can be counted cumulatively."""

    __tablename__ = "pause_grants"

    id: Mapped[int] = mapped_column(primary_key=True)
    subscription_id: Mapped[int] = mapped_column(
        ForeignKey("subscriptions.id"), index=True
    )
    start_date: Mapped[date] = mapped_column(Date)
    days: Mapped[int] = mapped_column(Integer)
    granted_at: Mapped[datetime] = mapped_column(DateTime)

    __table_args__ = (
        CheckConstraint("days > 0", name="ck_pause_grant_days"),
    )


class PickupPoint(Base):
    __tablename__ = "pickup_points"

    id: Mapped[int] = mapped_column(primary_key=True)
    campus_id: Mapped[int] = mapped_column(ForeignKey("campuses.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))


class GroupDrop(Base):
    __tablename__ = "group_drops"

    id: Mapped[int] = mapped_column(primary_key=True)
    provider_id: Mapped[int] = mapped_column(ForeignKey("providers.id"))
    pickup_point_id: Mapped[int] = mapped_column(ForeignKey("pickup_points.id"))
    host_student_id: Mapped[int | None] = mapped_column(
        ForeignKey("students.id"), nullable=True, index=True
    )
    window_start: Mapped[datetime] = mapped_column(DateTime)
    window_end: Mapped[datetime] = mapped_column(DateTime)
    cutoff_at: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(String(12))


class DropParticipant(Base):
    __tablename__ = "drop_participants"

    id: Mapped[int] = mapped_column(primary_key=True)
    drop_id: Mapped[int] = mapped_column(ForeignKey("group_drops.id"))
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id"))
    joined_at: Mapped[datetime] = mapped_column(DateTime)

    __table_args__ = (
        UniqueConstraint("drop_id", "student_id", name="uq_drop_participant"),
        Index("ix_drop_participants_drop_id", "drop_id"),
    )


class DropItem(Base):
    __tablename__ = "drop_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    participant_id: Mapped[int] = mapped_column(
        ForeignKey("drop_participants.id"), index=True
    )
    meal_id: Mapped[int] = mapped_column(ForeignKey("meals.id"))
    qty: Mapped[int] = mapped_column(Integer)

    __table_args__ = (CheckConstraint("qty > 0", name="ck_drop_item_qty"),)


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id"), index=True)
    source: Mapped[str] = mapped_column(String(12))
    status: Mapped[str] = mapped_column(String(12))
    placed_at: Mapped[datetime] = mapped_column(DateTime)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    group_drop_id: Mapped[int | None] = mapped_column(
        ForeignKey("group_drops.id"), nullable=True, index=True
    )

    __table_args__ = (Index("ix_orders_placed_at", "placed_at"),)


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    meal_id: Mapped[int] = mapped_column(ForeignKey("meals.id"))
    qty: Mapped[int] = mapped_column(Integer)
    price_paise: Mapped[int] = mapped_column(Integer)

    __table_args__ = (
        CheckConstraint("qty > 0", name="ck_order_item_qty"),
        CheckConstraint("price_paise >= 0", name="ck_order_item_price_nonneg"),
    )


class Review(Base):
    __tablename__ = "reviews"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id"), index=True)
    order_item_id: Mapped[int] = mapped_column(
        ForeignKey("order_items.id"), unique=True
    )
    meal_id: Mapped[int] = mapped_column(ForeignKey("meals.id"))
    taste: Mapped[int] = mapped_column(Integer)
    portion: Mapped[int] = mapped_column(Integer)
    value: Mapped[int] = mapped_column(Integer)
    text: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(18))
    created_at: Mapped[datetime] = mapped_column(DateTime)

    __table_args__ = (
        CheckConstraint("taste BETWEEN 1 AND 5", name="ck_review_taste"),
        CheckConstraint("portion BETWEEN 1 AND 5", name="ck_review_portion"),
        CheckConstraint("value BETWEEN 1 AND 5", name="ck_review_value"),
        Index("ix_reviews_meal_id_status", "meal_id", "status"),
    )


class ReviewReport(Base):
    __tablename__ = "review_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    review_id: Mapped[int] = mapped_column(ForeignKey("reviews.id"), index=True)
    reason: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime)


class McpCart(Base):
    """Stub Swiggy Food cart (one per student) behind the MCP adapter."""

    __tablename__ = "mcp_carts"

    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id"), primary_key=True
    )
    restaurant_id: Mapped[int] = mapped_column(ForeignKey("providers.id"))
    restaurant_name: Mapped[str] = mapped_column(String(120))
    items_json: Mapped[str] = mapped_column(Text, default="[]")
    coupon_code: Mapped[str | None] = mapped_column(String(40), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime)


class McpActivity(Base):
    """Recorded MCP tool calls shown in the Drops activity drawer."""

    __tablename__ = "mcp_activity"

    id: Mapped[int] = mapped_column(primary_key=True)
    tool_name: Mapped[str] = mapped_column(String(64))
    arguments_json: Mapped[str] = mapped_column(Text, default="{}")
    result_summary: Mapped[str] = mapped_column(String(255))
    duration_ms: Mapped[int] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(10), default="stub")
    simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime)

    __table_args__ = (
        Index("ix_mcp_activity_created_at", "created_at"),
        CheckConstraint("duration_ms >= 0", name="ck_mcp_activity_duration"),
    )


class Session(Base):
    __tablename__ = "sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime)

    __table_args__ = (Index("ix_sessions_token_hash", "token_hash"),)
