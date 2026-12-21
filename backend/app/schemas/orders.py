from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class OrderItemIn(BaseModel):
    meal_id: int
    qty: int = Field(ge=1, le=10)


class OrderCreateRequest(BaseModel):
    items: list[OrderItemIn] = Field(min_length=1, max_length=20)


class OrderItemOut(BaseModel):
    order_item_id: int | None = None
    meal_id: int
    meal_name: str
    qty: int
    price_paise: int
    line_total_paise: int


class OrderPreviewOut(BaseModel):
    provider_id: int
    provider_name: str
    items: list[OrderItemOut]
    subtotal_paise: int
    delivery_fee_paise: int
    total_paise: int
    simulated: bool = True


class OrderOut(BaseModel):
    id: int
    source: str
    status: str
    placed_at: datetime
    delivered_at: datetime | None
    provider_id: int
    provider_name: str
    items: list[OrderItemOut]
    subtotal_paise: int
    delivery_fee_paise: int
    total_paise: int
    simulated: bool = True
