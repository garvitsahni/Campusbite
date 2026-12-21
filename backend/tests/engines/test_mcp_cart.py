"""Unit tests for MCP stub cart pricing and the Builders Club cap (ARCHITECTURE 5.7)."""

from __future__ import annotations

import pytest

from app.config import Settings
from app.engines.mcp_cart import (
    CartLine,
    check_cart_cap,
    compute_cart_pricing,
    coupon_discount_paise,
    item_total_paise,
)

SETTINGS = Settings(
    single_delivery_fee_paise=2000,
    mcp_cart_cap_paise=100000,
    mcp_coupon_code="CAMPUS50",
    mcp_coupon_min_subtotal_paise=19900,
    mcp_coupon_discount_paise=5000,
)


def test_item_total_is_integer_paise_sum_of_lines():
    lines = [
        CartLine(meal_id=1, name="A", price_paise=6000, qty=2),
        CartLine(meal_id=2, name="B", price_paise=8550, qty=1),
    ]
    assert item_total_paise(lines) == 20550
    assert compute_cart_pricing(lines, 2000, None, SETTINGS).to_pay_paise == 22550


def test_empty_cart_and_delivery_charge_validation():
    assert compute_cart_pricing([], 2000, None, SETTINGS).to_pay_paise == 2000
    with pytest.raises(ValueError):
        compute_cart_pricing([], -1, None, SETTINGS)
    with pytest.raises(ValueError):
        item_total_paise([CartLine(meal_id=1, name="A", price_paise=5000, qty=0)])
    with pytest.raises(ValueError):
        item_total_paise([CartLine(meal_id=1, name="A", price_paise=-1, qty=1)])


def test_coupon_requires_minimum_subtotal_and_is_case_insensitive():
    assert coupon_discount_paise(19899, "CAMPUS50", SETTINGS) == 0
    assert coupon_discount_paise(19900, "campuS50", SETTINGS) == 5000
    assert coupon_discount_paise(25000, "OTHER", SETTINGS) == 0
    assert coupon_discount_paise(25000, None, SETTINGS) == 0
    # Discount never exceeds the item total.
    overridden = Settings(
        mcp_coupon_code="CAMPUS50",
        mcp_coupon_min_subtotal_paise=1000,
        mcp_coupon_discount_paise=5000,
    )
    assert coupon_discount_paise(2000, "CAMPUS50", overridden) == 2000


def test_cart_pricing_applies_coupon_and_keeps_coupon_only_when_positive():
    lines = [CartLine(meal_id=1, name="Thali", price_paise=9000, qty=2)]
    discounted = compute_cart_pricing(lines, 2000, "CAMPUS50", SETTINGS)
    assert discounted.item_total_paise == 18000
    assert discounted.coupon_discount_paise == 0
    assert discounted.coupon_code is None
    assert discounted.to_pay_paise == 20000

    lines = [CartLine(meal_id=1, name="Thali", price_paise=9000, qty=3)]
    discounted = compute_cart_pricing(lines, 2000, "CAMPUS50", SETTINGS)
    assert discounted.item_total_paise == 27000
    assert discounted.coupon_discount_paise == 5000
    assert discounted.coupon_code == "CAMPUS50"
    assert discounted.to_pay_paise == 27000 + 2000 - 5000


def test_cart_cap_boundary_and_over_by():
    at_cap = check_cart_cap(100000, settings=SETTINGS)
    assert at_cap.exceeded is False
    assert at_cap.over_by_paise == 0

    over = check_cart_cap(100001, settings=SETTINGS)
    assert over.exceeded is True
    assert over.over_by_paise == 1
    assert over.cap_paise == 100000

    with pytest.raises(ValueError):
        check_cart_cap(-1, settings=SETTINGS)
    with pytest.raises(ValueError):
        check_cart_cap(100, cap_paise=-1, settings=SETTINGS)
