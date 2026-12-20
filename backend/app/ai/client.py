"""Single Gemini adapter (ARCHITECTURE section 6).

`generate(prompt, schema?) -> str | None` returns `None` on a missing key,
timeout, HTTP error or malformed response so callers always take the
deterministic fallback path. The API key is sent in a header and is never
logged or embedded in an exception message.
"""

from __future__ import annotations

import json
from typing import Any

import httpx
from pydantic import BaseModel

from app.config import get_settings

GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def _schema_json(schema: type[BaseModel] | dict[str, Any]) -> dict[str, Any]:
    if isinstance(schema, type) and issubclass(schema, BaseModel):
        return schema.model_json_schema()
    return schema


def generate(
    prompt: str, schema: type[BaseModel] | dict[str, Any] | None = None
) -> str | None:
    settings = get_settings()
    api_key = (settings.gemini_api_key or "").strip()
    if not api_key:
        return None
    if not prompt.strip():
        return None

    text = prompt
    generation_config: dict[str, Any] = {
        "temperature": 0.1,
        "maxOutputTokens": 512,
    }
    if schema is not None:
        generation_config["responseMimeType"] = "application/json"
        text = (
            f"{prompt}\n\nReturn ONLY a JSON object matching this schema "
            "(no markdown, no commentary):\n"
            f"{json.dumps(_schema_json(schema), sort_keys=True, separators=(',', ':'))}"
        )

    body = {
        "contents": [{"role": "user", "parts": [{"text": text}]}],
        "generationConfig": generation_config,
    }
    url = GEMINI_ENDPOINT.format(model=settings.gemini_model)
    try:
        response = httpx.post(
            url,
            headers={
                "x-goog-api-key": api_key,
                "Content-Type": "application/json",
            },
            json=body,
            timeout=settings.gemini_timeout_seconds,
        )
        response.raise_for_status()
        payload = response.json()
        result = payload["candidates"][0]["content"]["parts"][0]["text"]
    except Exception:
        return None
    if not isinstance(result, str):
        return None
    result = result.strip()
    return result or None
