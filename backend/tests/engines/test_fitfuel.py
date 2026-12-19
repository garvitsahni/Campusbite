import pytest

from app.engines.fitfuel import (
    FitFuelMeal,
    FitFuelQuery,
    passes,
    protein_per_rupee,
    rank_fitfuel,
)


def meal(
    meal_id,
    price_paise,
    protein_g,
    calories,
    diet="veg",
    source="provider",
    name="Dish",
    provider_id=1,
):
    return FitFuelMeal(
        meal_id=meal_id,
        name=name,
        provider_id=provider_id,
        price_paise=price_paise,
        protein_g=protein_g,
        calories=calories,
        diet=diet,
        nutrition_source=source,
    )


MEALS = [
    meal(1, 8000, 32, 520, name="Soya Chunk Curry Bowl"),  # winner: 0.40 g/Rs
    meal(2, 9000, 22, 600, name="Dal Tadka Thali"),  # 0.2444
    meal(3, 8500, 20, 560, source="estimate", name="Rajma Chawal Bowl"),  # 0.2353
    meal(4, 22000, 12, 780, name="Paneer Makhani Feast"),  # trap: 0.0545
    meal(5, 5000, None, 180, source="estimate", name="Grilled Corn Cup"),
    meal(6, 16000, 40, 700, diet="nonveg", name="Chicken Curry Roti Combo"),  # 0.25
    meal(7, 7000, 20, 430, diet="egg", name="Egg Bhurji Toast"),  # 0.2857
    meal(9, 10000, 20, 450, name="Paneer Roll"),  # 0.20
    meal(10, 5000, 10, 300, name="Sprout Cup"),  # 0.20, cheaper than 9
]


def ids(ranked):
    return [r.meal.meal_id for r in ranked]


def test_protein_per_rupee_math():
    assert protein_per_rupee(32, 8000) == pytest.approx(0.4)
    assert protein_per_rupee(20, 10000) == pytest.approx(0.2)


def test_protein_per_rupee_is_none_without_protein():
    assert protein_per_rupee(None, 5000) is None
    assert protein_per_rupee(10, 0) is None


def test_default_ranking_order_winner_before_trap():
    ranked = rank_fitfuel(MEALS)
    assert ids(ranked) == [1, 7, 6, 2, 3, 10, 9, 4, 5]
    assert ranked[0].protein_per_rupee == pytest.approx(0.4)
    assert ranked[-2].protein_per_rupee == pytest.approx(12 / 220)
    assert ranked[-1].protein_per_rupee is None


def test_ties_break_by_lower_price_then_higher_protein():
    ranked = rank_fitfuel(MEALS)
    order = ids(ranked)
    assert order.index(10) < order.index(9)  # both 0.20, 10 is cheaper


def test_ties_same_ratio_and_price_break_by_higher_protein_then_id():
    meals = [
        meal(20, 10000, 20, 400),
        meal(21, 10000, 10, 300),
        meal(19, 10000, 10, 300),
    ]
    # make ratios equal by equal protein/price pairs: use same ratio 0.2 with different price? fixed price+ratio => same protein
    ranked = rank_fitfuel(meals)
    assert ids(ranked) == [20, 19, 21]


def test_null_protein_meals_rank_last_even_if_cheap():
    ranked = rank_fitfuel(MEALS)
    assert ids(ranked)[-1] == 5
    assert ranked[-1].protein_per_rupee is None


def test_estimated_flag():
    ranked = {r.meal.meal_id: r for r in rank_fitfuel(MEALS)}
    assert ranked[3].estimated is True
    assert ranked[5].estimated is True
    assert ranked[1].estimated is False


def test_exclude_estimates_toggle():
    ranked = rank_fitfuel(MEALS, FitFuelQuery(exclude_estimates=True))
    assert 3 not in ids(ranked)
    assert 5 not in ids(ranked)
    assert ids(ranked) == [1, 7, 6, 2, 10, 9, 4]


def test_filter_by_diet():
    ranked = rank_fitfuel(MEALS, FitFuelQuery(diet="veg"))
    assert ids(ranked) == [1, 2, 3, 10, 9, 4, 5]
    assert ids(rank_fitfuel(MEALS, FitFuelQuery(diet="egg"))) == [7]
    assert ids(rank_fitfuel(MEALS, FitFuelQuery(diet="nonveg"))) == [6]


def test_filter_by_max_price():
    ranked = rank_fitfuel(MEALS, FitFuelQuery(max_price_paise=9000))
    assert ids(ranked) == [1, 7, 2, 3, 10, 5]


def test_filter_by_min_protein_excludes_null_protein():
    ranked = rank_fitfuel(MEALS, FitFuelQuery(min_protein_g=20))
    assert ids(ranked) == [1, 7, 6, 2, 3, 9]
    assert 5 not in ids(ranked)


def test_filter_by_max_calories():
    ranked = rank_fitfuel(MEALS, FitFuelQuery(max_calories=450))
    assert ids(ranked) == [7, 10, 9, 5]


def test_filters_are_and_combined():
    q = FitFuelQuery(diet="veg", max_price_paise=10000, min_protein_g=20, exclude_estimates=True)
    assert ids(rank_fitfuel(MEALS, q)) == [1, 2, 9]


def test_quick_chip_best_protein_under_100():
    ranked = rank_fitfuel(MEALS, FitFuelQuery(max_price_paise=10000))
    assert ranked[0].meal.meal_id == 1


def test_sort_by_price():
    assert ids(rank_fitfuel(MEALS, FitFuelQuery(sort="price"))) == [5, 10, 7, 1, 3, 2, 9, 6, 4]


def test_sort_by_protein_null_last():
    assert ids(rank_fitfuel(MEALS, FitFuelQuery(sort="protein"))) == [6, 1, 2, 7, 3, 9, 4, 10, 5]


def test_unsupported_sort_raises():
    with pytest.raises(ValueError):
        rank_fitfuel(MEALS, FitFuelQuery(sort="tastiest"))


def test_empty_and_all_filtered_out():
    assert rank_fitfuel([]) == []
    assert rank_fitfuel(MEALS, FitFuelQuery(min_protein_g=500)) == []


def test_passes_default_query():
    assert passes(MEALS[0], FitFuelQuery()) is True
