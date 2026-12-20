"""Phase 6 AI layer tests: adapter failure modes, fallbacks and API modes."""

from __future__ import annotations

import json

import httpx
import pytest

from app.ai import client as ai_client
from app.ai import fallbacks
from app.config import Settings
from app.schemas.ai import SearchFilters

SECRET_KEY = "test-secret-key-never-logged"


class FakeResponse:
    def __init__(self, payload: dict) -> None:
        self._payload = payload

    def raise_for_status(self) -> None:
        return None

    def json(self) -> dict:
        return self._payload


# --- ai/client.py adapter ---------------------------------------------------


def test_generate_returns_none_when_key_is_unset(monkeypatch):
    monkeypatch.setattr(ai_client, "get_settings", lambda: Settings(gemini_api_key=None))
    monkeypatch.setattr(
        ai_client.httpx,
        "post",
        lambda *args, **kwargs: pytest.fail("HTTP must not be called without a key"),
    )
    assert ai_client.generate("hello") is None


def test_generate_returns_text_from_valid_gemini_payload(monkeypatch):
    captured: dict = {}

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured["headers"] = kwargs["headers"]
        captured["timeout"] = kwargs["timeout"]
        return FakeResponse(
            {"candidates": [{"content": {"parts": [{"text": "  hello world  "}]}}]}
        )

    monkeypatch.setattr(
        ai_client,
        "get_settings",
        lambda: Settings(gemini_api_key=SECRET_KEY, gemini_timeout_seconds=5.0),
    )
    monkeypatch.setattr(ai_client.httpx, "post", fake_post)
    assert ai_client.generate("ping") == "hello world"
    assert captured["headers"]["x-goog-api-key"] == SECRET_KEY
    assert SECRET_KEY not in captured["url"]
    assert captured["timeout"] == 5.0


def test_generate_timeout_returns_none_and_never_logs_key(monkeypatch, caplog):
    def fake_post(*args, **kwargs):
        raise httpx.TimeoutException(f"timed out using {SECRET_KEY}")

    monkeypatch.setattr(
        ai_client, "get_settings", lambda: Settings(gemini_api_key=SECRET_KEY)
    )
    monkeypatch.setattr(ai_client.httpx, "post", fake_post)
    assert ai_client.generate("ping") is None
    assert SECRET_KEY not in caplog.text


def test_generate_http_error_or_malformed_payload_returns_none(monkeypatch):
    monkeypatch.setattr(
        ai_client, "get_settings", lambda: Settings(gemini_api_key=SECRET_KEY)
    )

    def http_error(*args, **kwargs):
        raise httpx.ConnectError("network down")

    monkeypatch.setattr(ai_client.httpx, "post", http_error)
    assert ai_client.generate("ping") is None

    monkeypatch.setattr(
        ai_client.httpx,
        "post",
        lambda *args, **kwargs: FakeResponse({"unexpected": True}),
    )
    assert ai_client.generate("ping") is None


# --- deterministic fallback parser -----------------------------------------


def test_fallback_parser_handles_required_phrases():
    high = fallbacks.parse_search_filters("high protein veg under 120")
    assert high == SearchFilters(
        diet="veg",
        max_price_paise=12000,
        min_protein_g=25,
        max_calories=None,
    )
    nonveg = fallbacks.parse_search_filters("non veg under ₹150")
    assert nonveg.diet == "nonveg"
    assert nonveg.max_price_paise == 15000
    protein = fallbacks.parse_search_filters("protein")
    assert protein.min_protein_g == 15
    assert protein.diet is None
    assert protein.max_price_paise is None
    calories = fallbacks.parse_search_filters("under 500 calories")
    assert calories.max_calories == 500
    assert calories.max_price_paise is None
    veg = fallbacks.parse_search_filters("veg")
    assert veg.diet == "veg"
    assert veg.max_price_paise is None


def test_fallback_summary_for_provider_with_no_reviews():
    text = fallbacks.summarize_reviews(
        {
            "provider": {"name": "Empty Kitchen"},
            "published_review_count": 0,
            "averages": {"overall": 0, "taste": 0, "portion": 0, "value": 0},
            "aspect_counts": {},
        }
    )
    assert "No published reviews yet" in text


