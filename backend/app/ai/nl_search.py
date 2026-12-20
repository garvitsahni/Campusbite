"""Natural-language search -> strict SearchFilters (PRD F8, ARCHITECTURE section 6)."""

from __future__ import annotations

from pydantic import ValidationError

from app.ai import client, fallbacks
from app.schemas.ai import AiMode, SearchFilters

PROMPT = """Convert the student's food search query into structured FitFuel filters.
Return ONLY a JSON object with these keys:
- diet: "veg", "egg", "nonveg" or null
- max_price_paise: integer paise or null (convert rupees to paise, e.g. 120 rupees -> 12000)
- min_protein_g: integer grams or null
- max_calories: integer kcal or null
Use null for anything the query does not mention. Do not invent preferences.
Query: {query}"""


def parse_filters(query: str) -> tuple[SearchFilters, AiMode]:
    fallback = fallbacks.parse_search_filters(query)
    result = client.generate(PROMPT.format(query=query.strip()), schema=SearchFilters)
    if result:
        try:
            validated = SearchFilters.model_validate_json(result)
        except (ValidationError, ValueError):
            validated = None
        if validated is not None:
            return validated, "ai_assisted"
    return fallback, "rule_based"
