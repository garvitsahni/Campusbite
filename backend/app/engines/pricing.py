"""Pricing engine — ARCHITECTURE 5.1. Pure logic: no DB, no network, no FastAPI."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta

from app.config import Settings, get_settings


@dataclass(frozen=True)
class PlanTerms:
    term_days: int
    discount_bps: int


@dataclass(frozen=True)
class PricedMeal:
    meal_id: int
    price_paise: int
    occurrences: int


@dataclass(frozen=True)
class QuoteLine:
    meal_id: int
    price_paise: int
    occurrences: int
    gross_paise: int


@dataclass(frozen=True)
class Quote:
    lines: tuple[QuoteLine, ...]
    gross_paise: int
    discount_bps: int
    discount_paise: int
    net_paise: int


def discount_for(gross_paise: int, discount_bps: int) -> int:
    """floor(gross * bps / 10_000)."""
    return (gross_paise * discount_bps) // 10_000


def per_meal_paid(price_paise: int, discount_bps: int) -> int:
    """What the student actually paid for one meal after the plan discount."""
    return price_paise - discount_for(price_paise, discount_bps)


def weekday_occurrences(start_date: date, term_days: int) -> dict[int, int]:
    """How many times each weekday (0=Mon..6=Sun) occurs in the term."""
    counts = {weekday: 0 for weekday in range(7)}
    for offset in range(term_days):
        counts[(start_date + timedelta(days=offset)).weekday()] += 1
    return counts


def plan_for_term(term_days: int, settings: Settings | None = None) -> PlanTerms:
    """Default plan terms from config. Raises ValueError for unsupported terms."""
    s = settings or get_settings()
    if term_days not in s.plan_discounts_bps:
        raise ValueError(f"unsupported term_days: {term_days}")
    return PlanTerms(term_days=term_days, discount_bps=s.plan_discounts_bps[term_days])


def quote(meals: Sequence[PricedMeal], plan: PlanTerms) -> Quote:
    lines = tuple(
        QuoteLine(
            meal_id=m.meal_id,
            price_paise=m.price_paise,
            occurrences=m.occurrences,
            gross_paise=m.price_paise * m.occurrences,
        )
        for m in meals
    )
    gross = sum(line.gross_paise for line in lines)
    discount = discount_for(gross, plan.discount_bps)
    return Quote(
        lines=lines,
        gross_paise=gross,
        discount_bps=plan.discount_bps,
        discount_paise=discount,
        net_paise=gross - discount,
    )
