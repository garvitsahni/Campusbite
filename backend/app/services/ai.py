"""AI feature orchestration: load DB facts, call the ai/ modules, apply deterministic results.

No student email or name is ever placed in the facts passed to the model.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai import explain as explain_ai
from app.ai import fallbacks
from app.ai import group_assistant as group_assistant_ai
from app.ai import nl_search as nl_search_ai
from app.ai import summarize as summarize_ai
from app.config import get_settings
from app.engines import fitfuel as fitfuel_engine
from app.engines import group_plan as group_plan_engine
from app.engines import reviews as review_engine
from app.errors import NOT_FOUND, AppError
from app.models import (
    Campus,
    GroupDrop,
    Meal,
    PickupPoint,
    Provider,
    ProviderCampus,
    Review,
    Student,
)
from app.schemas.ai import (
    AiExplainOut,
    AiSearchOut,
    AiSearchRequest,
    AiSummaryOut,
    GroupFilters,
    GroupPlanOut,
    GroupPlanRequest,
    GroupSuggestionOut,
)
from app.schemas.mcp import GetRestaurantMenuOut, SearchRestaurantsOut
from app.services import catalog as catalog_service
from app.services import mcp as mcp_service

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


def _group_candidates_from_menu(
    menu: GetRestaurantMenuOut,
) -> list[group_plan_engine.GroupCandidate]:
    candidates: list[group_plan_engine.GroupCandidate] = []
    for category in menu.categories:
        for item in category.items:
            if not item.in_stock:
                continue
            candidates.append(
                group_plan_engine.GroupCandidate(
                    meal_id=item.id,
                    name=item.name,
                    price_paise=item.price_paise,
                    is_veg=item.is_veg,
                    restaurant_id=menu.restaurant.id,
                    restaurant_name=menu.restaurant.name,
                )
            )
    return candidates


def _group_candidates_from_search(
    search: SearchRestaurantsOut,
) -> list[group_plan_engine.GroupCandidate]:
    return [
        group_plan_engine.GroupCandidate(
            meal_id=dish.id,
            name=dish.name,
            price_paise=dish.price_paise,
            is_veg=dish.is_veg,
            restaurant_id=dish.restaurant_id,
            restaurant_name=dish.restaurant_name,
        )
        for dish in search.dishes
        if dish.in_stock
    ]


def group_plan(
    db: Session, student: Student, payload: GroupPlanRequest, now
) -> GroupPlanOut:
    """Parse free text into strict filters, fetch adapter results, plan deterministically."""
    filters, parse_mode = group_assistant_ai.parse_filters(payload.prompt)
    settings = get_settings()

    if payload.drop_id is not None:
        drop = db.get(GroupDrop, payload.drop_id)
        if drop is None:
            raise AppError(NOT_FOUND, "Drop not found.", 404)
        pickup = db.get(PickupPoint, drop.pickup_point_id)
        if pickup is None or pickup.campus_id != student.campus_id:
            raise AppError(NOT_FOUND, "Drop not found.", 404)
        call = mcp_service.call_tool(
            db,
            student,
            "get_restaurant_menu",
            {
                "restaurantId": drop.provider_id,
                "addressId": drop.pickup_point_id,
                "page": 1,
                "pageSize": 8,
            },
            now,
        )
        menu = GetRestaurantMenuOut.model_validate(call.result)
        candidates = _group_candidates_from_menu(menu)
    else:
        call = mcp_service.call_tool(
            db,
            student,
            "search_restaurants",
            {"query": settings.group_assistant_search_query},
            now,
        )
        search = SearchRestaurantsOut.model_validate(call.result)
        candidates = _group_candidates_from_search(search)

    engine_filters = group_plan_engine.GroupFilters(
        party_size=filters.party_size,
        veg_count=filters.veg_count,
        max_per_person_paise=filters.max_per_person_paise,
    )
    result = group_plan_engine.suggest_group_plan(candidates, engine_filters, settings)
    suggestions = [
        GroupSuggestionOut(
            meal_id=line.meal_id,
            meal_name=line.meal_name,
            is_veg=line.is_veg,
            quantity=line.quantity,
            unit_price_paise=line.unit_price_paise,
            subtotal_paise=line.subtotal_paise,
        )
        for line in result.suggestions
    ]
    facts = {
        "drop_id": payload.drop_id,
        "filters": {
            "party_size": filters.party_size,
            "veg_count": filters.veg_count,
            "max_per_person_paise": filters.max_per_person_paise,
        },
        "feasible": result.feasible,
        "restaurant_id": result.restaurant_id,
        "restaurant_name": result.restaurant_name,
        "suggestions": [
            {
                "meal_id": item.meal_id,
                "meal_name": item.meal_name,
                "is_veg": item.is_veg,
                "quantity": item.quantity,
                "unit_price_paise": item.unit_price_paise,
                "subtotal_paise": item.subtotal_paise,
            }
            for item in suggestions
        ],
        "item_total_paise": result.item_total_paise,
        "discount_total_paise": result.discount_total_paise,
        "delivery_fee_paise": result.delivery_fee_paise,
        "total_payable_paise": result.total_payable_paise,
        "per_person_paise": result.per_person_paise,
    }
    if parse_mode == "ai_assisted":
        explanation, _explain_mode = group_assistant_ai.explain_plan(facts)
        mode = "ai_assisted"
    else:
        explanation = fallbacks.explain_group_plan(facts)
        mode = "rule_based"
    return GroupPlanOut(
        mode=mode,
        drop_id=payload.drop_id,
        filters=GroupFilters(
            party_size=filters.party_size,
            veg_count=filters.veg_count,
            max_per_person_paise=filters.max_per_person_paise,
        ),
        feasible=result.feasible,
        restaurant_id=result.restaurant_id,
        restaurant_name=result.restaurant_name,
        suggestions=suggestions,
        item_total_paise=result.item_total_paise,
        discount_total_paise=result.discount_total_paise,
        delivery_fee_paise=result.delivery_fee_paise,
        total_payable_paise=result.total_payable_paise,
        per_person_paise=result.per_person_paise,
        explanation=explanation,
        adapter_source=call.source,
        simulated=call.simulated,
    )
