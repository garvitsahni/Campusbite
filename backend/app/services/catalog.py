"""Catalog reads: campuses, providers (with ratings), meals, FitFuel rankings."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import NOT_FOUND, AppError
from app.engines import fitfuel as fitfuel_engine
from app.engines import rank as rank_engine
from app.engines import reviews as review_engine
from app.models import (
    Campus,
    Meal,
    Provider,
    ProviderCampus,
    Review,
    Student,
)
from app.schemas.catalog import (
    CampusOut,
    FitFuelItemOut,
    MealOut,
    ProviderDetailOut,
    ProviderOut,
    RatingOut,
    RecommendationItemOut,
)


def list_campuses(db: Session) -> list[CampusOut]:
    return [CampusOut.model_validate(c) for c in db.scalars(select(Campus).order_by(Campus.id))]


# --- ratings (reviews engine owns the maths) ---


def _published_reviews(db: Session) -> list[tuple[int, int, int, str, int, int, int]]:
    """(student_id, provider_id, meal_id, status, taste, portion, value) for every review."""
    rows = db.execute(
        select(
            Review.student_id,
            Meal.provider_id,
            Review.meal_id,
            Review.status,
            Review.taste,
            Review.portion,
            Review.value,
        ).join(Meal, Review.meal_id == Meal.id)
    ).all()
    return [tuple(r) for r in rows]


def _campus_mean(
    provider_ids: Iterable[int], reviews: list[tuple[int, int, int, str, int, int, int]]
) -> float:
    ids = set(provider_ids)
    scores = [
        review_engine.ReviewScore(status, taste, portion, value)
        for _sid, pid, _mid, status, taste, portion, value in reviews
        if pid in ids
    ]
    ratings = review_engine.published_overall_ratings(scores)
    return review_engine.mean_rating(ratings)


def _rating_out(summary: review_engine.RatingSummary) -> RatingOut:
    if summary.is_new or summary.score is None:
        return RatingOut(display="New", score=None, review_count=summary.review_count, is_new=True)
    return RatingOut(
        display=f"{summary.score:.1f}",
        score=round(summary.score, 2),
        review_count=summary.review_count,
        is_new=False,
    )


def _provider_ratings(
    db: Session, provider_ids: list[int] | None = None
) -> dict[int, RatingOut]:
    reviews = _published_reviews(db)
    scores_by_provider: dict[int, list[review_engine.ReviewScore]] = defaultdict(list)
    for _sid, pid, _mid, status, taste, portion, value in reviews:
        scores_by_provider[pid].append(
            review_engine.ReviewScore(status, taste, portion, value)
        )
    if provider_ids is None:
        provider_ids = [p.id for p in db.scalars(select(Provider)).all()]
    mean = _campus_mean(provider_ids, reviews) if provider_ids else 0.0
    return {
        pid: _rating_out(
            review_engine.provider_rating(scores_by_provider.get(pid, []), mean)
        )
        for pid in provider_ids
    }


def provider_rating_for(db: Session, provider_id: int) -> RatingOut:
    """Bayesian rating with the campus mean taken over every provider on the provider's campuses."""
    campus_ids = list(
        db.scalars(
            select(ProviderCampus.campus_id).where(
                ProviderCampus.provider_id == provider_id
            )
        ).all()
    )
    peer_ids = set(
        db.scalars(
            select(ProviderCampus.provider_id).where(
                ProviderCampus.campus_id.in_(campus_ids)
            )
        ).all()
    )
    peer_ids.add(provider_id)
    return _provider_ratings(db, sorted(peer_ids))[provider_id]


# --- providers ---


