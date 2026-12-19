from __future__ import annotations

from datetime import date, datetime
from typing import Annotated

from pydantic import BaseModel, Field

Weekday = Annotated[int, Field(ge=0, le=6)]


class QuoteItemIn(BaseModel):
    meal_id: int
    weekdays: list[Weekday] = Field(min_length=1)


class QuoteRequest(BaseModel):
    term_days: int
    start_date: date
    items: list[QuoteItemIn] = Field(min_length=1)


class QuoteLineOut(BaseModel):
    meal_id: int
    name: str
    price_paise: int
    occurrences: int
    gross_paise: int


class QuoteOut(BaseModel):
    term_days: int
    start_date: date
    end_date: date
    discount_bps: int
    gross_paise: int
    discount_paise: int
    net_paise: int
    lines: list[QuoteLineOut]


class SubscriptionItemOut(BaseModel):
    id: int
    meal_id: int
    meal_name: str
    slot: str
    weekday: int
    price_paise: int


class MealInstanceOut(BaseModel):
    id: int
    subscription_item_id: int
    date: date
    slot: str
    meal_id: int
    meal_name: str
    provider_name: str
    status: str
    skipped_at: datetime | None
    credit_paise: int


class SubscriptionOut(BaseModel):
    id: int
    status: str
    term_days: int
    discount_bps: int
    start_date: date
    end_date: date
    wallet_credit_paise: int
    gross_paise: int
    discount_paise: int
    net_paise: int


class SubscriptionCreateOut(SubscriptionOut):
    wallet_applied_paise: int
    payable_paise: int


class SubscriptionMeItem(SubscriptionOut):
    items: list[SubscriptionItemOut]
    instances: list[MealInstanceOut]


class SubscriptionsMeOut(BaseModel):
    student_id: int
    wallet_credit_paise: int
    subscriptions: list[SubscriptionMeItem]


class SkipOut(BaseModel):
    instance_id: int
    status: str
    credit_paise: int
    wallet_credit_paise: int


class SkipPreviewOut(BaseModel):
    instance_id: int
    allowed: bool
    reason: str
    meal_name: str
    meal_date: date
    slot: str
    provider_name: str
    credit_paise: int
    wallet_total_before_paise: int
    wallet_total_after_paise: int


class PauseRequest(BaseModel):
    start_date: date
    days: int = Field(ge=1)


class PauseOut(BaseModel):
    subscription_id: int
    days_requested: int
    days_used_this_month: int
    meals_paused: int
    credit_paise: int
    wallet_credit_paise: int


class PausePreviewOut(BaseModel):
    subscription_id: int
    allowed: bool
    reason: str
    start_date: date
    end_date: date
    days_requested: int
    days_used_this_month: int
    days_after_this_month: int
    days_remaining_this_month: int
    max_pause_days_per_month: int
    meals_paused: int
    credit_paise: int
    wallet_total_before_paise: int
    wallet_total_after_paise: int
