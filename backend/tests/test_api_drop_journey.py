"""Campus Drops hero journey tests (PRD F11)."""

from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import select

from app.models import Meal, PickupPoint, Student

NOW = datetime(2026, 12, 16, 6, 30)


def _call_mcp(client, headers, tool_name: str, arguments: dict | None = None):
    response = client.post(
        f"/api/mcp/tools/{tool_name}",
        json=arguments or {},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    return response.json()["result"]


def _student_headers(client, db, name: str) -> tuple[dict[str, str], dict]:
    student = db.scalar(select(Student).where(Student.name == name))
    assert student is not None
    verified = client.post(
        "/api/auth/verify-email",
        json={"campus_id": student.campus_id, "email": student.email},
    )
    assert verified.status_code == 200, verified.text
    body = verified.json()
    return {"Authorization": f"Bearer {body['token']}"}, body["student"]


def test_host_starts_drop_via_adapter_and_shares_it(client, aarav, db):
    _token, headers, student = aarav

    addresses = _call_mcp(client, headers, "get_addresses", {})
    assert addresses["source"] == "stub" and addresses["simulated"] is True
    pickup_id = addresses["resolution"]["default_address_id"]
    assert pickup_id is not None

    search = _call_mcp(
        client,
        headers,
        "search_restaurants",
        {"query": "tiffin", "addressId": pickup_id},
    )
    assert search["restaurants"], search
    restaurant = search["restaurants"][0]

    menu = _call_mcp(
        client,
        headers,
        "get_restaurant_menu",
        {"restaurantId": restaurant["id"], "addressId": pickup_id},
    )
    assert menu["categories"]
    assert any(item["id"] for cat in menu["categories"] for item in cat["items"])

    payload = {
        "provider_id": restaurant["id"],
        "pickup_point_id": pickup_id,
        "window_start": (NOW + timedelta(hours=3)).isoformat(),
        "window_end": (NOW + timedelta(hours=4)).isoformat(),
        "cutoff_at": (NOW + timedelta(hours=2)).isoformat(),
    }
    created = client.post("/api/drops", json=payload, headers=headers)
    assert created.status_code == 201, created.text
    drop = created.json()
    assert drop["status"] == "open"
    assert drop["participants_count"] == 0
    assert drop["host_student_id"] == student["id"]
    assert drop["host_name"] == student["name"]
    assert drop["shared_cart"]["items"] == []
    assert drop["shared_cart"]["item_total_paise"] == 0
    assert drop["shared_cart"]["cap"]["cap_paise"] == 100000
    assert drop["shared_cart"]["cap"]["exceeded"] is False
    assert drop["bill"]["lines"] == []
    assert drop["bill"]["total_payable_paise"] == 0
    assert drop["viewer"] is None
    assert drop["provider_id"] == restaurant["id"]

    # The unauthenticated GET matches the create payload (no viewer fields leak).
    public = client.get(f"/api/drops/{drop['id']}")
    assert public.status_code == 200
    assert public.json() == drop

    activity = client.get("/api/mcp/activity", params={"limit": 10}).json()
    assert [row["tool_name"] for row in activity[:3]] == [
        "get_restaurant_menu",
        "search_restaurants",
        "get_addresses",
    ]
    assert all(row["source"] == "stub" for row in activity)


def test_create_drop_rejects_foreign_pickup_and_kitchen(client, aarav, db):
    _token, headers, _student = aarav
    payload = {
        "provider_id": 1,
        "pickup_point_id": 1,
        "window_start": (NOW + timedelta(hours=3)).isoformat(),
        "window_end": (NOW + timedelta(hours=4)).isoformat(),
        "cutoff_at": (NOW + timedelta(hours=2)).isoformat(),
    }
    # Demo Institute of Technology pickup point is not on Aarav's campus.
    foreign_pickup = db.get(PickupPoint, 3)
    assert foreign_pickup is not None and foreign_pickup.campus_id != 1
    bad_pickup = dict(payload, pickup_point_id=foreign_pickup.id)
    assert client.post("/api/drops", json=bad_pickup, headers=headers).status_code == 404

    # Provider 3 only serves campus 1, but provider 9 serves campus 2 only;
    # a campus-1 host cannot start a drop from provider 9.
    bad_provider = dict(payload, provider_id=9)
    response = client.post("/api/drops", json=bad_provider, headers=headers)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "PROVIDER_NOT_ON_CAMPUS"


def test_friend_joins_shared_cart_split_tracking_and_cap_warning(
    client, aarav, db
):
    _token, host_headers, host = aarav
    payload = {
        "provider_id": 1,
        "pickup_point_id": 1,
        "window_start": (NOW + timedelta(hours=3)).isoformat(),
        "window_end": (NOW + timedelta(hours=4)).isoformat(),
        "cutoff_at": (NOW + timedelta(hours=2)).isoformat(),
    }
    created = client.post("/api/drops", json=payload, headers=host_headers)
    assert created.status_code == 201, created.text
    drop_id = created.json()["id"]

    friend_headers, friend = _student_headers(client, db, "Diya Patel")
    expensive = max(
        db.scalars(select(Meal).where(Meal.provider_id == 1)), key=lambda m: m.price_paise
    )
    joined = client.post(
        f"/api/drops/{drop_id}/join",
        json={"items": [{"meal_id": expensive.id, "qty": 10}]},
        headers=friend_headers,
    )
    assert joined.status_code == 200, joined.text
    joined_body = joined.json()
    assert joined_body["simulated"] is True
    joined_drop = joined_body["drop"]

    # Shared cart fills from the friend's items and warns above the cap.
    assert joined_drop["host_student_id"] == host["id"]
    assert joined_drop["host_name"] == host["name"]
    shared = joined_drop["shared_cart"]
    assert shared["item_count"] == 10
    assert shared["items"] == [
        {
            "meal_id": expensive.id,
            "meal_name": expensive.name,
            "qty": 10,
            "price_paise": expensive.price_paise,
            "subtotal_paise": expensive.price_paise * 10,
            "diet": expensive.diet,
        }
    ]
    assert shared["item_total_paise"] == expensive.price_paise * 10
    expected_payable = expensive.price_paise * 10 + 3000
    assert shared["total_payable_paise"] == expected_payable > 100000
    assert shared["cap"]["cap_paise"] == 100000
    assert shared["cap"]["exceeded"] is True
    assert shared["cap"]["over_by_paise"] == expected_payable - 100000
    assert shared["cap"]["warning"]
    assert "cap" in shared["cap"]["warning"].lower()

    bill = joined_drop["bill"]
    assert bill["participants_count"] == 1
    assert bill["item_total_paise"] == expensive.price_paise * 10
    assert bill["discount_total_paise"] == 0
    assert bill["delivery_fee_paise"] == 3000
    assert bill["total_payable_paise"] == expected_payable
    assert bill["cap"]["exceeded"] is True
    assert len(bill["lines"]) == 1
    line = bill["lines"][0]
    assert line["student_id"] == friend["id"]
    assert line["student_name"] == "Diya Patel"
    assert line["is_host"] is False
    assert line["subtotal_paise"] == expensive.price_paise * 10
    assert line["delivery_fee_share_paise"] == 3000
    assert line["payable_paise"] == expected_payable
    assert line["items"][0]["meal_id"] == expensive.id

    # Host sees the same shared cart, split and warning, with no viewer block.
    host_view = client.get(f"/api/drops/{drop_id}", headers=host_headers).json()
    assert host_view["viewer"] is None
    assert host_view["shared_cart"] == shared
    assert host_view["bill"] == bill

    # Tracking requires participation; friend tracks their order via the adapter.
    assert client.get(f"/api/drops/{drop_id}/tracking").status_code == 401
    tracking = client.get(
        f"/api/drops/{drop_id}/tracking", headers=friend_headers
    )
    assert tracking.status_code == 200, tracking.text
    track_body = tracking.json()
    assert track_body["source"] == "stub" and track_body["simulated"] is True
    assert track_body["drop_status"] == "open"
    assert len(track_body["orders"]) == 1
    assert track_body["orders"][0]["order_status"] == "CONFIRMED"

    other_headers, _other = _student_headers(client, db, "Rohan Mehta")
    assert (
        client.get(
            f"/api/drops/{drop_id}/tracking", headers=other_headers
        ).status_code
        == 403
    )

    # Host advances the simulated order; only the host can do this.
    assert (
        client.post(f"/api/drops/{drop_id}/advance", headers=friend_headers).status_code
        == 403
    )
    stages = [
        ("locked", "PREPARING"),
        ("ready", "READY_FOR_PICKUP"),
        ("collected", "DELIVERED"),
    ]
    for drop_status, tracked_status in stages:
        advanced = client.post(
            f"/api/drops/{drop_id}/advance", headers=host_headers
        )
        assert advanced.status_code == 200, advanced.text
        assert advanced.json()["status"] == drop_status
        host_tracking = client.get(
            f"/api/drops/{drop_id}/tracking", headers=host_headers
        ).json()
        assert host_tracking["drop_status"] == drop_status
        assert host_tracking["orders"][0]["order_status"] == tracked_status
        friend_tracking = client.get(
            f"/api/drops/{drop_id}/tracking", headers=friend_headers
        ).json()
        assert friend_tracking["orders"][0]["order_status"] == tracked_status

    # Activity records the adapter tool calls made by the tracking endpoint.
    activity = client.get("/api/mcp/activity", params={"limit": 50}).json()
    tracking_rows = [row for row in activity if row["tool_name"] == "track_food_order"]
    assert len(tracking_rows) >= 7
    assert all(row["source"] == "stub" for row in tracking_rows)
