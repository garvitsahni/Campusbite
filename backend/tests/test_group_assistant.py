"""AI group assistant tests (PRD F12): fallback parser, engine wiring, API modes."""

from __future__ import annotations

import json
from datetime import datetime, timedelta

import pytest
from sqlalchemy import select

from app.ai import client as ai_client
from app.ai import fallbacks
from app.config import Settings
from app.models import GroupDrop, PickupPoint
from app.schemas.ai import GroupFilters

NOW = datetime(2026, 12, 16, 6, 30)


def _open_campus_drop(db) -> GroupDrop:
    drop = db.scalar(
        select(GroupDrop)
        .join(PickupPoint, GroupDrop.pickup_point_id == PickupPoint.id)
        .where(PickupPoint.campus_id == 1, GroupDrop.status == "open")
        .order_by(GroupDrop.id)
    )
    assert drop is not None
    return drop


def test_fallback_group_parser_handles_required_phrases():
    assert fallbacks.parse_group_filters(
        "4 of us, 2 veg, under 150 each"
    ) == GroupFilters(
        party_size=4, veg_count=2, max_per_person_paise=15000
    )
    assert fallbacks.parse_group_filters(
        "Party of 6, 3 vegetarians, under \u20b9120 per person"
    ) == GroupFilters(
        party_size=6, veg_count=3, max_per_person_paise=12000
    )
    assert fallbacks.parse_group_filters(
        "two of us are veg, budget 180 each"
    ) == GroupFilters(
        party_size=2, veg_count=2, max_per_person_paise=18000
    )
    assert fallbacks.parse_group_filters(
        "4 friends, all veg"
    ) == GroupFilters(
        party_size=4, veg_count=4, max_per_person_paise=None
    )
    assert fallbacks.parse_group_filters(
        "under 500 calories"
    ).max_per_person_paise is None


def test_fallback_group_parser_clamps_veg_and_party_size():
    assert fallbacks.parse_group_filters("2 of us, 4 veg") == GroupFilters(
        party_size=2, veg_count=2, max_per_person_paise=None
    )
    assert fallbacks.parse_group_filters("15 of us").party_size == 10
    assert fallbacks.parse_group_filters("we are 3, no veg").veg_count == 0


def test_group_filters_schema_is_strict():
    with pytest.raises(Exception):
        GroupFilters.model_validate(
            {"party_size": 4, "veg_count": 2, "extra": True}
        )
    with pytest.raises(Exception):
        GroupFilters.model_validate(
            {"party_size": 4, "veg_count": 5, "max_per_person_paise": None}
        )
    with pytest.raises(Exception):
        GroupFilters.model_validate(
            {"party_size": 4, "veg_count": 2, "max_per_person_paise": "15000"}
        )


