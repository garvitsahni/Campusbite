from __future__ import annotations

from pydantic import BaseModel, ConfigDict


class CampusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email_domain: str
    city: str


class RatingOut(BaseModel):
    display: str
    score: float | None
    review_count: int
    is_new: bool


class ProviderOut(BaseModel):
    id: int
    name: str
    kind: str
    distance_m: int
    rating: RatingOut
    price_min_paise: int
    price_max_paise: int
    diet_tags: list[str]
    meal_count: int
    image_url: str | None = None


class ProviderDetailOut(ProviderOut):
    campus_ids: list[int]
    seed_note: str


class MealOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    provider_id: int
    name: str
    slot: str
    diet: str
    price_paise: int
    calories: int
    protein_g: int | None
    carbs_g: int
    fat_g: int
    nutrition_source: str
    image_url: str | None = None


class FitFuelItemOut(MealOut):
    provider_name: str
    estimated: bool
    protein_per_rupee: float | None


class RecommendationItemOut(BaseModel):
    meal: MealOut
    provider_name: str
    score: float
    value_score: float
    rating_score: float
    protein_score: float
    budget_fit: float