def list_providers(
    db: Session,
    campus_id: int | None = None,
    diet: str | None = None,
    max_price: int | None = None,
    min_protein: int | None = None,
) -> list[ProviderOut]:
    providers = list(db.scalars(select(Provider).order_by(Provider.id)))
    if campus_id is not None:
        campus = db.get(Campus, campus_id)
        if campus is None:
            raise AppError(NOT_FOUND, "Campus not found.", 404)
        allowed = set(
            db.scalars(
                select(ProviderCampus.provider_id).where(
                    ProviderCampus.campus_id == campus_id
                )
            ).all()
        )
        providers = [p for p in providers if p.id in allowed]

    meals_by_provider: dict[int, list[Meal]] = defaultdict(list)
    if providers:
        ids = [p.id for p in providers]
        for meal in db.scalars(select(Meal).where(Meal.provider_id.in_(ids)).order_by(Meal.id)):
            meals_by_provider[meal.provider_id].append(meal)

    ratings = _provider_ratings(db, [p.id for p in providers])
    out: list[ProviderOut] = []
    for provider in providers:
        meals = meals_by_provider.get(provider.id, [])
        matching = [
            m
            for m in meals
            if (diet is None or m.diet == diet)
            and (max_price is None or m.price_paise <= max_price)
            and (
                min_protein is None
                or (m.protein_g is not None and m.protein_g >= min_protein)
            )
        ]
        has_filters = diet is not None or max_price is not None or min_protein is not None
        if has_filters and not matching:
            continue
        price_pool = matching if has_filters else meals
        prices = [m.price_paise for m in price_pool] or [0]
        out.append(
            ProviderOut(
                id=provider.id,
                name=provider.name,
                kind=provider.kind,
                distance_m=provider.distance_m,
                rating=ratings[provider.id],
                price_min_paise=min(prices),
                price_max_paise=max(prices),
                diet_tags=sorted({m.diet for m in meals}),
                meal_count=len(meals),
                image_url=_provider_image(provider.id, meals),
            )
        )
    return out


def _provider_image(provider_id: int, meals: list[Meal]) -> str | None:
    with_image = [m for m in meals if m.image_url]
    if not with_image:
        return None
    return with_image[(provider_id - 1) % len(with_image)].image_url


def provider_detail(db: Session, provider_id: int) -> ProviderDetailOut:
    provider = db.get(Provider, provider_id)
    if provider is None:
        raise AppError(NOT_FOUND, "Provider not found.", 404)
    meals = list(
        db.scalars(select(Meal).where(Meal.provider_id == provider.id).order_by(Meal.id))
    )
    prices = [m.price_paise for m in meals] or [0]
    campus_ids = list(
        db.scalars(
            select(ProviderCampus.campus_id)
            .where(ProviderCampus.provider_id == provider.id)
            .order_by(ProviderCampus.campus_id)
        ).all()
    )
    return ProviderDetailOut(
        id=provider.id,
        name=provider.name,
        kind=provider.kind,
        distance_m=provider.distance_m,
        rating=provider_rating_for(db, provider.id),
        price_min_paise=min(prices),
        price_max_paise=max(prices),
        diet_tags=sorted({m.diet for m in meals}),
        meal_count=len(meals),
        campus_ids=campus_ids,
        seed_note=provider.rating_seed_note,
        image_url=_provider_image(provider.id, meals),
    )


# --- meals ---


def list_meals(
    db: Session,
    provider_id: int | None = None,
    diet: str | None = None,
    max_price: int | None = None,
    min_protein: int | None = None,
    slot: str | None = None,
) -> list[MealOut]:
    stmt = select(Meal)
    if provider_id is not None:
        if db.get(Provider, provider_id) is None:
            raise AppError(NOT_FOUND, "Provider not found.", 404)
        stmt = stmt.where(Meal.provider_id == provider_id)
    if diet is not None:
        stmt = stmt.where(Meal.diet == diet)
    if max_price is not None:
        stmt = stmt.where(Meal.price_paise <= max_price)
    if min_protein is not None:
        stmt = stmt.where(Meal.protein_g.is_not(None), Meal.protein_g >= min_protein)
    if slot is not None:
        stmt = stmt.where(Meal.slot == slot)
    return [MealOut.model_validate(m) for m in db.scalars(stmt.order_by(Meal.id))]


# --- recommendations (rank engine owns the scoring) ---


