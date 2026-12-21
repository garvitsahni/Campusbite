"""Deterministic group-plan engine tests (PRD F12)."""

from __future__ import annotations

from app.config import Settings
from app.engines.group_plan import (
    GroupCandidate,
    GroupFilters,
    suggest_group_plan,
)


def candidate(
    meal_id: int,
    price_paise: int,
    is_veg: bool,
    *,
    name: str | None = None,
    restaurant_id: int = 1,
    restaurant_name: str = "Maa Ka Tiffin Co.",
) -> GroupCandidate:
    return GroupCandidate(
        meal_id=meal_id,
        name=name or f"Dish {meal_id}",
        price_paise=price_paise,
        is_veg=is_veg,
        restaurant_id=restaurant_id,
        restaurant_name=restaurant_name,
    )


def test_group_plan_picks_cheapest_veg_and_nonveg_and_splits_bill():
    candidates = [
        candidate(1, 9000, True, name="Dal Tadka Thali"),
        candidate(2, 8000, True, name="Rajma Chawal Bowl"),
        candidate(3, 14000, False, name="Chicken Rice Bowl"),
        candidate(4, 12000, False, name="Chicken Seekh Roll"),
        candidate(5, 15000, False, name="Mystery Meat Combo"),
    ]
    result = suggest_group_plan(
        candidates,
        GroupFilters(party_size=4, veg_count=2, max_per_person_paise=15000),
    )
    assert result.feasible is True
    assert result.restaurant_id == 1
    assert [(s.meal_id, s.quantity) for s in result.suggestions] == [(2, 2), (4, 2)]
    assert result.item_total_paise == 2 * 8000 + 2 * 12000
    # 4 participants unlock the 1000 paise tier discount per participant and
    # split the 3000 paise delivery fee evenly.
    assert result.discount_total_paise == 4000
    assert result.delivery_fee_paise == 3000
    assert result.total_payable_paise == 40000 - 4000 + 3000
    assert result.per_person_paise == 12000 - 1000 + 750 == 11750


def test_group_plan_prefers_nonveg_fillers_when_requested_count_is_zero():
    candidates = [
        candidate(1, 5000, True),
        candidate(2, 9000, False),
        candidate(3, 8000, False),
    ]
    result = suggest_group_plan(
        candidates, GroupFilters(party_size=3, veg_count=0)
    )
    assert result.feasible
    assert [(s.meal_id, s.quantity) for s in result.suggestions] == [(3, 3)]
    assert result.item_total_paise == 3 * 8000
    assert result.discount_total_paise == 3000
    assert result.total_payable_paise == 3 * 8000 - 3000 + 3000


def test_group_plan_all_veg_repeats_cheapest_veg():
    candidates = [
        candidate(1, 6000, True),
        candidate(2, 5000, True),
        candidate(3, 7000, False),
    ]
    result = suggest_group_plan(
        candidates, GroupFilters(party_size=4, veg_count=4)
    )
    assert result.feasible
    assert [(s.meal_id, s.quantity) for s in result.suggestions] == [(2, 4)]
    assert result.item_total_paise == 20000


def test_group_plan_falls_back_to_veg_fillers_when_no_nonveg_fits_budget():
    candidates = [
        candidate(1, 6000, True, name="Veg Thali"),
        candidate(2, 16000, False, name="Butter Chicken Thali"),
    ]
    result = suggest_group_plan(
        candidates,
        GroupFilters(party_size=4, veg_count=1, max_per_person_paise=7000),
    )
    assert result.feasible
    # Non-veg is over the per-person cap, so the remaining three slots use veg.
    assert [(s.meal_id, s.quantity) for s in result.suggestions] == [(1, 4)]
    assert result.per_person_paise == 6000 - 1000 + 750 == 5750


def test_group_plan_cap_includes_delivery_fee_and_discount():
    candidates = [candidate(1, 8000, True)]
    # Single participant: no tier discount; 8000 + 3000 delivery = 11000.
    assert (
        suggest_group_plan(
            candidates,
            GroupFilters(party_size=1, veg_count=1, max_per_person_paise=9000),
        ).feasible
        is False
    )
    feasible = suggest_group_plan(
        candidates,
        GroupFilters(party_size=1, veg_count=1, max_per_person_paise=11000),
    )
    assert feasible.feasible is True
    assert feasible.per_person_paise == 11000


def test_group_plan_infeasible_when_veg_required_but_no_veg_dishes():
    candidates = [candidate(1, 8000, False)]
    result = suggest_group_plan(
        candidates, GroupFilters(party_size=4, veg_count=1)
    )
    assert result.feasible is False
    assert result.suggestions == ()
    assert result.total_payable_paise == 0


def test_group_plan_chooses_cheapest_single_restaurant_and_deterministic_tie():
    candidates = [
        candidate(1, 8000, True, restaurant_id=2, restaurant_name="Kitchen B"),
        candidate(2, 12000, False, restaurant_id=2, restaurant_name="Kitchen B"),
        candidate(3, 8000, True, restaurant_id=1, restaurant_name="Kitchen A"),
        candidate(4, 11000, False, restaurant_id=1, restaurant_name="Kitchen A"),
    ]
    result = suggest_group_plan(
        candidates,
        GroupFilters(party_size=2, veg_count=1, max_per_person_paise=20000),
    )
    assert result.restaurant_id == 1
    assert result.restaurant_name == "Kitchen A"
    assert [(s.meal_id, s.quantity) for s in result.suggestions] == [(3, 1), (4, 1)]

    tie = suggest_group_plan(
        [
            candidate(1, 8000, True, restaurant_id=2),
            candidate(2, 8000, True, restaurant_id=1),
        ],
        GroupFilters(party_size=2, veg_count=2),
    )
    assert tie.restaurant_id == 1


def test_group_plan_empty_candidates_and_invalid_filters():
    empty = suggest_group_plan([], GroupFilters(party_size=4, veg_count=2))
    assert empty.feasible is False
    assert empty.suggestions == ()

    bad = suggest_group_plan(
        [candidate(1, 8000, True)],
        GroupFilters(party_size=2, veg_count=3),
    )
    assert bad.feasible is False


def test_group_plan_respects_custom_settings_tiers_and_fee():
    settings = Settings(drop_tiers=((2, 500),), drop_delivery_fee_paise=1000)
    result = suggest_group_plan(
        [candidate(1, 8000, True), candidate(2, 10000, False)],
        GroupFilters(party_size=2, veg_count=1),
        settings,
    )
    assert result.feasible
    assert result.discount_total_paise == 1000
    assert result.delivery_fee_paise == 1000
    assert result.total_payable_paise == 18000 - 1000 + 1000
    assert result.per_person_paise == 10000 - 500 + 500 == 10000
