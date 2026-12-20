"""AI explanation for a deterministic recommendation (PRD F8)."""

from __future__ import annotations

import json

from app.ai import client, fallbacks
from app.schemas.ai import AiMode

PROMPT = """You explain why a meal was recommended to a student.
Use ONLY the facts in the JSON below. Do not invent dishes, numbers, ratings or \
student identities. Do not recalculate scores or change the ranking; you may \
repeat values from the facts. Do not include currency symbols. Write 2-3 plain \
sentences (no markdown) explaining what the score components mean in plain \
language.

FACTS:
{facts}"""


def explain_recommendation(facts: dict) -> tuple[str, AiMode]:
    fallback = fallbacks.explain_recommendation(facts)
    prompt = PROMPT.format(facts=json.dumps(facts, sort_keys=True, separators=(",", ":")))
    result = client.generate(prompt)
    if result:
        cleaned = result.strip()
        if cleaned and len(cleaned) <= 1200:
            return cleaned, "ai_assisted"
    return fallback, "rule_based"
