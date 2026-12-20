"""Pydantic contracts for the AI layer (ARCHITECTURE section 4 and 6)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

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