def campus_ranking(
    db: Session, campus_id: int, diet: str | None = None
) -> list[tuple[Meal, Provider, RatingOut, rank_engine.Recommendation]]:
    """Deterministic ranked meals for a campus (shared by recommendations and AI explain)."""
    campus = db.get(Campus, campus_id)
    if campus is None:
        raise AppError(NOT_FOUND, "Campus not found.", 404)
    provider_ids = sorted(
        db.scalars(
            select(ProviderCampus.provider_id).where(
                ProviderCampus.campus_id == campus_id
            )
        ).all()
    )
    if not provider_ids:
        return []
    ratings = _provider_ratings(db, provider_ids)
    rows = db.execute(
        select(Meal, Provider)
        .join(Provider, Meal.provider_id == Provider.id)
        .where(Meal.provider_id.in_(provider_ids))
        .order_by(Meal.id)
    ).all()
    candidates: list[rank_engine.RankCandidate] = []
    by_meal: dict[int, tuple[Meal, Provider, RatingOut]] = {}
    for meal, provider in rows:
        if diet is not None and meal.diet != diet:
            continue
        rating = ratings[meal.provider_id]
        candidates.append(
            rank_engine.RankCandidate(
                meal_id=meal.id,
                price_paise=meal.price_paise,
                protein_g=meal.protein_g,
                provider_rating=None if rating.is_new else rating.score,
            )
        )
        by_meal[meal.id] = (meal, provider, rating)
    ranked = rank_engine.rank_recommendations(candidates)
    out: list[tuple[Meal, Provider, RatingOut, rank_engine.Recommendation]] = []
    for rec in ranked:
        meal, provider, rating = by_meal[rec.meal_id]
        out.append((meal, provider, rating, rec))
    return out


def recommendations(
    db: Session,
    campus_id: int,
    diet: str | None = None,
    limit: int = 6,
) -> list[RecommendationItemOut]:
    ranked = campus_ranking(db, campus_id, diet)
    out: list[RecommendationItemOut] = []
    for meal, provider, _rating, rec in ranked[:limit]:
        out.append(
            RecommendationItemOut(
                meal=MealOut.model_validate(meal),
                provider_name=provider.name,
                score=rec.score,
                value_score=rec.value_score,
                rating_score=rec.rating_score,
                protein_score=rec.protein_score,
                budget_fit=rec.budget_fit,
            )
        )
    return out


# --- FitFuel ---


def fitfuel(
    db: Session,
    min_protein: int | None = None,
    max_cal: int | None = None,
    max_price: int | None = None,
    diet: str | None = None,
    sort: str = "protein_per_rupee",
    exclude_estimates: bool = False,
    campus_id: int | None = None,
) -> list[FitFuelItemOut]:
    stmt = select(Meal, Provider).join(Provider, Meal.provider_id == Provider.id)
    if campus_id is not None:
        campus = db.get(Campus, campus_id)
        if campus is None:
            raise AppError(NOT_FOUND, "Campus not found.", 404)
        stmt = stmt.join(
            ProviderCampus, ProviderCampus.provider_id == Provider.id
        ).where(ProviderCampus.campus_id == campus_id)
    rows = db.execute(stmt.order_by(Meal.id)).all()
    engine_meals = [
        fitfuel_engine.FitFuelMeal(
            meal_id=meal.id,
            name=meal.name,
            provider_id=meal.provider_id,
            price_paise=meal.price_paise,
            protein_g=meal.protein_g,
            calories=meal.calories,
            diet=meal.diet,
            nutrition_source=meal.nutrition_source,
        )
        for meal, _provider in rows
    ]
    query = fitfuel_engine.FitFuelQuery(
        min_protein_g=min_protein,
        max_calories=max_cal,
        max_price_paise=max_price,
        diet=diet,
        exclude_estimates=exclude_estimates,
        sort=sort,
    )
    try:
        ranked = fitfuel_engine.rank_fitfuel(engine_meals, query)
    except ValueError as exc:
        raise AppError("VALIDATION_ERROR", str(exc), 422) from exc
    meal_by_id = {meal.id: meal for meal, _provider in rows}
    provider_names = {provider.id: provider.name for _meal, provider in rows}
    out: list[FitFuelItemOut] = []
    for item in ranked:
        meal = meal_by_id[item.meal.meal_id]
        out.append(
            FitFuelItemOut(
                **MealOut.model_validate(meal).model_dump(),
                provider_name=provider_names[meal.provider_id],
                estimated=item.estimated,
                protein_per_rupee=item.protein_per_rupee,
            )
        )
    return out
