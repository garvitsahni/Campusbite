"""AI feature orchestration: load DB facts, call the ai/ modules, apply deterministic results.

No student email or name is ever placed in the facts passed to the model.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai import explain as explain_ai
from app.ai import fallbacks
from app.ai import nl_search as nl_search_ai
from app.ai import summarize as summarize_ai
from app.config import get_settings
from app.engines import fitfuel as fitfuel_engine
from app.engines import reviews as review_engine
from app.errors import NOT_FOUND, AppError
from app.models import Campus, Meal, Provider, ProviderCampus, Review
from app.schemas.ai import (
    AiExplainOut,
    AiSearchOut,
    AiSearchRequest,
    AiSummaryOut,
)
from app.services import catalog as catalog_service

ASPECTS = ("taste", "portion", "value")


def _average(values: list[float]) -> float:
    return round(sum(values) / len(values), 2) if values else 0.0


def _review_facts(provider: Provider, rows: list[tuple[Review, Meal]]) -> dict:
    settings = get_settings()
    count = len(rows)
    overall_values = [
        review_engine.overall_rating(review.taste, review.portion, review.value)
        for review, _meal in rows
    ]
    averages = {
        "overall": _average(overall_values),
        "taste": _average([float(review.taste) for review, _meal in rows]),
        "portion": _average([float(review.portion) for review, _meal in rows]),
        "value": _average([float(review.value) for review, _meal in rows]),
    }
    aspect_counts = {
        aspect: {
            "praise": sum(1 for review, _meal in rows if getattr(review, aspect) >= 4),
            "concern": sum(1 for review, _meal in rows if getattr(review, aspect) <= 2),
        }
        for aspect in ASPECTS
    }
    recent: list[dict] = []
    for review, meal in rows[: settings.ai_max_review_facts]:
        text = review.text
        if text is not None and len(text) > settings.ai_review_text_limit:
            text = text[: settings.ai_review_text_limit]
        recent.append(
            {
                "meal_name": meal.name,
                "taste": review.taste,
                "portion": review.portion,
                "value": review.value,
                "overall": round(
                    review_engine.overall_rating(
                        review.taste, review.portion, review.value
                    ),
                    2,
                ),
                "text": text,
            }
        )
    return {
        "provider": {
            "id": provider.id,
            "name": provider.name,
            "kind": provider.kind,
        },
        "published_review_count": count,
        "averages": averages,
        "aspect_counts": aspect_counts,
        "reviews": recent,
    }


def provider_summary(db: Session, provider_id: int) -> AiSummaryOut:
    provider = db.get(Provider, provider_id)
    if provider is None:
        raise AppError(NOT_FOUND, "Provider not found.", 404)
    rows = db.execute(
        select(Review, Meal)
        .join(Meal, Review.meal_id == Meal.id)
        .where(Meal.provider_id == provider_id, Review.status == "published")
        .order_by(Review.created_at.desc(), Review.id.desc())
    ).all()
    facts = _review_facts(provider, rows)
    summary, mode = summarize_ai.summarize_reviews(facts)
    return AiSummaryOut(
        mode=mode,
        provider_id=provider.id,
        summary=summary,
        review_count=len(rows),
    )


def explain_meal(
    db: Session,
    meal_id: int,
    campus_id: int | None = None,
    diet: str | None = None,
) -> AiExplainOut:
    meal = db.get(Meal, meal_id)
    if meal is None:
        raise AppError(NOT_FOUND, "Meal not found.", 404)
    provider = db.get(Provider, meal.provider_id)
    if provider is None:
        raise AppError(NOT_FOUND, "Meal not found.", 404)

    campus_ids = sorted(
        db.scalars(
            select(ProviderCampus.campus_id).where(
                ProviderCampus.provider_id == provider.id
            )
        ).all()
    )
    if campus_id is None:
        if not campus_ids:
            raise AppError(NOT_FOUND, "Meal is not listed on a campus.", 404)
        chosen_campus_id = campus_ids[0]
    else:
        campus = db.get(Campus, campus_id)
        if campus is None:
            raise AppError(NOT_FOUND, "Campus not found.", 404)
        if campus_id not in campus_ids:
            raise AppError(NOT_FOUND, "Meal not found on this campus.", 404)
        chosen_campus_id = campus_id

    campus = db.get(Campus, chosen_campus_id)
    assert campus is not None
    ranked = catalog_service.campus_ranking(db, chosen_campus_id, diet)
    found = None
    for index, (ranked_meal, _ranked_provider, rating, rec) in enumerate(ranked, start=1):
        if ranked_meal.id == meal.id:
            found = (index, len(ranked), rating, rec)
            break
    if found is None:
        raise AppError(NOT_FOUND, "Meal is not in this recommendation set.", 404)
    rank, candidate_count, rating, rec = found
    settings = get_settings()
    ratio = fitfuel_engine.protein_per_rupee(meal.protein_g, meal.price_paise)
    facts = {
        "campus": {"id": campus.id, "name": campus.name},
        "diet_filter": diet,
        "meal": {
            "id": meal.id,
            "name": meal.name,
            "provider_name": provider.name,
            "price_paise": meal.price_paise,
            "protein_g": meal.protein_g,
            "calories": meal.calories,
            "diet": meal.diet,
            "slot": meal.slot,
            "nutrition_source": meal.nutrition_source,
            "estimated": meal.nutrition_source == "estimate",
            "protein_per_rupee": round(ratio, 2) if ratio is not None else None,
        },
        "provider_rating": {
            "display": rating.display,
            "score": rating.score,
            "review_count": rating.review_count,
            "is_new": rating.is_new,
        },
        "ranking": {
            "rank": rank,
            "candidate_count": candidate_count,
            "score": round(rec.score, 4),
            "value_score": round(rec.value_score, 4),
            "rating_score": round(rec.rating_score, 4),
            "protein_score": round(rec.protein_score, 4),
            "budget_fit": round(rec.budget_fit, 4),
            "weights": settings.rank_weights,
        },
    }
    reason, mode = explain_ai.explain_recommendation(facts)
    return AiExplainOut(
        mode=mode,
        meal_id=meal.id,
        meal_name=meal.name,
        reason=reason,
    )


def search(db: Session, payload: AiSearchRequest) -> AiSearchOut:
    filters, mode = nl_search_ai.parse_filters(payload.query)
    results = catalog_service.fitfuel(
        db,
        min_protein=filters.min_protein_g,
        max_cal=filters.max_calories,
        max_price=filters.max_price_paise,
        diet=filters.diet,
        sort="protein_per_rupee",
        exclude_estimates=False,
        campus_id=payload.campus_id,
    )
    return AiSearchOut(
        mode=mode,
        filters=filters,
        results=results,
        explanation=fallbacks.describe_filters(filters),
    )
