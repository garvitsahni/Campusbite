"""Pydantic contracts for the ops dashboard (ARCHITECTURE Phase 7 contract)."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class OpsOrdersPoint(BaseModel):
    date: date
    orders: int
    delivered: int
    skipped: int
    missed: int


class OpsProviderRating(BaseModel):
    provider_id: int
    provider_name: str
    rating: float | None
    review_count: int


class OpsTotals(BaseModel):
    students: int
    providers: int
    subscriptions: int
    orders: int
    meal_instances: int


class OpsPilotMetricOut(BaseModel):
    key: str
    label: str
    value: float | int
    unit: str
    format: Literal["decimal", "percent", "paise"]
    counts: dict[str, int]
    formula: str
    simulated: bool = True


class OpsPilotOut(BaseModel):
    simulated: bool = True
    metrics: list[OpsPilotMetricOut]


class OpsMetrics(BaseModel):
    orders_per_day: list[OpsOrdersPoint]
    subscription_utilization_pct: float
    skip_rate_pct: float
    average_rating_by_provider: list[OpsProviderRating]
    drop_fill_rate_pct: float
    held_reviews_count: int
    totals: OpsTotals
    pilot: OpsPilotOut


class OpsHeldReviewOut(BaseModel):
    review_id: int
    meal_id: int
    meal_name: str
    provider_id: int
    provider_name: str
    student_name: str
    taste: int
    portion: int
    value: int
    text: str | None
    created_at: datetime
    report_reason: str | None
    reported_at: datetime | None
