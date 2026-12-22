"""Swiggy MCP adapter tests (PRD F10): stub tools, API endpoint, activity log."""

from __future__ import annotations

import json
from datetime import datetime

from sqlalchemy import select

from app.config import get_settings
from app.mcp import SUPPORTED_TOOLS, StubSwiggyMcpAdapter, build_adapter
from app.mcp.base import McpAdapter
from app.models import McpActivity, McpCart, Meal, Order, Student
from app.schemas.mcp import (
    GetAddressesArgs,
    GetAddressesOut,
    GetRestaurantMenuArgs,
    SearchRestaurantsArgs,
)
from app.services import mcp as mcp_service

NOW = datetime(2026, 12, 16, 6, 30)
SETTINGS = get_settings()


def _aarav(db) -> Student:
    student = db.scalar(
        select(Student).where(Student.email == "aarav@dronacharya.edu.example")
    )
    assert student is not None
    return student


def _stub(db) -> StubSwiggyMcpAdapter:
    return StubSwiggyMcpAdapter(db, SETTINGS, _aarav(db), NOW)


# --- interface + direct stub tests -------------------------------------------


def test_interface_names_match_real_food_tools_and_has_no_order_placement():
    assert SUPPORTED_TOOLS == (
        "get_addresses",
        "search_restaurants",
        "get_restaurant_menu",
        "update_food_cart",
        "get_food_cart",
        "fetch_food_coupons",
        "apply_food_coupon",
        "track_food_order",
    )
    for name in SUPPORTED_TOOLS:
        assert callable(getattr(McpAdapter, name))
    assert not hasattr(McpAdapter, "place_food_order")
    assert not hasattr(StubSwiggyMcpAdapter, "place_food_order")


def test_factory_defaults_to_stub_and_live_falls_back_without_login(db):
    """PRD F16: live mode is real now; without a login it falls back to Stub.

    Unknown modes still fail cleanly with MCP_UNAVAILABLE (503).
    """
    from app.config import Settings
    from app.errors import AppError
    from app.mcp.factory import FallbackMcpAdapter, reset_fallback_state

    reset_fallback_state()
    student = _aarav(db)
    adapter = build_adapter(db, Settings(swiggy_mcp_mode="stub"), student, NOW)
    assert isinstance(adapter, StubSwiggyMcpAdapter)

    live = build_adapter(db, Settings(swiggy_mcp_mode="live"), student, NOW)
    assert isinstance(live, FallbackMcpAdapter)

    try:
        build_adapter(db, Settings(swiggy_mcp_mode="weird"), student, NOW)
    except AppError as exc:
        assert exc.code == "MCP_UNAVAILABLE"
        assert exc.status_code == 503
    else:  # pragma: no cover
        raise AssertionError("unknown mode must fail cleanly")


def test_stub_get_addresses_pagination_resolution(db):
    adapter = _stub(db)
    full = adapter.get_addresses(GetAddressesArgs())
    assert full.source == "stub" and full.simulated is True
    assert full.pagination.total >= 2
    assert full.resolution.default_address_id == full.addresses[0].id
    assert full.resolution.resolution_source == "ranked_saved_address"
    assert full.resolution.candidate_address_ids == [a.id for a in full.addresses]
    assert all(a.address_category == "Campus Pickup" for a in full.addresses)

    first = adapter.get_addresses(GetAddressesArgs(page=1, pageSize=1))
    assert len(first.addresses) == 1
    assert first.pagination.has_more is True
    assert first.pagination.total_pages == full.pagination.total

    explicit = adapter.get_addresses(
        GetAddressesArgs(explicitAddressId=full.addresses[-1].id)
    )
    assert explicit.resolution.resolution_source == "explicit_user_address"
    assert explicit.resolution.default_address_id == full.addresses[-1].id

    missing = adapter.get_addresses(GetAddressesArgs(selectedAddressId=99999))
    assert missing.resolution.resolution_source == "requested_address_not_found"
    assert missing.resolution.needs_user_clarification is True
    assert missing.resolution.default_address_id is None