def test_search_filters_schema_is_strict():
    with pytest.raises(Exception):
        SearchFilters.model_validate({"diet": "keto"})
    with pytest.raises(Exception):
        SearchFilters.model_validate({"max_price_paise": "12000"})
    with pytest.raises(Exception):
        SearchFilters.model_validate({"max_price_paise": True})
    with pytest.raises(Exception):
        SearchFilters.model_validate({"unexpected": 1})


# --- API tests: (1) key unset ----------------------------------------------


def test_api_key_unset_uses_rule_based_for_all_three_features(client, monkeypatch):
    monkeypatch.setattr(ai_client, "get_settings", lambda: Settings(gemini_api_key=None))
    monkeypatch.setattr(
        ai_client.httpx,
        "post",
        lambda *args, **kwargs: pytest.fail("HTTP must not be called without a key"),
    )

    summary = client.get("/api/ai/summary/3")
    assert summary.status_code == 200, summary.text
    summary_body = summary.json()
    assert summary_body["mode"] == "rule_based"
    assert summary_body["provider_id"] == 3
    assert summary_body["review_count"] > 0
    assert summary_body["summary"]
    assert summary_body["simulated"] is False

    rec = client.get("/api/recommendations", params={"campus_id": 1, "diet": "veg", "limit": 1})
    top_meal_id = rec.json()[0]["meal"]["id"]
    explain = client.get(
        "/api/ai/explain",
        params={"meal_id": top_meal_id, "campus_id": 1, "diet": "veg"},
    )
    assert explain.status_code == 200, explain.text
    explain_body = explain.json()
    assert explain_body["mode"] == "rule_based"
    assert explain_body["meal_id"] == top_meal_id
    assert explain_body["reason"]
    assert "#1" in explain_body["reason"]

    search = client.post(
        "/api/ai/search",
        json={"query": "high protein veg under 120", "campus_id": 1},
    )
    assert search.status_code == 200, search.text
    search_body = search.json()
    assert search_body["mode"] == "rule_based"
    assert search_body["filters"] == {
        "diet": "veg",
        "max_price_paise": 12000,
        "min_protein_g": 25,
        "max_calories": None,
    }
    assert search_body["results"]
    assert all(
        meal["diet"] == "veg"
        and meal["price_paise"] <= 12000
        and meal["protein_g"] is not None
        and meal["protein_g"] >= 25
        for meal in search_body["results"]
    )
    ratios = [
        meal["protein_per_rupee"]
        for meal in search_body["results"]
        if meal["protein_per_rupee"] is not None
    ]
    assert ratios == sorted(ratios, reverse=True)
    assert search_body["explanation"]


# --- API tests: (2) client returns valid JSON / text -----------------------


def test_api_ai_assisted_when_client_returns_valid_output(client, monkeypatch):
    monkeypatch.setattr(
        ai_client,
        "generate",
        lambda prompt, schema=None: json.dumps(
            {
                "diet": "egg",
                "max_price_paise": 12000,
                "min_protein_g": 20,
                "max_calories": None,
            }
        ),
    )
    search = client.post(
        "/api/ai/search", json={"query": "eggs around 120", "campus_id": 1}
    )
    assert search.status_code == 200, search.text
    body = search.json()
    assert body["mode"] == "ai_assisted"
    assert body["filters"]["diet"] == "egg"
    assert body["filters"]["max_price_paise"] == 12000
    assert body["results"]
    assert all(meal["diet"] == "egg" for meal in body["results"])
    assert all(meal["price_paise"] <= 12000 for meal in body["results"])
    assert all(
        meal["protein_g"] is not None and meal["protein_g"] >= 20
        for meal in body["results"]
    )

    monkeypatch.setattr(
        ai_client, "generate", lambda prompt, schema=None: "Students enjoy the taste."
    )
    summary = client.get("/api/ai/summary/3")
    assert summary.status_code == 200
    assert summary.json()["mode"] == "ai_assisted"
    assert summary.json()["summary"] == "Students enjoy the taste."

    rec = client.get("/api/recommendations", params={"campus_id": 1, "diet": "veg", "limit": 1})
    top_meal_id = rec.json()[0]["meal"]["id"]
    explain = client.get(
        "/api/ai/explain", params={"meal_id": top_meal_id, "campus_id": 1, "diet": "veg"}
    )
    assert explain.status_code == 200
    assert explain.json()["mode"] == "ai_assisted"
    assert explain.json()["reason"] == "Students enjoy the taste."


# --- API tests: (3) client returns garbage ---------------------------------


