"""API tests: single-meal cart orders (preview, simulated checkout, delivery)."""

from __future__ import annotations


def _meals(client, provider_id: int = 1) -> list[dict]:
    response = client.get("/api/meals", params={"provider_id": provider_id})
    assert response.status_code == 200
    return response.json()


def _meera_headers(client) -> dict[str, str]:
    response = client.post(
        "/api/auth/verify-email",
        json={"campus_id": 2, "email": "meera@dit.edu.example"},
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


def test_preview_order_computes_totals_from_database_prices(client, aarav):
    _token, headers, _student = aarav
    meals = _meals(client)
    first, second = meals[0], meals[1]
    response = client.post(
        "/api/orders/preview",
        headers=headers,
        json={
            "items": [
                {"meal_id": first["id"], "qty": 2},
                {"meal_id": second["id"], "qty": 1},
            ]
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    expected_subtotal = first["price_paise"] * 2 + second["price_paise"]
    assert body["provider_id"] == 1
    assert body["provider_name"] == "Maa Ka Tiffin Co."
    assert body["subtotal_paise"] == expected_subtotal
    assert body["delivery_fee_paise"] == 2000
    assert body["total_paise"] == expected_subtotal + 2000
    assert body["simulated"] is True
    assert [(item["meal_id"], item["qty"], item["line_total_paise"]) for item in body["items"]] == [
        (first["id"], 2, first["price_paise"] * 2),
        (second["id"], 1, second["price_paise"]),
    ]
    assert all(item["order_item_id"] is None for item in body["items"])


def test_create_order_then_simulated_delivery_makes_it_reviewable(client, aarav):
    _token, headers, _student = aarav
    meal = _meals(client)[0]
    created = client.post(
        "/api/orders",
        headers=headers,
        json={"items": [{"meal_id": meal["id"], "qty": 2}]},
    )
    assert created.status_code == 201, created.text
    order = created.json()
    assert order["source"] == "single"
    assert order["status"] == "placed"
    assert order["placed_at"] is not None
    assert order["delivered_at"] is None
    assert order["provider_id"] == 1
    assert order["provider_name"] == "Maa Ka Tiffin Co."
    assert order["items"][0]["order_item_id"] is not None
    assert order["items"][0]["price_paise"] == meal["price_paise"]
    assert order["items"][0]["line_total_paise"] == meal["price_paise"] * 2
    assert order["delivery_fee_paise"] == 2000
    assert order["total_paise"] == meal["price_paise"] * 2 + 2000
    assert order["simulated"] is True

    mine = client.get("/api/orders/me", headers=headers)
    assert mine.status_code == 200
    assert mine.json()[0]["id"] == order["id"]

    before = client.get("/api/reviews/candidates", headers=headers).json()["candidates"]
    item_id = order["items"][0]["order_item_id"]
    assert all(candidate["order_item_id"] != item_id for candidate in before)

    delivered = client.post(
        f"/api/orders/{order['id']}/simulate-delivery", headers=headers
    )
    assert delivered.status_code == 200, delivered.text
    body = delivered.json()
    assert body["status"] == "delivered"
    assert body["delivered_at"] == "2026-12-16T06:30:00"
    assert body["simulated"] is True

    after = client.get("/api/reviews/candidates", headers=headers).json()["candidates"]
    candidate = next(c for c in after if c["order_item_id"] == item_id)
    assert candidate["eligible"] is True
    assert candidate["provider_id"] == 1
    assert candidate["order_source"] == "single"

    again = client.post(
        f"/api/orders/{order['id']}/simulate-delivery", headers=headers
    )
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "ORDER_ALREADY_DELIVERED"


def test_orders_require_auth_and_are_scoped_to_owner(client, aarav):
    meal = _meals(client)[0]
    payload = {"items": [{"meal_id": meal["id"], "qty": 1}]}
    assert client.post("/api/orders/preview", json=payload).status_code == 401
    assert client.post("/api/orders", json=payload).status_code == 401
    assert client.get("/api/orders/me").status_code == 401
    bad_headers = {"Authorization": "Bearer not-a-real-token"}
    assert client.get("/api/orders/me", headers=bad_headers).status_code == 401
    assert client.get("/api/orders/me", headers=bad_headers).json()["error"]["code"] == "UNAUTHORIZED"

    _token, headers, _student = aarav
    order = client.post("/api/orders", headers=headers, json=payload).json()
    meera = _meera_headers(client)
    meera_orders = client.get("/api/orders/me", headers=meera).json()
    assert all(o["id"] != order["id"] for o in meera_orders)
    other = client.post(f"/api/orders/{order['id']}/simulate-delivery", headers=meera)
    assert other.status_code == 404
    assert other.json()["error"]["code"] == "NOT_FOUND"
    missing = client.post("/api/orders/999999/simulate-delivery", headers=headers)
    assert missing.status_code == 404


def test_order_validation_rejects_bad_carts(client, aarav):
    _token, headers, _student = aarav
    meals_provider_1 = _meals(client, 1)
    meals_provider_3 = _meals(client, 3)
    meals_provider_9 = _meals(client, 9)
    before = len(client.get("/api/orders/me", headers=headers).json())

    assert client.post("/api/orders/preview", headers=headers, json={"items": []}).status_code == 422
    assert (
        client.post(
            "/api/orders/preview",
            headers=headers,
            json={"items": [{"meal_id": meals_provider_1[0]["id"], "qty": 0}]},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/orders/preview",
            headers=headers,
            json={"items": [{"meal_id": meals_provider_1[0]["id"], "qty": 11}]},
        ).status_code
        == 422
    )
    duplicate = client.post(
        "/api/orders/preview",
        headers=headers,
        json={
            "items": [
                {"meal_id": meals_provider_1[0]["id"], "qty": 1},
                {"meal_id": meals_provider_1[0]["id"], "qty": 1},
            ]
        },
    )
    assert duplicate.status_code == 422
    assert duplicate.json()["error"]["code"] == "VALIDATION_ERROR"

    unknown = client.post(
        "/api/orders/preview",
        headers=headers,
        json={"items": [{"meal_id": 999999, "qty": 1}]},
    )
    assert unknown.status_code == 400
    assert unknown.json()["error"]["code"] == "INVALID_MEAL"

    mixed = client.post(
        "/api/orders/preview",
        headers=headers,
        json={
            "items": [
                {"meal_id": meals_provider_1[0]["id"], "qty": 1},
                {"meal_id": meals_provider_3[0]["id"], "qty": 1},
            ]
        },
    )
    assert mixed.status_code == 400
    assert mixed.json()["error"]["code"] == "MIXED_PROVIDERS"

    off_campus = client.post(
        "/api/orders/preview",
        headers=headers,
        json={"items": [{"meal_id": meals_provider_9[0]["id"], "qty": 1}]},
    )
    assert off_campus.status_code == 400
    assert off_campus.json()["error"]["code"] == "PROVIDER_NOT_ON_CAMPUS"

    # Nothing was written by any rejected cart.
    assert len(client.get("/api/orders/me", headers=headers).json()) == before