def test_stub_search_restaurants_reads_seed_and_never_invents_rating(db):
    from app.models import PickupPoint

    pickup = db.scalar(select(PickupPoint).where(PickupPoint.campus_id == 1))
    assert pickup is not None
    adapter = _stub(db)

    result = adapter.search_restaurants(
        SearchRestaurantsArgs(query="thali", addressId=pickup.id)
    )
    assert result.query == "thali"
    assert result.total_restaurants >= len(result.restaurants) > 0
    assert result.has_more is (result.total_restaurants > len(result.restaurants))
    assert result.dishes
    assert all(d.id > 0 and d.price_paise > 0 for d in result.dishes)
    assert all(r.availability_status == "OPEN" for r in result.restaurants)
    assert all("Thali" in d.name for d in result.dishes)

    # Walking nextOffset returns every matching restaurant exactly once.
    seen = [r.id for r in result.restaurants]
    offset = result.next_offset
    while offset is not None:
        page = adapter.search_restaurants(
            SearchRestaurantsArgs(query="thali", addressId=pickup.id, offset=offset)
        )
        seen.extend(r.id for r in page.restaurants)
        offset = page.next_offset
    assert len(seen) == len(set(seen)) == result.total_restaurants

    nothing = adapter.search_restaurants(
        SearchRestaurantsArgs(query="zzzz-no-match", addressId=pickup.id)
    )
    assert nothing.restaurants == [] and nothing.dishes == []
    assert nothing.has_more is False and nothing.next_offset is None

    # ProteinPot has only 2 published reviews -> rating must be null ("New"),
    # never an invented average.
    new_place = adapter.search_restaurants(
        SearchRestaurantsArgs(query="protein", addressId=pickup.id)
    )
    assert new_place.restaurants
    assert all(r.avg_rating is None for r in new_place.restaurants)
    assert all(r.total_ratings == 2 for r in new_place.restaurants)


def test_stub_menu_groups_categories_paginates_and_checks_address(db, engine):
    from app.errors import AppError
    from app.models import PickupPoint

    address = db.scalar(select(PickupPoint).where(PickupPoint.campus_id == 1))
    other_campus = db.scalar(select(PickupPoint).where(PickupPoint.campus_id == 3))
    assert address is not None and other_campus is not None
    adapter = _stub(db)

    page1 = adapter.get_restaurant_menu(
        GetRestaurantMenuArgs(restaurantId=1, addressId=address.id, pageSize=2)
    )
    assert page1.restaurant.id == 1
    assert page1.total_categories >= 3
    assert len(page1.categories) == 2
    assert page1.has_more is True
    assert page1.page_size == 2
    assert all(c.items for c in page1.categories)

    page2 = adapter.get_restaurant_menu(
        GetRestaurantMenuArgs(restaurantId=1, addressId=address.id, page=2, pageSize=2)
    )
    assert len(page2.categories) == page1.total_categories - 2
    all_items = [
        item
        for category in page1.categories + page2.categories
        for item in category.items
    ]
    assert len(all_items) == 13
    assert len({item.id for item in all_items}) == 13

    try:
        adapter.get_restaurant_menu(
            GetRestaurantMenuArgs(restaurantId=99999, addressId=address.id)
        )
    except AppError as exc:
        assert exc.code == "NOT_FOUND"
    else:  # pragma: no cover
        raise AssertionError("unknown restaurant must raise NOT_FOUND")

    # Provider 3 only serves campus 1, not campus 3.
    try:
        adapter.get_restaurant_menu(
            GetRestaurantMenuArgs(restaurantId=3, addressId=other_campus.id)
        )
    except AppError as exc:
        assert exc.code == "NOT_FOUND"
    else:  # pragma: no cover
        raise AssertionError("restaurant not on campus must raise NOT_FOUND")


