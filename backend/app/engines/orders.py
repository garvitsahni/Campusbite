"""Single-meal cart bill: a pure deterministic money verdict (ARCHITECTURE 5.6).

The browser never computes a cart total. It sends meal ids and quantities; the
service loads current menu prices and asks this function for the bill.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class OrderLine:
    meal_id: int
    qty: int
    price_paise: int


@dataclass(frozen=True)
class OrderBill:
    subtotal_paise: int
    delivery_fee_paise: int
    total_paise: int


def compute_bill(lines: list[OrderLine], delivery_fee_paise: int) -> OrderBill:
    """Subtotal = Σ(unit price × qty); total = subtotal + flat campus delivery fee."""
    if delivery_fee_paise < 0:
        raise ValueError("delivery_fee_paise must be non-negative")
    subtotal = sum(line.price_paise * line.qty for line in lines)
    return OrderBill(
        subtotal_paise=subtotal,
        delivery_fee_paise=delivery_fee_paise,
        total_paise=subtotal + delivery_fee_paise,
    )
