"""Pydantic contracts for the AI layer (ARCHITECTURE section 4 and 6)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.config import get_settings
from app.schemas.catalog import FitFuelItemOut

AiMode = Literal["ai_assisted", "rule_based"]


class SearchFilters(BaseModel):
    """Strict structured filters returned by NL search (AI or fallback parser)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    diet: Literal["veg", "egg", "nonveg"] | None = None
    max_price_paise: int | None = Field(default=None, ge=0, le=1_000_000)
    min_protein_g: int | None = Field(default=None, ge=0, le=500)
    max_calories: int | None = Field(default=None, ge=0, le=5000)


class AiSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=200)
    campus_id: int | None = Field(default=None, ge=1)

    @field_validator("query")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Enter what you are looking for.")
        return trimmed


class AiSearchOut(BaseModel):
    mode: AiMode
    filters: SearchFilters
    results: list[FitFuelItemOut]
    explanation: str | None
    simulated: bool = False


class AiSummaryOut(BaseModel):
    mode: AiMode
    provider_id: int
    summary: str
    review_count: int
    simulated: bool = False


class AiExplainOut(BaseModel):
    mode: AiMode
    meal_id: int
    meal_name: str
    reason: str
    simulated: bool = False


class GroupFilters(BaseModel):
    """Strict structured filters returned by the Drops group assistant (PRD F12)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    party_size: int = Field(ge=1)
    veg_count: int = Field(ge=0)
    max_per_person_paise: int | None = Field(default=None, ge=0, le=1_000_000)

    @field_validator("party_size")
    @classmethod
    def _party_size_limit(cls, value: int) -> int:
        if value > get_settings().group_max_party_size:
            raise ValueError("party_size is above the configured limit")
        return value

    @model_validator(mode="after")
    def _veg_within_party(self) -> "GroupFilters":
        if self.veg_count > self.party_size:
            raise ValueError("veg_count cannot exceed party_size")
        return self


class GroupPlanRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=300)
    drop_id: int | None = Field(default=None, ge=1)

    @field_validator("prompt")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Describe the group's meal request.")
        return trimmed


class GroupSuggestionOut(BaseModel):
    meal_id: int
    meal_name: str
    is_veg: bool
    quantity: int
    unit_price_paise: int
    subtotal_paise: int


class GroupPlanOut(BaseModel):
    mode: AiMode
    drop_id: int | None = None
    filters: GroupFilters
    feasible: bool
    restaurant_id: int | None
    restaurant_name: str | None
    suggestions: list[GroupSuggestionOut]
    item_total_paise: int
    discount_total_paise: int
    delivery_fee_paise: int
    total_payable_paise: int
    per_person_paise: int
    explanation: str
    adapter_source: str = "stub"
    simulated: bool = True