# --- API tests: tool calls, carts, coupons, cap, tracking, activity ----------


def _call(client, headers, tool_name: str, arguments: dict | None = None):
    return client.post(
        f"/api/mcp/tools/{tool_name}",
        json=arguments or {},
        headers=headers,
    )


def test_mcp_tool_requires_auth(client):
    assert client.post("/api/mcp/tools/get_addresses", json={}).status_code == 401
    assert client.post("/api/mcp/tools/search_restaurants", json={"query": "thali"}).status_code == 401


def test_mcp_tool_api_errors_and_activity_log(client, aarav, db):
    _token, headers, _student = aarav
    missing = _call(client, headers, "place_food_order", {})
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "MCP_TOOL_NOT_FOUND"

    bad = _call(client, headers, "search_restaurants", {"query": "   "})
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "VALIDATION_ERROR"

    uncoupled = _call(client, headers, "get_addresses", {"latitude": 28.6})
    assert uncoupled.status_code == 422

    assert client.get("/api/mcp/activity").json() == []

    addresses = _call(client, headers, "get_addresses", {})
    assert addresses.status_code == 200, addresses.text
    body = addresses.json()
    assert body["tool_name"] == "get_addresses"
    assert body["source"] == "stub" and body["simulated"] is True
    assert body["duration_ms"] >= 0
    assert body["result"]["addresses"]
    assert body["result"]["source"] == "stub"

    activity = client.get("/api/mcp/activity").json()
    assert len(activity) == 1
    assert activity[0]["tool_name"] == "get_addresses"
    assert activity[0]["source"] == "stub"
    assert activity[0]["simulated"] is True
    assert activity[0]["duration_ms"] >= 0
    assert activity[0]["result_summary"].startswith("2 pickup address")
    assert "explicitAddressId" not in activity[0]["arguments"]  # exclude_none

    rows = db.scalars(select(McpActivity)).all()
    assert len(rows) == 1
    assert json.loads(rows[0].arguments_json)["page"] == 1

    # A failing tool call is recorded too and leaves one clean error summary.
    failing = _call(client, headers, "get_restaurant_menu", {"restaurantId": 99999})
    assert failing.status_code == 404
    activity = client.get("/api/mcp/activity").json()
    assert [a["tool_name"] for a in activity] == [
        "get_restaurant_menu",
        "get_addresses",
    ]
    assert "NOT_FOUND" in activity[0]["result_summary"]
    assert client.get("/api/mcp/activity", params={"limit": 1}).json()[0][
        "tool_name"
    ] == "get_restaurant_menu"


