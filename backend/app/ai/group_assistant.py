"""AI group assistant filters and explanation (PRD F12).

The LLM only converts free text into strict filters and explains the
deterministic plan. All filtering, ranking and totals live in
`app.engines.group_plan`.
"""

from __future__ import annotations

import json

from pydantic import ValidationError

from app.ai import client, fallbacks
from app.schemas.ai import AiMode, GroupFilters

PROMPT = """Convert the student's group meal request into strict structured filters.
Return ONLY a JSON object with these keys:
- party_size: integer number of people (1 to the configured party limit)
- veg_count: integer number of vegetarian people (0 to party_size)
- max_per_person_paise: integer paise per-person budget, or null (convert rupees to paise, e.g. 150 rupees -> 15000)
Use null for a budget that is not mentioned. Do not invent preferences or dishes.
Request: {prompt}"""

EXPLAIN_PROMPT = """You explain a deterministic group meal plan.
Use ONLY the facts in the JSON below. Do not invent dishes, numbers, ratings or
student identities. Do not recalculate prices, discounts or totals; repeat only
values present in the facts. Do not include currency symbols; money values are
integer paise. Write 2-3 plain sentences (no markdown).

FACTS:
{facts}"""


def parse_filters(prompt: str) -> tuple[GroupFilters, AiMode]:
    fallback = fallbacks.parse_group_filters(prompt)
    result = client.generate(
        PROMPT.format(prompt=prompt.strip()), schema=GroupFilters
    )
    if result:
        try:
            validated = GroupFilters.model_validate_json(result)
        except (ValidationError, ValueError):
            validated = None
        if validated is not None:
            return validated, "ai_assisted"
    return fallback, "rule_based"


def explain_plan(facts: dict) -> tuple[str, AiMode]:
    fallback = fallbacks.explain_group_plan(facts)
    prompt = EXPLAIN_PROMPT.format(
        facts=json.dumps(facts, sort_keys=True, separators=(",", ":"))
    )
    result = client.generate(prompt)
    if result:
        cleaned = result.strip()
        if cleaned and len(cleaned) <= 800 and not cleaned.startswith(("{", "[")):
            return cleaned, "ai_assisted"
    return fallback, "rule_based"
