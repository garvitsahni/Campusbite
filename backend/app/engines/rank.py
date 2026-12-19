"""Deterministic campus recommendation score — ARCHITECTURE 5.5.

Pure logic: no DB, no network, no FastAPI. The AI layer may only explain the
top result from these numbers; it cannot change the ranking.

Components, each normalised 0-1 within the campus candidate set:
- value_score:   protein per rupee (protein_g / price_paise); missing protein -> 0
- rating_score:  provider Bayesian rating; "New" (None) -> 0
- protein_score: protein_g; missing protein -> 0
- budget_fit:    cheaper is better (inverse of price)
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from app.config import Settings, get_settings


@dataclass(frozen=True)
class RankCandidate:
    meal_id: int
    price_paise: int
    protein_g: int | None
    provider_rating: float | None


@dataclass(frozen=True)
class Recommendation:
    meal_id: int
    score: float
    value_score: float
    rating_score: float
    protein_score: float
    budget_fit: float


def _normalise_with_missing(values: Sequence[float | None]) -> list[float]:
    present = [v for v in values if v is not None]
    lo = min(present) if present else 0.0
    hi = max(present) if present else 0.0
    out: list[float] = []
    for v in values:
        if v is None:
            out.append(0.0)
        elif hi == lo:
            out.append(1.0)
        else:
            out.append((v - lo) / (hi - lo))
    return out


def _normalise(values: Sequence[float]) -> list[float]:
    lo, hi = min(values), max(values)
    if hi == lo:
        return [1.0 for _ in values]
    return [(v - lo) / (hi - lo) for v in values]


def _value_raw(c: RankCandidate) -> float | None:
    if c.protein_g is None or c.price_paise <= 0:
        return None
    return c.protein_g / c.price_paise


def rank_recommendations(
    candidates: Sequence[RankCandidate], settings: Settings | None = None
) -> list[Recommendation]:
    s = settings or get_settings()
    if not candidates:
        return []
    w = s.rank_weights
    value_scores = _normalise_with_missing([_value_raw(c) for c in candidates])
    rating_scores = _normalise_with_missing(
        [c.provider_rating for c in candidates]
    )
    protein_scores = _normalise_with_missing(
        [float(c.protein_g) if c.protein_g is not None else None for c in candidates]
    )
    budget_fits = _normalise([float(-c.price_paise) for c in candidates])

    recommendations: list[Recommendation] = []
    for c, value, rating, protein, budget in zip(
        candidates, value_scores, rating_scores, protein_scores, budget_fits
    ):
        total = (
            w["value"] * value
            + w["rating"] * rating
            + w["protein"] * protein
            + w["budget_fit"] * budget
        )
        recommendations.append(
            Recommendation(
                meal_id=c.meal_id,
                score=total,
                value_score=value,
                rating_score=rating,
                protein_score=protein,
                budget_fit=budget,
            )
        )
    recommendations.sort(key=lambda rec: (-rec.score, rec.meal_id))
    return recommendations