def test_mcp_full_cart_journey_coupon_cap_and_activity(client, aarav, db):
    _token, headers, _student = aarav
    addresses = _call(client, headers, "get_addresses", {}).json()["result"]
    address_id = addresses["resolution"]["default_address_id"]
    assert address_id is not None

    search = _call(
        client,
        headers,
        "search_restaurants",
        {"query": "tiffin", "addressId": address_id},
    )
    assert search.status_code == 200, search.text
    restaurant = search.json()["result"]["restaurants"][0]
    restaurant_id = restaurant["id"]

    menu_resp = _call(
        client,
        headers,
        "get_restaurant_menu",
        {"restaurantId": restaurant_id, "addressId": address_id},
    )
    assert menu_resp.status_code == 200, menu_resp.text
    menu = menu_resp.json()["result"]
    items = [
        item
        for cat in menu["categories"]
        for item in cat["items"]
    ]
    assert len(items) == 13
    item_ids = [item["id"] for item in items]

    # Empty cart is a clean empty state, not an error.
    empty = _call(client, headers, "get_food_cart", {"addressId": address_id})
    assert empty.status_code == 200
    assert empty.json()["result"]["cart_id"] is None
    assert empty.json()["result"]["items"] == []
    assert empty.json()["result"]["pricing"]["to_pay_paise"] == 0

    # Invalid meal from another restaurant is rejected cleanly.
    wrong_meal = _call(
        client,
        headers,
        "update_food_cart",
        {
            "restaurantId": restaurant_id,
            "addressId": address_id,
            "cartItems": [{"menu_item_id": 99999, "quantity": 1}],
        },
    )
    assert wrong_meal.status_code == 400
    assert wrong_meal.json()["error"]["code"] == "INVALID_MEAL"

    # Add two items; pricing = item total + single delivery fee (integer paise).
    chosen = items[:2]
    updated = _call(
        client,
        headers,
        "update_food_cart",
        {
            "restaurantId": restaurant_id,
            "restaurantName": restaurant["name"],
            "addressId": address_id,
            "cartItems": [
                {"menu_item_id": chosen[0]["id"], "quantity": 1},
                {"menu_item_id": chosen[1]["id"], "quantity": 2},
            ],
        },
    )
    assert updated.status_code == 200, updated.text
    cart = updated.json()["result"]
    expected_item_total = chosen[0]["price_paise"] + chosen[1]["price_paise"] * 2
    assert cart["restaurant"]["id"] == restaurant_id
    assert cart["item_count"] == 3
    assert cart["pricing"]["item_total_paise"] == expected_item_total
    assert cart["pricing"]["delivery_charge_paise"] == 2000
    assert cart["pricing"]["to_pay_paise"] == expected_item_total + 2000
    assert cart["cap"]["cap_paise"] == 100000
    assert cart["cap"]["exceeded"] is False
    assert cart["cap"]["warning"] is None
    assert cart["coupon_code"] is None

    fetched = _call(client, headers, "get_food_cart", {"addressId": address_id})
    assert fetched.status_code == 200
    assert fetched.json()["result"]["item_count"] == 3
    assert fetched.json()["result"]["pricing"] == cart["pricing"]

    # Coupons are read from config in paise; below minimum is not applicable.
    coupon_resp = _call(
        client,
        headers,
        "fetch_food_coupons",
        {"restaurantId": restaurant_id, "addressId": address_id},
    )
    assert coupon_resp.status_code == 200, coupon_resp.text
    coupon_body = coupon_resp.json()["result"]
    coupon = coupon_body["coupon_sections"][0]["coupons"][0]
    assert coupon["id"] == SETTINGS.mcp_coupon_code
    assert coupon["min_subtotal_paise"] == SETTINGS.mcp_coupon_min_subtotal_paise
    assert coupon["discount_paise"] == SETTINGS.mcp_coupon_discount_paise
    assert coupon_body["summary"]["total_coupons"] == 1
    assert coupon_body["source"] == "stub"

    below_min = _call(
        client,
        headers,
        "apply_food_coupon",
        {
            "couponCode": SETTINGS.mcp_coupon_code.lower(),
            "addressId": address_id,
        },
    )
    assert below_min.status_code == 200
    assert below_min.json()["result"]["applied"] is False
    assert below_min.json()["result"]["pricing"]["coupon_discount_paise"] == 0
    assert "minimum" in below_min.json()["result"]["message"]

    # Push the cart above the Rs 1000 Builders Club cap -> warning, still usable.
    expensive = max(items, key=lambda item: item["price_paise"])
    qty = (SETTINGS.mcp_cart_cap_paise // expensive["price_paise"]) + 2
    assert qty <= 99
    over = _call(
        client,
        headers,
        "update_food_cart",
        {
            "restaurantId": restaurant_id,
            "addressId": address_id,
            "cartItems": [{"menu_item_id": expensive["id"], "quantity": qty}],
        },
    )
    assert over.status_code == 200, over.text
    over_cart = over.json()["result"]
    assert over_cart["cap"]["exceeded"] is True
    assert over_cart["cap"]["over_by_paise"] == (
        over_cart["pricing"]["to_pay_paise"] - SETTINGS.mcp_cart_cap_paise
    )
    assert over_cart["cap"]["warning"] == (
        "Cart total exceeds the Builders Club order cap. Reduce items before checkout."
    )
    assert over_cart["pricing"]["to_pay_paise"] > SETTINGS.mcp_cart_cap_paise

    # Apply the configured stub coupon: discount is deterministic and in paise.
    applied = _call(
        client,
        headers,
        "apply_food_coupon",
        {
            "couponCode": SETTINGS.mcp_coupon_code,
            "addressId": address_id,
            "cartId": over_cart["cart_id"],
        },
    )
    assert applied.status_code == 200, applied.text
    applied_body = applied.json()["result"]
    assert applied_body["applied"] is True
    assert applied_body["coupon_code"] == SETTINGS.mcp_coupon_code
    assert applied_body["pricing"]["coupon_discount_paise"] == (
        SETTINGS.mcp_coupon_discount_paise
    )
    assert applied_body["pricing"]["to_pay_paise"] == (
        over_cart["pricing"]["to_pay_paise"] - SETTINGS.mcp_coupon_discount_paise
    )

    bad_coupon = _call(
        client,
        headers,
        "apply_food_coupon",
        {"couponCode": "NOT-A-COUPON", "addressId": address_id},
    )
    assert bad_coupon.status_code == 200
    assert bad_coupon.json()["result"]["applied"] is False
    assert bad_coupon.json()["result"]["coupon_code"] is None
    assert bad_coupon.json()["result"]["message"] == "Coupon code is not valid."

    # Updating with a different restaurant replaces the cart and clears coupon.
    other_provider_id = 2
    other_meal = next(
        meal for meal in db.scalars(select(Meal)) if meal.provider_id == other_provider_id
    )
    replaced = _call(
        client,
        headers,
        "update_food_cart",
        {
            "restaurantId": other_provider_id,
            "addressId": address_id,
            "cartItems": [{"menu_item_id": other_meal.id, "quantity": 1}],
        },
    )
    assert replaced.status_code == 200, replaced.text
    replaced_cart = replaced.json()["result"]
    assert replaced_cart["restaurant"]["id"] == other_provider_id
    assert replaced_cart["coupon_code"] is None
    assert [i["menu_item_id"] for i in replaced_cart["items"]] == [other_meal.id]

    # Clearing with an empty cartItems list removes the stub cart row.
    cleared = _call(
        client,
        headers,
        "update_food_cart",
        {"restaurantId": other_provider_id, "cartItems": []},
    )
    assert cleared.status_code == 200
    assert cleared.json()["result"]["cart_id"] is None
    db.rollback()
    assert db.get(McpCart, _aarav(db).id) is None

    # Every dispatched call above is in the activity feed, newest first.
    activity = client.get("/api/mcp/activity", params={"limit": 200}).json()
    assert len(activity) >= 12
    assert activity[0]["tool_name"] == "update_food_cart"
    assert {row["source"] for row in activity} == {"stub"}
    assert all(row["simulated"] is True for row in activity)
    assert all(row["duration_ms"] >= 0 for row in activity)
    assert all(len(row["result_summary"]) <= 255 for row in activity)


def test_track_food_order_follows_simulated_drop_status(client, aarav, db):
    _token, headers, student = aarav
    drops = client.get("/api/drops", params={"campus_id": 1}).json()
    drop = next(d for d in drops if d["status"] == "open" and d["participants_count"] == 5)
    meal = client.get("/api/meals", params={"provider_id": drop["provider_id"]}).json()[0]
    joined = client.post(
        f"/api/drops/{drop['id']}/join",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},
        headers=headers,
    )
    assert joined.status_code == 200, joined.text
    order_id = joined.json()["order_id"]

    tracked = _call(
        client, headers, "track_food_order", {"orderId": order_id}
    )
    assert tracked.status_code == 200, tracked.text
    body = tracked.json()["result"]
    assert body["source"] == "stub" and body["simulated"] is True
    assert len(body["orders"]) == 1
    entry = body["orders"][0]
    assert entry["order_id"] == order_id
    assert entry["drop_id"] == drop["id"]
    assert entry["order_status"] == "CONFIRMED"
    assert entry["progress_percentage"] == "25"
    assert entry["pickup_window_start"] is not None
    assert "Pickup window" in entry["eta_text"]

    # Simulate advance: open -> locked -> ready -> collected.
    assert client.post(f"/api/admin/drops/{drop['id']}/advance").status_code == 200
    locked = _call(client, headers, "track_food_order", {"orderId": order_id})
    assert locked.json()["result"]["orders"][0]["order_status"] == "PREPARING"

    assert client.post(f"/api/admin/drops/{drop['id']}/advance").status_code == 200
    ready = _call(client, headers, "track_food_order", {"orderId": order_id})
    assert ready.json()["result"]["orders"][0]["order_status"] == "READY_FOR_PICKUP"
    assert ready.json()["result"]["orders"][0]["progress_percentage"] == "80"

    assert client.post(f"/api/admin/drops/{drop['id']}/advance").status_code == 200
    delivered = _call(client, headers, "track_food_order", {"orderId": order_id})
    assert delivered.json()["result"]["orders"][0]["order_status"] == "DELIVERED"
    assert delivered.json()["result"]["orders"][0]["progress_percentage"] == "100"

    # No active orders after collection.
    active = _call(client, headers, "track_food_order", {})
    assert active.status_code == 200
    assert active.json()["result"]["orders"] == []
    assert active.json()["result"]["status_message"] == "No active orders."

    # Someone else's / unknown order id is a clean 404.
    other = db.scalar(
        select(Order.id).where(Order.student_id != student["id"])
    )
    assert other is not None
    denied = _call(client, headers, "track_food_order", {"orderId": other})
    assert denied.status_code == 404
    assert denied.json()["error"]["code"] == "NOT_FOUND"