@pytest.mark.parametrize(
    "garbage",
    [
        "this is not json",
        '{"diet":"keto"}',
        '{"max_price_paise":"12000"}',
        '{"unexpected":1}',
        "[1,2,3]",
        "",
    ],
)
def test_api_search_garbage_falls_back_to_rule_based_parser(client, monkeypatch, garbage):
    monkeypatch.setattr(ai_client, "generate", lambda prompt, schema=None: garbage)
    response = client.post(
        "/api/ai/search", json={"query": "veg under 100", "campus_id": 1}
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "rule_based"
    assert body["filters"] == {
        "diet": "veg",
        "max_price_paise": 10000,
        "min_protein_g": None,
        "max_calories": None,
    }
    assert body["results"]
    assert all(meal["diet"] == "veg" and meal["price_paise"] <= 10000 for meal in body["results"])


# --- API tests: (4) client times out ---------------------------------------


def test_api_timeout_returns_rule_based_fallback(client, monkeypatch):
    # Key IS set, but the real adapter's HTTP call times out -> generate() returns
    # None and every feature takes its deterministic fallback path.
    monkeypatch.setattr(
        ai_client, "get_settings", lambda: Settings(gemini_api_key=SECRET_KEY)
    )

    def fake_post(*args, **kwargs):
        raise httpx.TimeoutException("timed out")

    monkeypatch.setattr(ai_client.httpx, "post", fake_post)

    summary = client.get("/api/ai/summary/3")
    assert summary.status_code == 200
    assert summary.json()["mode"] == "rule_based"
    assert "published student reviews" in summary.json()["summary"]

    rec = client.get("/api/recommendations", params={"campus_id": 1, "diet": "veg", "limit": 1})
    top_meal_id = rec.json()[0]["meal"]["id"]
    explain = client.get(
        "/api/ai/explain", params={"meal_id": top_meal_id, "campus_id": 1, "diet": "veg"}
    )
    assert explain.status_code == 200
    assert explain.json()["mode"] == "rule_based"
    assert "deterministic recommendation score" in explain.json()["reason"]

    search = client.post(
        "/api/ai/search", json={"query": "high protein veg under 120", "campus_id": 1}
    )
    assert search.status_code == 200
    assert search.json()["mode"] == "rule_based"
    assert search.json()["filters"]["diet"] == "veg"


# --- prompt facts privacy and validation -----------------------------------


def test_prompts_never_include_student_emails_or_names(client, monkeypatch):
    prompts: list[str] = []

    def capture(prompt, schema=None):
        prompts.append(prompt)
        if schema is not None:
            return '{"diet":"veg","max_price_paise":12000,"min_protein_g":25,"max_calories":null}'
        return "Mocked response."

    monkeypatch.setattr(ai_client, "generate", capture)
    assert client.get("/api/ai/summary/3").status_code == 200
    rec = client.get("/api/recommendations", params={"campus_id": 1, "diet": "veg", "limit": 1})
    top_meal_id = rec.json()[0]["meal"]["id"]
    assert (
        client.get(
            "/api/ai/explain",
            params={"meal_id": top_meal_id, "campus_id": 1, "diet": "veg"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/ai/search", json={"query": "high protein veg under 120", "campus_id": 1}
        ).status_code
        == 200
    )
    assert len(prompts) == 3
    summary_prompt = prompts[0]
    assert "FACTS:" in summary_prompt
    facts_json = summary_prompt.split("FACTS:\n", 1)[1].strip()
    facts = json.loads(facts_json)
    assert "student" not in json.dumps(facts).lower()
    for prompt in prompts:
        assert "@" not in prompt
        assert "aarav" not in prompt.lower()


def test_ai_error_cases(client):
    assert client.get("/api/ai/summary/999").status_code == 404
    assert client.get("/api/ai/explain", params={"meal_id": 99999}).status_code == 404
    assert client.get("/api/ai/explain").status_code == 422
    assert client.get("/api/ai/explain", params={"meal_id": 1, "diet": "keto"}).status_code == 422
    blank = client.post("/api/ai/search", json={"query": "   "})
    assert blank.status_code == 422
    assert blank.json()["error"]["code"] == "VALIDATION_ERROR"
    missing_campus = client.post(
        "/api/ai/search", json={"query": "veg", "campus_id": 999}
    )
    assert missing_campus.status_code == 404
