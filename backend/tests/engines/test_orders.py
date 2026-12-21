"""Unit tests for the deterministic single-order cart bill (ARCHITECTURE 5.6)."""

from __future__ import annotations

import pytest

from app.engines import orders as orders_engine


def test_bill_sums_line_totals_and_adds_delivery_fee():
    bill = orders_engine.compute_bill(
        [
            orders_engine.OrderLine(meal_id=1, qty=2, price_paise=6000),
            orders_engine.OrderLine(meal_id=2, qty=1, price_paise=9500),
        ],
        delivery_fee_paise=2000,
    )
    assert bill.subtotal_paise == 21500
    assert bill.delivery_fee_paise == 2000
    assert bill.total_paise == 23500


def test_bill_keeps_integer_paise_exactly():
    bill = orders_engine.compute_bill(
        [orders_engine.OrderLine(meal_id=3, qty=3, price_paise=3333)],
        delivery_fee_paise=0,
    )
    assert bill.subtotal_paise == 9999
    assert bill.delivery_fee_paise == 0
    assert bill.total_paise == 9999


def test_bill_is_deterministic_regardless_of_line_order():
    lines = [
        orders_engine.OrderLine(meal_id=1, qty=1, price_paise=4500),
        orders_engine.OrderLine(meal_id=2, qty=4, price_paise=2500),
    ]
    assert orders_engine.compute_bill(lines, 2000) == orders_engine.compute_bill(
        list(reversed(lines)), 2000
    )


def test_bill_rejects_negative_delivery_fee():
    with pytest.raises(ValueError):
        orders_engine.compute_bill(
            [orders_engine.OrderLine(meal_id=1, qty=1, price_paise=4500)],
            delivery_fee_paise=-1,
        )
