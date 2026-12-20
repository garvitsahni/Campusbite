from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.catalog import RatingOut


class ReviewCreateRequest(BaseModel):
    order_item_id: int
    taste: int = Field(ge=1, le=5)
    portion: int = Field(ge=1, le=5)
    value: int = Field(ge=1, le=5)
    text: str | None = Field(default=None, max_length=1000)


class ReviewCreatedOut(BaseModel):
    review_id: int
    status: str
    published: bool
    needs_report: bool
    message: str


class ReviewOut(BaseModel):
    id: int
    meal_id: int
    meal_name: str
    provider_id: int
    provider_name: str
    student_name: str
    taste: int
    portion: int
    value: int
    overall: float
    text: str | None
    created_at: datetime


class ReviewListOut(BaseModel):
    provider_rating: RatingOut | None = None
    reviews: list[ReviewOut]


class ReviewCandidateOut(BaseModel):
    order_item_id: int
    meal_id: int
    meal_name: str
    provider_id: int
    provider_name: str
    delivered_at: datetime
    order_source: str
    eligible: bool
    reason: str
    already_reviewed: bool
    review_status: str | None = None


class ReviewCandidatesOut(BaseModel):
    review_window_hours: int
    candidates: list[ReviewCandidateOut]
