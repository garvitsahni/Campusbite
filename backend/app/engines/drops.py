"""Group-drop rules — ARCHITECTURE 5.3. Pure logic: no DB, no network, no FastAPI."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime

from app.config import Settings, get_settings
from app.engines import mcp_cart

DROP_CLOSED = "DROP_CLOSED"
SHARED_CART_CAP_WARNING = (
    "Shared cart total exceeds the Builders Club order cap. "
    "You can still continue in this prototype."
)


@dataclass(frozen=True)
class TierProgress:
    current_tier_paise: int
    next_tier_paise: int | None
    participants_needed: int


def tier_discount_paise(participants: int, settings: Settings | None = None) -> int:
    s = settings or get_settings()
    discount = 0
    for min_participants, discount_paise in sorted(s.drop_tiers):
        if participants >= min_participants:
            discount = discount_paise
    return discount


def progress(participants: int, settings: Settings | None = None) -> TierProgress:
    s = settings or get_settings()
    current = tier_discount_paise(participants, s)
    for min_participants, discount_paise in sorted(s.drop_tiers):
        if participants < min_participants:
            return TierProgress(
                current_tier_paise=current,
                next_tier_paise=discount_paise,
                participants_needed=min_participants - participants,
            )
    return TierProgress(
        current_tier_paise=current, next_tier_paise=None, participants_needed=0
    )


def join_block_reason(status: str, cutoff_at: datetime, now: datetime) -> str | None:
    """None when joining is allowed, otherwise the error code."""
    if status != "open" or now > cutoff_at:
        return DROP_CLOSED
    return None


def fee_split(total_fee_paise: int, join_order: Sequence[int]) -> dict[int, int]:
    """Split the fee equally; remainder paise go to the earliest joiners."""
    n = len(join_order)
    if n == 0:
        return {}
    base, remainder = divmod(total_fee_paise, n)
    return {
        participant_id: base + (1 if index < remainder else 0)
        for index, participant_id in enumerate(join_order)
    }


@dataclass(frozen=True)
class BillParticipant:
    participant_id: int
    subtotal_paise: int


@dataclass(frozen=True)
class DropBillLine:
    participant_id: int
    subtotal_paise: int
    discount_paise: int
    delivery_fee_share_paise: int
    payable_paise: int


def compute_bill(
    participants: Sequence[BillParticipant], settings: Settings | None = None
) -> list[DropBillLine]:
    """Per-participant bill. `participants` must be in join order (earliest first)."""
    s = settings or get_settings()
    tier_discount = tier_discount_paise(len(participants), s)
    fees = fee_split(
        s.drop_delivery_fee_paise, [p.participant_id for p in participants]
    )
    lines: list[DropBillLine] = []
    for p in participants:
        discount = min(tier_discount, p.subtotal_paise)
        fee = fees[p.participant_id]
        lines.append(
            DropBillLine(
                participant_id=p.participant_id,
                subtotal_paise=p.subtotal_paise,
                discount_paise=discount,
                delivery_fee_share_paise=fee,
                payable_paise=p.subtotal_paise - discount + fee,
            )
        )
    return lines


@dataclass(frozen=True)
class SharedCartBill:
    item_total_paise: int
    discount_total_paise: int
    delivery_fee_paise: int
    total_payable_paise: int
    cap: "mcp_cart.CapCheck"


def shared_cart_bill(
    lines: Sequence[DropBillLine], settings: Settings | None = None
) -> SharedCartBill:
    """Aggregate the shared drop cart and apply the Builders Club cap rule.

    The cap applies to the total the group would pay (items minus unlocked
    discounts plus the delivery fee). Exceeding it is a warning only.
    """
    s = settings or get_settings()
    item_total = sum(line.subtotal_paise for line in lines)
    discount_total = sum(line.discount_paise for line in lines)
    delivery_total = sum(line.delivery_fee_share_paise for line in lines)
    total_payable = sum(line.payable_paise for line in lines)
    cap = mcp_cart.check_cart_cap(total_payable, settings=s)
    return SharedCartBill(
        item_total_paise=item_total,
        discount_total_paise=discount_total,
        delivery_fee_paise=delivery_total,
        total_payable_paise=total_payable,
        cap=cap,
    )
