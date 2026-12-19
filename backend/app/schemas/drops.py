from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class TierOut(BaseModel):
    min_participants: int
    discount_paise: int


class DropProgressOut(BaseModel):
    current_tier_paise: int
    next_tier_paise: int | None
    participants_needed: int


class DropOut(BaseModel):
    id: int
    provider_id: int
    provider_name: str
    pickup_point_id: int
    pickup_point_name: str
    campus_id: int
    window_start: datetime
    window_end: datetime
    cutoff_at: datetime
    status: str
    participants_count: int
    progress: DropProgressOut
    tiers: list[TierOut]
    simulated: bool = True


class DropCreateRequest(BaseModel):
    provider_id: int
    pickup_point_id: int
    window_start: datetime
    window_end: datetime
    cutoff_at: datetime


class JoinItemIn(BaseModel):
    meal_id: int
    qty: int = Field(ge=1, le=10)


class DropJoinRequest(BaseModel):
    items: list[JoinItemIn] = Field(min_length=1)


class BillLineOut(BaseModel):
    participant_id: int
    subtotal_paise: int
    discount_paise: int
    delivery_fee_share_paise: int
    payable_paise: int


class DropJoinOut(BaseModel):
    participant_id: int
    order_id: int
    bill: BillLineOut
    wallet_applied_paise: int
    payable_after_wallet_paise: int
    drop: DropOut
    simulated: bool = True
