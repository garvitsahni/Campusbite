"""Group meal-plan rules (PRD F12). Pure logic: no DB, no network, no FastAPI.

Filters parsed from free text are applied here deterministically. The engine
picks eligible adapter dishes, consolidates quantities, and computes totals
with the drop-bill engine (tier discount, delivery fee split, Builders Club
cap semantics live in `engines/drops.py`).
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from app.config import Settings, get_settings
from app.engines import drops as drops_engine


@dataclass(frozen=True)
class GroupFilters:
    party_size: int
    veg_count: int
    max_per_person_paise: int | None = None


@dataclass(frozen=True)
class GroupCandidate:
    meal_id: int
    name: str
    price_paise: int
    is_veg: bool
    restaurant_id: int
    restaurant_name: str


@dataclass(frozen=True)
class GroupPlanLine:
    meal_id: int
    meal_name: str
    is_veg: bool
    quantity: int
    unit_price_paise: int
    subtotal_paise: int


@dataclass(frozen=True)
class GroupPlanResult:
    restaurant_id: int | None
    restaurant_name: str | None
    suggestions: tuple[GroupPlanLine, ...]
    item_total_paise: int
    discount_total_paise: int
    delivery_fee_paise: int
    total_payable_paise: int
    per_person_paise: int
    feasible: bool


@dataclass(frozen=True)
class _RestaurantPlan:
    restaurant_id: int
    restaurant_name: str
    picks: tuple[GroupCandidate, ...]
    summary: drops_engine.SharedCartBill
    per_person_paise: int


def _empty_result() -> GroupPlanResult:
    return GroupPlanResult(
        restaurant_id=None,
        restaurant_name=None,
        suggestions=(),
        item_total_paise=0,
        discount_total_paise=0,
        delivery_fee_paise=0,
        total_payable_paise=0,
        per_person_paise=0,
        feasible=False,
    )


def _pick_meals(
    candidates: Sequence[GroupCandidate],
    filters: GroupFilters,
    *,
    prefer_nonveg: bool,
) -> list[GroupCandidate] | None:
    veg = sorted(
        (c for c in candidates if c.is_veg),
        key=lambda c: (c.price_paise, c.meal_id),
    )
    nonveg = sorted(
        (c for c in candidates if not c.is_veg),
        key=lambda c: (c.price_paise, c.meal_id),
    )
    everything = sorted(
        candidates, key=lambda c: (c.price_paise, c.meal_id)
    )
    if filters.party_size < 1:
        return None
    if filters.veg_count > 0 and not veg:
        return None
    if filters.party_size > filters.veg_count and not everything:
        return None

    picks: list[GroupCandidate] = []
    if filters.veg_count > 0:
        picks.extend([veg[0]] * filters.veg_count)
    remaining = filters.party_size - filters.veg_count
    if remaining > 0:
        if prefer_nonveg and nonveg:
            filler = nonveg[0]
        else:
            filler = everything[0]
        picks.extend([filler] * remaining)
    return picks


def _evaluate(
    restaurant_id: int,
    restaurant_name: str,
    picks: Sequence[GroupCandidate],
    settings: Settings,
) -> _RestaurantPlan:
    lines = drops_engine.compute_bill(
        [
            drops_engine.BillParticipant(
                participant_id=index, subtotal_paise=meal.price_paise
            )
            for index, meal in enumerate(picks, start=1)
        ],
        settings,
    )
    summary = drops_engine.shared_cart_bill(lines, settings)
    return _RestaurantPlan(
        restaurant_id=restaurant_id,
        restaurant_name=restaurant_name,
        picks=tuple(picks),
        summary=summary,
        per_person_paise=max(line.payable_paise for line in lines),
    )


def _restaurant_plan(
    restaurant_id: int,
    restaurant_name: str,
    candidates: Sequence[GroupCandidate],
    filters: GroupFilters,
    settings: Settings,
) -> _RestaurantPlan | None:
    attempts: list[_RestaurantPlan] = []
    for prefer_nonveg in (True, False):
        picks = _pick_meals(
            candidates, filters, prefer_nonveg=prefer_nonveg
        )
        if picks is None:
            continue
        plan = _evaluate(restaurant_id, restaurant_name, picks, settings)
        attempts.append(plan)
        if (
            filters.max_per_person_paise is None
            or plan.per_person_paise <= filters.max_per_person_paise
        ):
            return plan
    return None


def suggest_group_plan(
    candidates: Sequence[GroupCandidate],
    filters: GroupFilters,
    settings: Settings | None = None,
) -> GroupPlanResult:
    """Choose the cheapest deterministic plan that satisfies the filters."""
    s = settings or get_settings()
    if not candidates or filters.party_size < 1:
        return _empty_result()
    if filters.veg_count < 0 or filters.veg_count > filters.party_size:
        return _empty_result()

    grouped: dict[int, list[GroupCandidate]] = {}
    for candidate in candidates:
        grouped.setdefault(candidate.restaurant_id, []).append(candidate)

    plans: list[_RestaurantPlan] = []
    for restaurant_id in sorted(grouped):
        group = grouped[restaurant_id]
        plan = _restaurant_plan(
            restaurant_id,
            group[0].restaurant_name,
            group,
            filters,
            s,
        )
        if plan is not None:
            plans.append(plan)
    if not plans:
        return _empty_result()

    best = min(
        plans,
        key=lambda p: (
            p.summary.total_payable_paise,
            p.restaurant_id,
        ),
    )

    counts: dict[int, int] = {}
    meals: dict[int, GroupCandidate] = {}
    for meal in best.picks:
        counts[meal.meal_id] = counts.get(meal.meal_id, 0) + 1
        meals[meal.meal_id] = meal
    suggestions = tuple(
        GroupPlanLine(
            meal_id=meal_id,
            meal_name=meals[meal_id].name,
            is_veg=meals[meal_id].is_veg,
            quantity=quantity,
            unit_price_paise=meals[meal_id].price_paise,
            subtotal_paise=meals[meal_id].price_paise * quantity,
        )
        for meal_id, quantity in counts.items()
    )
    return GroupPlanResult(
        restaurant_id=best.restaurant_id,
        restaurant_name=best.restaurant_name,
        suggestions=suggestions,
        item_total_paise=best.summary.item_total_paise,
        discount_total_paise=best.summary.discount_total_paise,
        delivery_fee_paise=best.summary.delivery_fee_paise,
        total_payable_paise=best.summary.total_payable_paise,
        per_person_paise=best.per_person_paise,
        feasible=True,
    )