def test_adapter_is_replaceable_and_activity_records_its_source(db):
    class LiveFakeAdapter(McpAdapter):
        source = "live"
        simulated = False

        def get_addresses(self, args: GetAddressesArgs) -> GetAddressesOut:
            from app.schemas.mcp import McpPaginationOut, McpResolutionOut

            return GetAddressesOut(
                addresses=[],
                pagination=McpPaginationOut(
                    page=args.page,
                    page_size=args.pageSize,
                    total=0,
                    total_pages=0,
                    has_more=False,
                ),
                resolution=McpResolutionOut(
                    default_address_id=None,
                    resolution_source="no_saved_address",
                    needs_user_clarification=True,
                    candidate_address_ids=[],
                ),
                source="live",
                simulated=False,
            )

        def search_restaurants(self, args):  # pragma: no cover - not called
            raise NotImplementedError

        def get_restaurant_menu(self, args):  # pragma: no cover - not called
            raise NotImplementedError

        def update_food_cart(self, args):  # pragma: no cover - not called
            raise NotImplementedError

        def get_food_cart(self, args):  # pragma: no cover - not called
            raise NotImplementedError

        def fetch_food_coupons(self, args):  # pragma: no cover - not called
            raise NotImplementedError

        def apply_food_coupon(self, args):  # pragma: no cover - not called
            raise NotImplementedError

        def track_food_order(self, args):  # pragma: no cover - not called
            raise NotImplementedError

    student = _aarav(db)
    out = mcp_service.call_tool(
        db,
        student,
        "get_addresses",
        {},
        NOW,
        adapter=LiveFakeAdapter(),
    )
    assert out.source == "live" and out.simulated is False
    assert out.result["addresses"] == []
    rows = db.scalars(select(McpActivity)).all()
    assert len(rows) == 1
    assert rows[0].source == "live"
    assert rows[0].simulated is False
    assert rows[0].result_summary == "0 pickup address(es) returned"
