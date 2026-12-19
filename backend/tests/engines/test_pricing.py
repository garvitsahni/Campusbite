from datetime import date

import pytest

from app.engines.pricing import (
    PlanTerms,
    PricedMeal,
    discount_for,
    per_meal_paid,
    plan_for_term,
    quote,
    weekday_occurrences,
)


@pytest.mark.parametrize(
    "gross,bps,expected",
    [
        (9999, 500, 499),  # floor(499.95)
        (10000, 500, 500),
        (185000, 500, 9250),
        (185000, 1000, 18500),
        (12345, 1000, 1234),  # floor(1234.5)
        (19, 500, 0),  # floor(0.95)
        (1, 1000, 0),
        (0, 1000, 0),
    ],
)
def test_discount_for_floors(gross, bps, expected):
    assert discount_for(gross, bps) == expected


@pytest.mark.parametrize(
    "price,bps,expected",
    [
        (9000, 1000, 8100),
        (9500, 1000, 8550),
        (4000, 500, 3800),
        (9999, 500, 9500),
        (1, 1000, 1),
    ],
)
def test_per_meal_paid(price, bps, expected):
    assert per_meal_paid(price, bps) == expected


def test_plan_for_term_defaults_from_config():
    assert plan_for_term(7) == PlanTerms(term_days=7, discount_bps=500)
    assert plan_for_term(28) == PlanTerms(term_days=28, discount_bps=1000)


def test_plan_for_term_rejects_unknown_term():
    with pytest.raises(ValueError):
        plan_for_term(14)


@pytest.mark.parametrize(
    "term,discount_inr_expected,net_expected",
    [(7, 9250, 175750), (28, 18500, 166500)],
)
def test_quote_both_plans(term, discount_inr_expected, net_expected):
    meals = [PricedMeal(meal_id=1, price_paise=9000, occurrences=10), PricedMeal(meal_id=2, price_paise=9500, occurrences=10)]
    plan = plan_for_term(term)
    result = quote(meals, plan)
    assert result.gross_paise == 185000
    assert result.discount_bps == plan.discount_bps
    assert result.discount_paise == discount_inr_expected
    assert result.net_paise == net_expected
    assert result.net_paise == result.gross_paise - result.discount_paise
    assert [line.gross_paise for line in result.lines] == [90000, 95000]
    assert [line.meal_id for line in result.lines] == [1, 2]


def test_quote_empty_plan():
    result = quote([], plan_for_term(7))
    assert result.gross_paise == 0
    assert result.discount_paise == 0
    assert result.net_paise == 0
    assert result.lines == ()


def test_weekday_occurrences_one_week():
    monday = date(2026, 12, 14)
    assert weekday_occurrences(monday, 7) == {day: 1 for day in range(7)}


def test_weekday_occurrences_four_weeks():
    monday = date(2026, 12, 14)
    assert weekday_occurrences(monday, 28) == {day: 4 for day in range(7)}


def test_weekday_occurrences_ten_days_from_wednesday():
    wednesday = date(2026, 12, 16)
    assert weekday_occurrences(wednesday, 10) == {
        0: 1,
        1: 1,
        2: 2,
        3: 2,
        4: 2,
        5: 1,
        6: 1,
    }
