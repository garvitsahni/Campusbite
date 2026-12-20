"""AI review summary with deterministic fallback (PRD F8, ARCHITECTURE section 6)."""

from __future__ import annotations

import json

from app.ai import client, fallbacks
from app.schemas.ai import AiMode

PROMPT = """You summarize verified student reviews for a campus food provider.
Use ONLY the facts in the JSON below. Do not invent dishes, numbers, quotes or \
student identities. Do not calculate new statistics; you may repeat values from \
the facts. Write 2-3 plain sentences (no markdown) summarizing what students \
liked and what could improve. If published_review_count is 0, say there are no \
published reviews yet.

FACTS:
{facts}"""


def summarize_reviews(facts: dict) -> tuple[str, AiMode]:
    fallback = fallbacks.summarize_reviews(facts)
    if int(facts["published_review_count"]) == 0:
        return fallback, "rule_based"
    prompt = PROMPT.format(facts=json.dumps(facts, sort_keys=True, separators=(",", ":")))
    result = client.generate(prompt)
    if result:
        cleaned = result.strip()
        if cleaned and len(cleaned) <= 1200:
            return cleaned, "ai_assisted"
    return fallback, "rule_based"
