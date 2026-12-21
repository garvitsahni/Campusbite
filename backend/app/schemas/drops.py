from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.mcp import McpTrackedOrderOut


class TierOut(BaseModel):
    min_participants: int
    discount_paise: int


class DropProgressOut(BaseModel):
    current_tier_paise: int
    next_tier_paise: int | None
    participants_needed: int


class DropViewerItemOut(BaseModel):
    meal_id: int
    meal_name: str
    qty: int
    price_paise: int


class BillLineOut(BaseModel):
    participant_id: int
    subtotal_paise: int
    discount_paise: int
    delivery_fee_share_paise: int
    payable_paise: int


class DropCapOut(BaseModel):
    cap_paise: int
    exceeded: bool
    over_by_paise: int
    warning: str | None = None


class SharedCartLineOut(BaseModel):
    meal_id: int
    meal_name: str
    qty: int
    price_paise: int
    subtotal_paise: int
    diet: str


class SharedCartOut(BaseModel):
    items: list[SharedCartLineOut]
    item_count: int
    item_total_paise: int
    total_payable_paise: int
    cap: DropCapOut


class DropSplitLineOut(BaseModel):
    participant_id: int
    student_id: int
    student_name: str
    is_host: bool
    items: list[DropViewerItemOut]
    subtotal_paise: int
    discount_paise: int
    delivery_fee_share_paise: int
    payable_paise: int


class DropBillOut(BaseModel):
    participants_count: int
    item_total_paise: int
    discount_total_paise: int
    delivery_fee_paise: int
    total_payable_paise: int
    cap: DropCapOut
    lines: list[DropSplitLineOut]


class DropViewerOut(BaseModel):
    participant_id: int
    order_id: int | None
    joined_at: datetime
    items: list[DropViewerItemOut]
    bill: BillLineOut
    order_status: str | None
    delivered_at: datetime | None


class DropOut(BaseModel):
    id: int
    provider_id: int
    provider_name: str
    host_student_id: int | None = None
    host_name: str | None = None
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
    delivery_fee_paise: int
    joinable: bool
    join_block_reason: str | None
    join_block_message: str | None
    shared_cart: SharedCartOut
    bill: DropBillOut
    viewer: DropViewerOut | None = None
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


class DropJoinPreviewOut(BaseModel):
    drop_id: int
    allowed: bool
    reason: str
    message: str
    subtotal_paise: int
    discount_paise: int
    delivery_fee_share_paise: int
    delivery_fee_paise: int
    payable_paise: int
    wallet_total_before_paise: int
    wallet_applied_paise: int
    payable_after_wallet_paise: int
    wallet_total_after_paise: int
    participants_after_join: int
    progress_after_join: DropProgressOut
    tiers: list[TierOut]
    simulated: bool = True


class DropJoinOut(BaseModel):
    participant_id: int
    order_id: int
    bill: BillLineOut
    wallet_applied_paise: int
    payable_after_wallet_paise: int
    drop: DropOut
    simulated: bool = True


class DropTrackingOut(BaseModel):
    drop_id: int
    drop_status: str
    provider_name: str
    pickup_point_name: str
    window_start: datetime
    window_end: datetime
    orders: list[McpTrackedOrderOut]
    status_message: str | None = None
    source: str = "stub"
    simulated: bool = True
    duration_ms: int = 0
