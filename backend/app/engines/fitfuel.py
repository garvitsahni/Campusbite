"""FitFuel filtering and protein-per-rupee ranking — ARCHITECTURE 5.4.

Pure logic: no DB, no network, no FastAPI.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class FitFuelMeal:
    meal_id: int
    name: str
    provider_id: int
    price_paise: int
    protein_g: int | None
    calories: int
    diet: str
    nutrition_source: str


@dataclass(frozen=True)
class FitFuelQuery:
    min_protein_g: int | None = None
    max_calories: int | None = None
    max_price_paise: int | None = None
    diet: str | None = None
    exclude_estimates: bool = False
    sort: str = "protein_per_rupee"


@dataclass(frozen=True)
class RankedMeal:
    meal: FitFuelMeal
    estimated: bool
    protein_per_rupee: float | None


def protein_per_rupee(protein_g: int | None, price_paise: int) -> float | None:
    """protein_g / (price_paise / 100); None when protein is unknown."""
    if protein_g is None or price_paise <= 0:
        return None
    return protein_g / (price_paise / 100)


def passes(meal: FitFuelMeal, query: FitFuelQuery) -> bool:
    if query.diet is not None and meal.diet != query.diet:
        return False
    if query.min_protein_g is not None and (
        meal.protein_g is None or meal.protein_g < query.min_protein_g
    ):
        return False
    if query.max_calories is not None and meal.calories > query.max_calories:
        return False
    if query.max_price_paise is not None and meal.price_paise > query.max_price_paise:
        return False
    if query.exclude_estimates and meal.nutrition_source == "estimate":
        return False
    return True


def rank_fitfuel(
    meals: Sequence[FitFuelMeal], query: FitFuelQuery | None = None
) -> list[RankedMeal]:
    q = query or FitFuelQuery()
    ranked = [
        RankedMeal(
            meal=m,
            estimated=m.nutrition_source == "estimate",
            protein_per_rupee=protein_per_rupee(m.protein_g, m.price_paise),
        )
        for m in meals
        if passes(m, q)
    ]
    if q.sort == "protein_per_rupee":
        with_ratio = [r for r in ranked if r.protein_per_rupee is not None]
        without_ratio = [r for r in ranked if r.protein_per_rupee is None]
        with_ratio.sort(
            key=lambda r: (
                -r.protein_per_rupee,  # type: ignore[operator]
                r.meal.price_paise,
                -(r.meal.protein_g or 0),
                r.meal.meal_id,
            )
        )
        without_ratio.sort(key=lambda r: (r.meal.price_paise, r.meal.meal_id))
        return with_ratio + without_ratio
    if q.sort == "price":
        return sorted(ranked, key=lambda r: (r.meal.price_paise, r.meal.meal_id))
    if q.sort == "protein":
        return sorted(
            ranked,
            key=lambda r: (
                -(r.meal.protein_g if r.meal.protein_g is not None else -1),
                r.meal.price_paise,
                r.meal.meal_id,
            ),
        )
    raise ValueError(f"unsupported sort: {q.sort}")
