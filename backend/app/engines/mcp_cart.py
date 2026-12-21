"""Stub MCP cart pricing and Builders Club cap rules — pure deterministic logic.

All money is integer paise. No DB, no network, no FastAPI imports.
The MCP adapter (app/mcp/) is the only caller; the live Swiggy MCP cart will
replace these stub calculations behind the same interface.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from app.config import Settings, get_settings


@dataclass(frozen=True)
class CartLine:
    meal_id: int
    name: str
    price_paise: int
    qty: int


@dataclass(frozen=True)
class CartPricing:
    item_total_paise: int
    delivery_charge_paise: int
    coupon_code: str | None
    coupon_discount_paise: int
    to_pay_paise: int


@dataclass(frozen=True)
class CapCheck:
    subtotal_paise: int
    cap_paise: int
    exceeded: bool
    over_by_paise: int


def item_total_paise(lines: Sequence[CartLine]) -> int:
    total = 0
    for line in lines:
        if line.price_paise < 0:
            raise ValueError("price_paise cannot be negative")
        if line.qty < 1:
            raise ValueError("qty must be at least 1")
        total += line.price_paise * line.qty
    return total


def coupon_discount_paise(
    item_total: int, coupon_code: str | None, settings: Settings | None = None
) -> int:
    """Flat stub coupon; unknown/blank codes or subtotal below minimum -> 0."""
    if not coupon_code:
        return 0
    s = settings or get_settings()
    if coupon_code.strip().upper() != s.mcp_coupon_code.strip().upper():
        return 0
    if item_total < s.mcp_coupon_min_subtotal_paise:
        return 0
    return min(s.mcp_coupon_discount_paise, item_total)


def compute_cart_pricing(
    lines: Sequence[CartLine],
    delivery_charge_paise: int,
    coupon_code: str | None = None,
    settings: Settings | None = None,
) -> CartPricing:
    if delivery_charge_paise < 0:
        raise ValueError("delivery_charge_paise cannot be negative")
    total = item_total_paise(lines)
    discount = coupon_discount_paise(total, coupon_code, settings)
    return CartPricing(
        item_total_paise=total,
        delivery_charge_paise=delivery_charge_paise,
        coupon_code=coupon_code if discount > 0 else None,
        coupon_discount_paise=discount,
        to_pay_paise=total + delivery_charge_paise - discount,
    )


def check_cart_cap(
    subtotal_paise: int,
    cap_paise: int | None = None,
    settings: Settings | None = None,
) -> CapCheck:
    """Builders Club order cap: strictly above the cap is a warning condition."""
    if subtotal_paise < 0:
        raise ValueError("subtotal_paise cannot be negative")
    s = settings or get_settings()
    cap = s.mcp_cart_cap_paise if cap_paise is None else cap_paise
    if cap < 0:
        raise ValueError("cap_paise cannot be negative")
    over_by = max(0, subtotal_paise - cap)
    return CapCheck(
        subtotal_paise=subtotal_paise,
        cap_paise=cap,
        exceeded=over_by > 0,
        over_by_paise=over_by,
    )