def test_api_group_plan_key_unset_uses_rule_based_and_records_adapter_call(
    client, aarav, db, monkeypatch
):
    _token, headers, _student = aarav
    drop = _open_campus_drop(db)
    monkeypatch.setattr(
        ai_client, "get_settings", lambda: Settings(gemini_api_key=None)
    )
    monkeypatch.setattr(
        ai_client.httpx,
        "post",
        lambda *args, **kwargs: pytest.fail("HTTP must not be called without a key"),
    )
    response = client.post(
        "/api/ai/group-plan",
        json={"prompt": "4 of us, 2 veg, under 150 each", "drop_id": drop.id},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "rule_based"
    assert body["drop_id"] == drop.id
    assert body["filters"] == {
        "party_size": 4,
        "veg_count": 2,
        "max_per_person_paise": 15000,
    }
    assert body["feasible"] is True
    assert body["adapter_source"] == "stub"
    assert body["simulated"] is True
    assert body["restaurant_id"] == drop.provider_id
    total_qty = sum(item["quantity"] for item in body["suggestions"])
    assert total_qty == 4
    veg_qty = sum(
        item["quantity"] for item in body["suggestions"] if item["is_veg"]
    )
    assert veg_qty >= 2
    assert body["item_total_paise"] == sum(
        item["subtotal_paise"] for item in body["suggestions"]
    )
    assert (
        body["total_payable_paise"]
        == body["item_total_paise"]
        - body["discount_total_paise"]
        + body["delivery_fee_paise"]
    )
    assert body["per_person_paise"] <= 15000
    assert body["suggestions"][0]["meal_id"]
    assert "4 people (2 veg)" in body["explanation"]

    activity = client.get("/api/mcp/activity", params={"limit": 5}).json()
    assert activity[0]["tool_name"] == "get_restaurant_menu"
    assert activity[0]["arguments"]["restaurantId"] == drop.provider_id
    assert activity[0]["source"] == "stub"


def test_api_group_plan_without_drop_uses_adapter_search(
    client, aarav, monkeypatch
):
    _token, headers, _student = aarav
    monkeypatch.setattr(
        ai_client, "get_settings", lambda: Settings(gemini_api_key=None)
    )
    response = client.post(
        "/api/ai/group-plan",
        json={"prompt": "2 of us, 1 veg, under 200 each"},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["drop_id"] is None
    assert body["mode"] == "rule_based"
    assert body["feasible"] is True
    assert body["restaurant_name"]
    assert len({item["meal_id"] for item in body["suggestions"]}) >= 1
    activity = client.get("/api/mcp/activity", params={"limit": 5}).json()
    assert activity[0]["tool_name"] == "search_restaurants"
    assert activity[0]["arguments"]["query"] == "tiffin"


def test_api_group_plan_ai_assisted_with_mocked_client(
    client, aarav, db, monkeypatch
):
    _token, headers, student = aarav
    drop = _open_campus_drop(db)
    prompts: list[str] = []

    def fake_generate(prompt, schema=None):
        prompts.append(prompt)
        if schema is not None:
            return json.dumps(
                {
                    "party_size": 3,
                    "veg_count": 1,
                    "max_per_person_paise": 12000,
                }
            )
        return "The deterministic planner picked the cheapest fitting meals."

    monkeypatch.setattr(ai_client, "generate", fake_generate)
    response = client.post(
        "/api/ai/group-plan",
        json={"prompt": "3 friends, one veg, 120 each", "drop_id": drop.id},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "ai_assisted"
    assert body["filters"] == {
        "party_size": 3,
        "veg_count": 1,
        "max_per_person_paise": 12000,
    }
    assert body["per_person_paise"] <= 12000
    assert sum(item["quantity"] for item in body["suggestions"]) == 3
    assert body["explanation"] == (
        "The deterministic planner picked the cheapest fitting meals."
    )
    assert len(prompts) == 2
    assert student["name"] not in prompts[0]
    assert student["email"] not in prompts[0]
    assert student["name"] not in prompts[1]


def test_api_group_plan_garbage_falls_back_to_rule_based(
    client, aarav, db, monkeypatch
):
    _token, headers, _student = aarav
    drop = _open_campus_drop(db)
    calls: list[str] = []

    def fake_generate(prompt, schema=None):
        calls.append(prompt)
        return "not json at all"

    monkeypatch.setattr(ai_client, "generate", fake_generate)
    response = client.post(
        "/api/ai/group-plan",
        json={"prompt": "4 of us, 2 veg, under 150 each", "drop_id": drop.id},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "rule_based"
    assert body["filters"]["party_size"] == 4
    # Parse failed -> only the LLM parse call was made; explanation is fallback.
    assert len(calls) == 1
    assert "4 people (2 veg)" in body["explanation"]


def test_api_group_plan_infeasible_budget_returns_empty_plan(
    client, aarav, db, monkeypatch
):
    _token, headers, _student = aarav
    drop = _open_campus_drop(db)
    monkeypatch.setattr(
        ai_client, "get_settings", lambda: Settings(gemini_api_key=None)
    )
    response = client.post(
        "/api/ai/group-plan",
        json={"prompt": "4 of us, 4 veg, under 20 each", "drop_id": drop.id},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["feasible"] is False
    assert body["suggestions"] == []
    assert body["total_payable_paise"] == 0
    assert "No combination" in body["explanation"]


def test_api_group_plan_errors_and_foreign_drop(client, aarav, db):
    _token, headers, _student = aarav
    assert (
        client.post("/api/ai/group-plan", json={"prompt": "4 of us"}).status_code
        == 401
    )
    assert (
        client.post(
            "/api/ai/group-plan", json={"prompt": "   "}, headers=headers
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/ai/group-plan",
            json={"prompt": "4 of us", "drop_id": 99999},
            headers=headers,
        ).status_code
        == 404
    )
    # A drop whose pickup point is on another campus is not visible to this student.
    pickup = db.scalar(select(PickupPoint).where(PickupPoint.campus_id == 2))
    assert pickup is not None
    foreign = GroupDrop(
        provider_id=9,
        pickup_point_id=pickup.id,
        window_start=NOW + timedelta(hours=3),
        window_end=NOW + timedelta(hours=4),
        cutoff_at=NOW + timedelta(hours=2),
        status="open",
    )
    db.add(foreign)
    db.commit()
    response = client.post(
        "/api/ai/group-plan",
        json={"prompt": "4 of us", "drop_id": foreign.id},
        headers=headers,
    )
    assert response.status_code == 404
