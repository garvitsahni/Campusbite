"""Live Swiggy MCP client tests (PRD F16) — all MCP traffic is mocked.

No test makes a real network call: transports are in-memory fakes or
`httpx.MockTransport` handlers.
"""

from __future__ import annotations

import base64
import hashlib
import json
import time
from datetime import datetime

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings, get_settings
from app.errors import AppError
from app.mcp import StubSwiggyMcpAdapter, build_adapter
from app.mcp import login as login_cli
from app.mcp import oauth
from app.mcp.errors import McpAuthError, McpLiveError, McpNetworkError, McpToolError
from app.mcp.factory import (
    FallbackMcpAdapter,
    describe_status,
    reset_fallback_state,
)
from app.mcp.live import (
    LIVE_ALLOWED_TOOLS,
    LIVE_BLOCKED_TOOLS,
    LiveSwiggyMcpAdapter,
    assert_live_tool_allowed,
)
from app.mcp.normalise import (
    LiveIdRegistry,
    normalise_addresses,
    normalise_cart,
    normalise_menu,
    normalise_search_menu,
    normalise_search_restaurants,
    rupees_to_paise,
)
from app.mcp.sdk_transport import (
    McpSdkTransport,
    classify_exception,
    extract_tool_data,
)
from app.models import McpActivity, Student
from app.schemas.mcp import (
    FetchFoodCouponsArgs,
    GetAddressesArgs,
    GetFoodCartArgs,
    GetRestaurantMenuArgs,
    SearchMenuArgs,
    SearchRestaurantsArgs,
    UpdateFoodCartArgs,
)
from app.services import mcp as mcp_service

NOW = datetime(2026, 12, 16, 6, 30)
FAKE_ACCESS = "at_test_secret_value_123"
FAKE_REFRESH = "rt_test_secret_value_456"


@pytest.fixture(autouse=True)
def _clean_fallback_state():
    reset_fallback_state()
    yield
    reset_fallback_state()


def _aarav(db) -> Student:
    student = db.scalar(
        select(Student).where(Student.email == "aarav@dronacharya.edu.example")
    )
    assert student is not None
    return student


def _write_token_file(path, *, expires_in: int = 3600, refresh: bool = True) -> oauth.TokenStore:
    store = oauth.TokenStore(path)
    store.save(
        oauth.TokenRecord(
            access_token=FAKE_ACCESS,
            refresh_token=FAKE_REFRESH if refresh else None,
            expires_at=int(time.time()) + expires_in,
            client_id="client_test",
        )
    )
    return store


class FakeTransport:
    """In-memory stand-in for `McpSdkTransport`; records every call."""

    def __init__(self, responses: dict) -> None:
        self.responses = responses
        self.calls: list[tuple[str, dict]] = []

    def call_tool(self, tool_name: str, arguments: dict):
        self.calls.append((tool_name, dict(arguments)))
        if tool_name not in self.responses:
            raise AssertionError(f"unexpected live tool call: {tool_name}")
        response = self.responses[tool_name]
        if isinstance(response, BaseException):
            raise response
        if callable(response):
            return response(arguments)
        return response


ADDRESSES_PAYLOAD = {
    "addresses": [
        {
            "id": "addr_01HXYZ",
            "addressLine": "Hostel Block A, Dronacharya Campus",
            "phoneNumber": "9999999999",
            "addressCategory": "Hostel",
            "addressTag": "A-214",
        },
        {
            "id": "addr_01HABC",
            "addressLine": "Library Road, Dronacharya Campus",
            "phoneNumber": None,
            "addressCategory": "Campus",
            "addressTag": "Library",
        },
    ],
    "pagination": {
        "page": 1,
        "pageSize": 10,
        "total": 2,
        "totalPages": 1,
        "hasMore": False,
    },
    "resolution": {
        "defaultAddressId": "addr_01HXYZ",
        "resolutionSource": "ranked_saved_address",
        "needsUserClarification": False,
        "candidateAddressIds": ["addr_01HXYZ", "addr_01HABC"],
    },
}

SEARCH_PAYLOAD = {
    "restaurants": [
        {
            "id": "rest_01HXYZ",
            "name": "Tiffin Trails",
            "cuisines": ["North Indian", "Tiffin"],
            "avgRating": 4.3,
            "totalRatings": "1200",
            "costForTwo": 250.5,
            "areaName": "Sector 14",
            "distanceKm": 1.8,
            "deliveryTimeMinutes": 28,
            "veg": False,
            "offer": "50% OFF",
            "imageUrl": "https://example.test/restaurant.jpg",
            "availabilityStatus": "OPEN",
        }
    ],
    "dishes": [
        {
            "id": "item_01HXYZ",
            "name": "Paneer Thali",
            "price": 249.5,
            "isVeg": True,
            "description": "Paneer, dal, rice and roti",
            "imageUrl": "https://example.test/dish.jpg",
            "category": "Thali",
            "inStock": True,
            "restaurantId": "rest_01HXYZ",
            "restaurantRating": 4.3,
            "restaurantAreaName": "Sector 14",
            "deliveryTimeMinutes": 28,
        }
    ],
    "nextOffset": None,
    "query": "thali",
    "totalRestaurants": 1,
}

MENU_PAYLOAD = {
    "restaurant": {
        "id": "rest_01HXYZ",
        "name": "Tiffin Trails",
        "city": "Rohtak",
        "areaName": "Sector 14",
        "cuisines": ["North Indian", "Tiffin"],
        "avgRating": 4.3,
        "totalRatings": "1200",
        "costForTwoMessage": "₹251 for two",
        "isOpen": True,
        "address": "Shop 4, Sector 14",
        "imageUrl": "https://example.test/restaurant.jpg",
    },
    "categories": [
        {
            "categoryId": "cat_thali",
            "title": "Thali",
            "imageUrl": "https://example.test/thalicat.jpg",
            "totalItems": 1,
            "hasMoreItems": True,
            "items": [
                {
                    "id": "item_01HXYZ",
                    "name": "Paneer Thali",
                    "description": "Paneer, dal, rice and roti",
                    "price": 249.5,
                    "inStock": True,
                    "isVeg": True,
                    "isBestseller": True,
                    "imageUrl": "https://example.test/dish.jpg",
                    "hasVariants": False,
                    "hasAddons": True,
                }
            ],
        },
        {
            "categoryId": "cat_combos",
            "title": "Combos",
            "subcategories": [
                {
                    "categoryId": "sub_mini",
                    "title": "Mini",
                    "totalItems": 1,
                    "hasMoreItems": False,
                    "items": [
                        {
                            "id": "item_02HXYZ",
                            "name": "Mini Thali",
                            "price": "₹149",
                            "inStock": False,
                            "isVeg": True,
                        }
                    ],
                }
            ],
        },
    ],
    "totalCategories": 2,
    "page": 1,
    "pageSize": 5,
    "hasMore": False,
}

CART_PAYLOAD = {
    "success": True,
    "data": {
        "cart_id": "cart_01HXYZ",
        "restaurant": {
            "id": "rest_01HXYZ",
            "name": "Tiffin Trails",
            "area": "Sector 14",
        },
        "items": [
            {
                "menu_item_id": "item_01HXYZ",
                "name": "Paneer Thali",
                "imageUrl": "https://example.test/dish.jpg",
                "quantity": 2,
                "is_veg": True,
                "final_price": 499.0,
                "subtotal": 499.0,
                "in_stock": True,
            }
        ],
        "pricing": {
            "item_total": 499.0,
            "delivery_charge": 25.0,
            "taxes_and_charges": 12.5,
            "to_pay": 536.5,
        },
        "offers": {"coupon_applied": None, "coupon_discount": 0},
    },
}

EMPTY_CART_PAYLOAD = {
    "success": True,
    "data": {
        "items": [],
        "pricing": {
            "item_total": 0,
            "delivery_charge": 0,
            "taxes_and_charges": 0,
            "to_pay": 0,
        },
        "offers": {"coupon_discount": 0},
    },
}

SEARCH_MENU_PAYLOAD = {
    "items": [
        {
            "id": "item_03HXYZ",
            "name": "Rajma Chawal",
            "price": 129.0,
            "isVeg": True,
            "inStock": True,
            "restaurantId": "rest_01HXYZ",
            "restaurantName": "Tiffin Trails",
        }
    ],
    "nextOffset": 4,
    "totalItems": 12,
    "query": "rajma",
}


# --- allowlist + order block --------------------------------------------------


def test_live_allowlist_exact_and_place_food_order_hard_blocked(db):
    assert LIVE_ALLOWED_TOOLS == frozenset(
        {
            "get_addresses",
            "search_restaurants",
            "search_menu",
            "get_restaurant_menu",
            "update_food_cart",
            "get_food_cart",
        }
    )
    assert LIVE_BLOCKED_TOOLS == frozenset({"place_food_order"})

    student = _aarav(db)
    fake = FakeTransport({})
    live = LiveSwiggyMcpAdapter(db, Settings(), student, NOW, transport=fake)
    assert not hasattr(live, "place_food_order")

    with pytest.raises(AppError) as blocked:
        live.call_tool("place_food_order", {"addressId": "addr_01HXYZ"})
    assert blocked.value.code == "MCP_ORDER_BLOCKED"
    assert blocked.value.status_code == 403
    assert fake.calls == []  # never reached the transport

    for not_allowed in ("fetch_food_coupons", "apply_food_coupon", "track_food_order"):
        with pytest.raises(AppError) as denied:
            live.call_tool(not_allowed, {})
        assert denied.value.code == "MCP_TOOL_BLOCKED"
        assert denied.value.status_code == 403
    assert fake.calls == []

    with pytest.raises(AppError) as unknown:
        assert_live_tool_allowed("delete_everything")
    assert unknown.value.code == "MCP_TOOL_BLOCKED"


# --- paise + normalisation ----------------------------------------------------


def test_rupees_to_paise_handles_numbers_and_strings():
    assert rupees_to_paise(249) == 24900
    assert rupees_to_paise(249.5) == 24950
    assert rupees_to_paise(0.01) == 1
    assert rupees_to_paise("₹1,299.50") == 129950
    assert rupees_to_paise("₹149") == 14900
    assert rupees_to_paise("Rs. 99.99") == 9999
    assert rupees_to_paise("Free") is None
    assert rupees_to_paise(None) is None
    assert rupees_to_paise(True) is None
    assert isinstance(rupees_to_paise(249.5), int)


def test_normalise_addresses_registry_is_stable_and_paginates():
    registry = LiveIdRegistry()
    result = normalise_addresses(ADDRESSES_PAYLOAD, registry)
    assert result.source == "live" and result.simulated is False
    assert len(result.addresses) == 2
    assert all(isinstance(a.id, int) and a.id >= 1_000_000 for a in result.addresses)
    assert result.resolution.default_address_id == result.addresses[0].id
    assert result.resolution.resolution_source == "ranked_saved_address"
    assert result.resolution.candidate_address_ids == [a.id for a in result.addresses]
    assert result.pagination.total == 2 and result.pagination.has_more is False

    again = normalise_addresses(ADDRESSES_PAYLOAD, registry)
    assert [a.id for a in again.addresses] == [a.id for a in result.addresses]
    assert registry.to_external("address", result.addresses[0].id) == "addr_01HXYZ"


def test_normalise_search_restaurants_and_dishes_to_integer_paise():
    registry = LiveIdRegistry()
    result = normalise_search_restaurants(SEARCH_PAYLOAD, registry, query="thali")
    assert result.source == "live" and result.simulated is False
    assert result.query == "thali" and result.total_restaurants == 1
    assert result.next_offset is None and result.has_more is False
    restaurant = result.restaurants[0]
    assert restaurant.name == "Tiffin Trails"
    assert restaurant.avg_rating == 4.3
    assert restaurant.total_ratings == 1200
    assert restaurant.cost_for_two_paise == 25050
    assert restaurant.distance_km == 1.8
    assert restaurant.delivery_time_minutes == 28
    dish = result.dishes[0]
    assert dish.price_paise == 24950
    assert dish.restaurant_name == "Tiffin Trails"
    assert dish.restaurant_id == restaurant.id
    assert dish.is_veg is True and dish.in_stock is True


def test_normalise_menu_flattens_subcategories_and_converts_paise():
    registry = LiveIdRegistry()
    result = normalise_menu(MENU_PAYLOAD, registry, page=1, page_size=5)
    assert result.restaurant.id >= 1_000_000
    assert result.restaurant.cost_for_two_paise == 25100
    assert result.restaurant.total_ratings == 1200
    assert result.total_categories == 2
    assert [c.title for c in result.categories] == ["Thali", "Combos/Mini"]
    first = result.categories[0]
    assert first.has_more_items is True
    item = first.items[0]
    assert item.price_paise == 24950
    assert item.is_bestseller is True and item.has_addons is True
    mini = result.categories[1].items[0]
    assert mini.price_paise == 14900 and mini.in_stock is False


def test_normalise_cart_prices_and_cap_engine_verdict():
    settings = Settings()
    registry = LiveIdRegistry()
    result = normalise_cart(CART_PAYLOAD, registry, settings)
    assert result.source == "live" and result.simulated is False
    assert result.cart_id == "cart_01HXYZ"
    assert result.item_count == 2
    item = result.items[0]
    assert item.menu_item_id >= 1_000_000
    assert item.unit_price_paise == 24950
    assert item.subtotal_paise == 49900 and item.final_price_paise == 49900
    assert result.pricing.item_total_paise == 49900
    assert result.pricing.delivery_charge_paise == 2500
    assert result.pricing.taxes_and_charges_paise == 1250
    assert result.pricing.to_pay_paise == 53650
    assert result.cap.cap_paise == settings.mcp_cart_cap_paise
    assert result.cap.exceeded is False and result.cap.warning is None
    assert result.coupon_code is None

    # Deterministic cap engine still owns the verdict above the cap.
    over = json.loads(json.dumps(CART_PAYLOAD))
    over["data"]["pricing"]["to_pay"] = 1200.0
    over_result = normalise_cart(over, registry, settings)
    assert over_result.pricing.to_pay_paise == 120000
    assert over_result.cap.exceeded is True
    assert over_result.cap.over_by_paise == 120000 - settings.mcp_cart_cap_paise
    assert over_result.cap.warning is not None and "cap" in over_result.cap.warning.lower()

    empty = normalise_cart(EMPTY_CART_PAYLOAD, registry, settings)
    assert empty.cart_id is None and empty.items == []
    assert empty.pricing.to_pay_paise == 0


def test_normalise_search_menu_returns_dishes():
    registry = LiveIdRegistry()
    result = normalise_search_menu(SEARCH_MENU_PAYLOAD, registry, query="rajma")
    assert result.restaurants == []
    assert len(result.dishes) == 1
    assert result.dishes[0].name == "Rajma Chawal"
    assert result.dishes[0].price_paise == 12900
    assert result.next_offset == 4 and result.has_more is True


# --- live adapter normalisation + argument mapping ---------------------------


def test_live_adapter_full_flow_uses_string_ids_and_integer_paise(db):
    fake = FakeTransport(
        {
            "get_addresses": ADDRESSES_PAYLOAD,
            "search_restaurants": SEARCH_PAYLOAD,
            "get_restaurant_menu": MENU_PAYLOAD,
            "update_food_cart": CART_PAYLOAD,
            "get_food_cart": EMPTY_CART_PAYLOAD,
            "search_menu": SEARCH_MENU_PAYLOAD,
        }
    )
    settings = Settings()
    student = _aarav(db)
    live = LiveSwiggyMcpAdapter(db, settings, student, NOW, transport=fake)

    addresses = live.get_addresses(GetAddressesArgs())
    assert live.last_source == "live" and live.last_simulated is False
    address_id = addresses.resolution.default_address_id
    assert address_id is not None
    assert fake.calls[-1] == ("get_addresses", {"page": 1, "pageSize": 10})

    search = live.search_restaurants(
        SearchRestaurantsArgs(query="thali", addressId=address_id)
    )
    assert fake.calls[-1] == (
        "search_restaurants",
        {"query": "thali", "addressId": "addr_01HXYZ"},
    )
    restaurant_id = search.restaurants[0].id
    dish_id = search.dishes[0].id

    menu = live.get_restaurant_menu(
        GetRestaurantMenuArgs(restaurantId=restaurant_id, addressId=address_id)
    )
    assert fake.calls[-1] == (
        "get_restaurant_menu",
        {
            "restaurantId": "rest_01HXYZ",
            "page": 1,
            "pageSize": 5,
            "addressId": "addr_01HXYZ",
        },
    )
    assert menu.categories[0].items[0].id == dish_id

    cart = live.update_food_cart(
        UpdateFoodCartArgs(
            restaurantId=restaurant_id,
            addressId=address_id,
            restaurantName="Tiffin Trails",
            cartItems=[{"menu_item_id": dish_id, "quantity": 2}],
        )
    )
    assert fake.calls[-1] == (
        "update_food_cart",
        {
            "restaurantId": "rest_01HXYZ",
            "addressId": "addr_01HXYZ",
            "restaurantName": "Tiffin Trails",
            "cartItems": [{"menu_item_id": "item_01HXYZ", "quantity": 2}],
        },
    )
    assert cart.pricing.to_pay_paise == 53650
    assert cart.restaurant is not None and cart.restaurant.id == restaurant_id

    fetched = live.get_food_cart(
        GetFoodCartArgs(addressId=address_id, restaurantName="Tiffin Trails")
    )
    assert fake.calls[-1] == (
        "get_food_cart",
        {"addressId": "addr_01HXYZ", "restaurantName": "Tiffin Trails"},
    )
    assert fetched.cart_id is None

    dishes = live.search_menu(SearchMenuArgs(query="rajma", addressId=address_id))
    assert fake.calls[-1] == (
        "search_menu",
        {"query": "rajma", "addressId": "addr_01HXYZ"},
    )
    assert dishes.dishes[0].price_paise == 12900


def test_live_adapter_rejects_unknown_internal_ids_before_network(db):
    fake = FakeTransport({"get_restaurant_menu": MENU_PAYLOAD})
    live = LiveSwiggyMcpAdapter(db, Settings(), _aarav(db), NOW, transport=fake)
    with pytest.raises(AppError) as exc:
        live.get_restaurant_menu(GetRestaurantMenuArgs(restaurantId=999999))
    assert exc.value.code == "NOT_FOUND"
    assert fake.calls == []


def test_live_adapter_delegates_coupon_tools_to_stub_and_marks_source(db):
    fake = FakeTransport({})
    live = LiveSwiggyMcpAdapter(db, Settings(), _aarav(db), NOW, transport=fake)
    coupons = live.fetch_food_coupons(
        FetchFoodCouponsArgs(restaurantId=1, addressId=1)
    )
    assert coupons.source == "stub" and coupons.simulated is True
    assert live.last_source == "stub" and live.last_simulated is True
    assert fake.calls == []


def test_transport_tool_error_surfaces_as_api_error_not_silent_stub(db):
    fake = FakeTransport(
        {"get_addresses": McpToolError("tool_error", "Address not found on Swiggy.")}
    )
    live = LiveSwiggyMcpAdapter(db, Settings(), _aarav(db), NOW, transport=fake)
    with pytest.raises(AppError) as exc:
        live.get_addresses(GetAddressesArgs())
    assert exc.value.code == "MCP_TOOL_ERROR"
    assert exc.value.status_code == 502


# --- tool result extraction + exception classification -----------------------


def test_extract_tool_data_prefers_structured_content_and_reads_envelopes():
    structured = {"content": [], "structuredContent": {"addresses": [{"id": "a1"}]}}
    assert extract_tool_data(structured) == {"addresses": [{"id": "a1"}]}

    envelope = {
        "structuredContent": None,
        "content": [
            {
                "type": "text",
                "text": json.dumps({"success": True, "data": {"restaurants": []}}),
            }
        ],
    }
    assert extract_tool_data(envelope) == {"restaurants": []}

    prose = {"structuredContent": None, "content": [{"type": "text", "text": "Done!"}]}
    with pytest.raises(McpLiveError) as empty:
        extract_tool_data(prose)
    assert empty.value.reason == "empty_result"

    failed = {
        "isError": True,
        "structuredContent": {"success": False, "error": {"message": "Cart inactive"}},
        "content": [],
    }
    with pytest.raises(McpToolError) as error:
        extract_tool_data(failed)
    assert "Cart inactive" in str(error.value)


def test_classify_exception_maps_auth_timeout_and_network_without_tokens():
    auth = classify_exception(Exception("401 Unauthorized invalid_token"), "secret-token")
    assert isinstance(auth, McpAuthError)
    assert "secret-token" not in str(auth)

    timeout = classify_exception(TimeoutError("request timed out"))
    assert isinstance(timeout, McpNetworkError)
    connect = classify_exception(Exception("connection refused"))
    assert isinstance(connect, McpNetworkError)


# --- OAuth 2.1 + PKCE and token store ---------------------------------------


def test_pkce_and_authorize_url_shape():
    verifier, challenge = oauth.generate_pkce()
    assert 43 <= len(verifier) <= 128
    expected = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest())
        .rstrip(b"=")
        .decode("ascii")
    )
    assert challenge == expected
    verifier2, challenge2 = oauth.generate_pkce()
    assert verifier2 != verifier and challenge2 != challenge

    url = oauth.build_authorize_url(
        "https://mcp.swiggy.com/auth/authorize",
        client_id="cid",
        redirect_uri="http://localhost",
        code_challenge=challenge,
        state="state123",
        scope="mcp:tools",
    )
    assert url.startswith("https://mcp.swiggy.com/auth/authorize?")
    assert "response_type=code" in url
    assert "code_challenge_method=S256" in url
    assert f"code_challenge={challenge}" in url
    assert "redirect_uri=http%3A%2F%2Flocalhost" in url
    assert "scope=mcp%3Atools" in url


def test_parse_redirect_input_accepts_url_or_code():
    code, state = oauth.parse_redirect_input(
        "http://localhost/?code=abc123&state=xyz"
    )
    assert (code, state) == ("abc123", "xyz")
    assert oauth.parse_redirect_input("bare-code") == ("bare-code", None)
    assert oauth.parse_redirect_input("  ") == (None, None)


def test_discover_oauth_endpoints_parses_metadata_and_falls_back():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/.well-known/oauth-authorization-server":
            return httpx.Response(
                200,
                json={
                    "authorization_endpoint": "https://mcp.swiggy.com/auth/authorize",
                    "token_endpoint": "https://mcp.swiggy.com/auth/token",
                    "registration_endpoint": "https://mcp.swiggy.com/auth/register",
                },
            )
        return httpx.Response(404)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    endpoints = oauth.discover_oauth_endpoints(
        "https://mcp.swiggy.com", client=client
    )
    assert endpoints["registration_endpoint"] == "https://mcp.swiggy.com/auth/register"
    client.close()

    def failing(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline", request=request)

    client = httpx.Client(transport=httpx.MockTransport(failing))
    fallback = oauth.discover_oauth_endpoints("https://mcp.swiggy.com", client=client)
    assert fallback == {
        "authorization_endpoint": "https://mcp.swiggy.com/auth/authorize",
        "token_endpoint": "https://mcp.swiggy.com/auth/token",
        "registration_endpoint": "https://mcp.swiggy.com/auth/register",
    }
    client.close()


def test_token_store_roundtrip_and_repr_never_leaks_tokens(tmp_path):
    path = tmp_path / "tokens.json"
    store = _write_token_file(path, expires_in=600)
    assert store.exists() and store.has_token() is True
    record = store.load()
    assert record is not None
    assert record.access_token == FAKE_ACCESS
    assert record.refresh_token == FAKE_REFRESH
    text = repr(record)
    assert FAKE_ACCESS not in text and FAKE_REFRESH not in text
    assert "has_refresh_token=True" in text
    assert store.clear() is True
    assert store.exists() is False and store.clear() is False


def test_get_access_token_refreshes_expired_token_and_persists(tmp_path):
    path = tmp_path / "tokens.json"
    _write_token_file(path, expires_in=-10)
    settings = Settings(swiggy_mcp_token_file=str(path))
    seen: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/auth/token"
        body = json.loads(request.content)
        seen.append(body)
        return httpx.Response(
            200,
            json={
                "access_token": "at_refreshed",
                "refresh_token": "rt_rotated",
                "expires_in": 3600,
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    token = oauth.get_access_token(settings, client=client)
    client.close()
    assert token == "at_refreshed"
    assert seen == [{"grant_type": "refresh_token", "refresh_token": FAKE_REFRESH}]
    record = oauth.TokenStore(path).load()
    assert record is not None
    assert record.access_token == "at_refreshed"
    assert record.refresh_token == "rt_rotated"
    assert oauth.token_is_expired(record, now=time.time()) is False


def test_get_access_token_missing_file_and_failed_refresh_are_auth_errors(tmp_path):
    settings = Settings(swiggy_mcp_token_file=str(tmp_path / "missing.json"))
    with pytest.raises(McpAuthError) as missing:
        oauth.get_access_token(settings)
    assert missing.value.reason == "not_signed_in"

    path = tmp_path / "tokens.json"
    _write_token_file(path, expires_in=-10)
    settings = Settings(swiggy_mcp_token_file=str(path))

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, json={"error": "invalid_grant"})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(McpAuthError) as expired:
        oauth.get_access_token(settings, client=client)
    client.close()
    assert expired.value.reason == "token_refresh_failed"
    assert FAKE_REFRESH not in str(expired.value)


def test_run_login_manual_flow_registers_exchanges_and_saves_tokens(tmp_path):
    path = tmp_path / "tokens.json"
    settings = Settings(
        swiggy_mcp_mode="live",
        swiggy_mcp_token_file=str(path),
        swiggy_mcp_redirect_uri="http://localhost",
    )
    requests: list[tuple[str, dict]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "GET" and request.url.path.endswith(
            "oauth-authorization-server"
        ):
            return httpx.Response(404)
        payload = json.loads(request.content or b"{}")
        requests.append((request.url.path, payload))
        if request.url.path == "/auth/register":
            assert payload["redirect_uris"] == ["http://localhost"]
            assert payload["token_endpoint_auth_method"] == "none"
            return httpx.Response(201, json={"client_id": "cid_registered"})
        if request.url.path == "/auth/token":
            assert payload["grant_type"] == "authorization_code"
            assert payload["code"] == "auth_code_xyz"
            assert payload["redirect_uri"] == "http://localhost"
            assert payload["client_id"] == "cid_registered"
            assert "code_verifier" in payload and len(payload["code_verifier"]) >= 43
            return httpx.Response(
                200,
                json={
                    "access_token": FAKE_ACCESS,
                    "refresh_token": FAKE_REFRESH,
                    "expires_in": 432000,
                },
            )
        return httpx.Response(404)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    result = oauth.run_login(
        settings,
        manual_only=True,
        manual_prompt=lambda _msg: "auth_code_xyz",
        client=client,
    )
    client.close()
    assert result.status == "connected" and result.mode == "live"
    assert result.token_file == str(path)
    assert FAKE_ACCESS not in repr(result)
    assert [p for p, _ in requests] == ["/auth/register", "/auth/token"]
    saved = oauth.TokenStore(path).load()
    assert saved is not None
    assert saved.access_token == FAKE_ACCESS
    assert saved.client_id == "cid_registered"
    status = oauth.token_status(settings)
    assert status["connected"] is True and status["expired"] is False


def test_run_login_manual_flow_rejects_state_mismatch(tmp_path):
    settings = Settings(
        swiggy_mcp_token_file=str(tmp_path / "tokens.json"),
        swiggy_mcp_redirect_uri="http://localhost",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            return httpx.Response(404)
        return httpx.Response(201, json={"client_id": "cid_registered"})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(McpAuthError) as exc:
        oauth.run_login(
            settings,
            manual_only=True,
            manual_prompt=lambda _msg: "http://localhost/?code=c&state=wrong-state",
            client=client,
        )
    client.close()
    assert exc.value.reason == "state_mismatch"
    assert not (tmp_path / "tokens.json").exists()


def test_logout_revokes_best_effort_and_deletes_file(tmp_path):
    path = tmp_path / "tokens.json"
    _write_token_file(path)
    settings = Settings(swiggy_mcp_token_file=str(path))
    seen_auth: list[str | None] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_auth.append(request.headers.get("Authorization"))
        return httpx.Response(200, json={"ok": True})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    assert oauth.logout(settings, client=client) is True
    client.close()
    assert seen_auth == [f"Bearer {FAKE_ACCESS}"]
    assert not path.exists()


def test_login_cli_status_and_logout(tmp_path, monkeypatch, capsys):
    path = tmp_path / "tokens.json"
    settings = Settings(
        swiggy_mcp_mode="live", swiggy_mcp_token_file=str(path)
    )
    monkeypatch.setattr(login_cli, "get_settings", lambda: settings)

    assert login_cli.main(["--status"]) == 1
    output = capsys.readouterr().out
    assert "not connected" in output
    assert "git-ignored" in output

    _write_token_file(path)
    assert login_cli.main(["--status"]) == 0
    output = capsys.readouterr().out
    assert "connected" in output
    assert FAKE_ACCESS not in output and FAKE_REFRESH not in output

    assert login_cli.main(["--logout"]) == 0
    assert not path.exists()
    assert login_cli.main(["--logout"]) == 0


# --- fallback wrapper, status endpoint, service provenance ------------------


def test_fallback_on_network_failure_then_recovers_live(db, tmp_path):
    path = tmp_path / "tokens.json"
    _write_token_file(path)
    settings = Settings(
        swiggy_mcp_mode="live", swiggy_mcp_token_file=str(path)
    )
    assert describe_status(settings).label == "Live: Swiggy MCP"

    fake = FakeTransport(
        {"get_addresses": McpNetworkError("network_unavailable", "Network down.")}
    )
    student = _aarav(db)
    stub = StubSwiggyMcpAdapter(db, settings, student, NOW)
    live = LiveSwiggyMcpAdapter(
        db, settings, student, NOW, transport=fake, stub=stub
    )
    wrapper = FallbackMcpAdapter(live, stub, settings)

    first = wrapper.get_addresses(GetAddressesArgs())
    assert fake.calls and fake.calls[0][0] == "get_addresses"
    assert first.source == "stub" and first.simulated is True
    assert first.addresses  # served by seeded stub data, demo keeps working
    assert wrapper.source == "stub" and wrapper.simulated is True

    status = describe_status(settings)
    assert status.mode == "live"
    assert status.active_source == "stub"
    assert status.label == "Stub"
    assert status.token_present is True
    assert status.fallback_active is True
    assert status.notice is not None and "Network down." in status.notice

    # Network recovers: the next live call succeeds and clears the notice.
    fake.responses["get_addresses"] = ADDRESSES_PAYLOAD
    recovered = wrapper.get_addresses(GetAddressesArgs())
    assert recovered.source == "live" and recovered.simulated is False
    assert wrapper.source == "live" and wrapper.simulated is False
    status = describe_status(settings)
    assert status.active_source == "live"
    assert status.label == "Live: Swiggy MCP"
    assert status.fallback_active is False and status.notice is None


def test_fallback_on_auth_failure_and_missing_login_notice(db, tmp_path):
    path = tmp_path / "tokens.json"
    _write_token_file(path)
    settings = Settings(
        swiggy_mcp_mode="live", swiggy_mcp_token_file=str(path)
    )
    fake = FakeTransport(
        {"get_addresses": McpAuthError("token_rejected", "Swiggy MCP rejected the access token.")}
    )
    student = _aarav(db)
    stub = StubSwiggyMcpAdapter(db, settings, student, NOW)
    live = LiveSwiggyMcpAdapter(
        db, settings, student, NOW, transport=fake, stub=stub
    )
    wrapper = FallbackMcpAdapter(live, stub, settings)
    result = wrapper.get_addresses(GetAddressesArgs())
    assert result.source == "stub"
    status = describe_status(settings)
    assert status.active_source == "stub" and status.fallback_active is True
    assert "rejected the access token" in (status.notice or "")

    # Live mode with no token file at all reports fallback + login hint.
    no_login = Settings(swiggy_mcp_mode="live", swiggy_mcp_token_file=str(tmp_path / "none.json"))
    reset_fallback_state()
    status = describe_status(no_login)
    assert status.mode == "live"
    assert status.active_source == "stub" and status.label == "Stub"
    assert status.token_present is False and status.fallback_active is True
    assert "python -m app.mcp.login" in (status.notice or "")


def test_mcp_status_endpoint_defaults_to_stub(client):
    response = client.get("/api/mcp/status")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "stub"
    assert body["active_source"] == "stub"
    assert body["label"] == "Stub"
    assert body["token_present"] is False
    assert body["fallback_active"] is False
    assert body["notice"] is None


def test_live_mode_api_serves_live_normalised_results_and_stub_coupons(
    client, aarav, monkeypatch, tmp_path
):
    path = tmp_path / "tokens.json"
    _write_token_file(path)
    live_settings = Settings(
        swiggy_mcp_mode="live", swiggy_mcp_token_file=str(path)
    )
    fake = FakeTransport({"get_addresses": ADDRESSES_PAYLOAD})
    monkeypatch.setattr("app.services.mcp.get_settings", lambda: live_settings)
    monkeypatch.setattr(
        "app.mcp.live.build_transport", lambda settings: fake
    )
    _token, headers, _student = aarav

    status = client.get("/api/mcp/status").json()
    assert status["mode"] == "live"
    assert status["active_source"] == "live"
    assert status["label"] == "Live: Swiggy MCP"
    assert status["token_present"] is True
    assert status["live_url"] == live_settings.swiggy_mcp_url

    response = client.post("/api/mcp/tools/get_addresses", json={}, headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["source"] == "live" and body["simulated"] is False
    assert body["result"]["source"] == "live"
    assert body["result"]["addresses"][0]["id"] >= 1_000_000
    assert fake.calls[0][0] == "get_addresses"

    # Coupon tool is not on the live allowlist: served by the Stub, labelled Stub.
    coupon = client.post(
        "/api/mcp/tools/fetch_food_coupons",
        json={"restaurantId": 1, "addressId": 1},
        headers=headers,
    )
    assert coupon.status_code == 200, coupon.text
    coupon_body = coupon.json()
    assert coupon_body["source"] == "stub" and coupon_body["simulated"] is True
    assert coupon_body["result"]["source"] == "stub"

    activity = client.get("/api/mcp/activity").json()
    by_tool = {row["tool_name"]: row for row in activity}
    assert by_tool["get_addresses"]["source"] == "live"
    assert by_tool["get_addresses"]["simulated"] is False
    assert by_tool["fetch_food_coupons"]["source"] == "stub"
    assert by_tool["fetch_food_coupons"]["simulated"] is True


def test_live_mode_api_falls_back_to_stub_with_visible_notice(
    client, aarav, monkeypatch, tmp_path
):
    path = tmp_path / "tokens.json"
    _write_token_file(path)
    live_settings = Settings(
        swiggy_mcp_mode="live", swiggy_mcp_token_file=str(path)
    )
    fake = FakeTransport(
        {
            "get_addresses": McpNetworkError(
                "network_unavailable", "Could not reach the Swiggy MCP server."
            )
        }
    )
    monkeypatch.setattr("app.services.mcp.get_settings", lambda: live_settings)
    monkeypatch.setattr(
        "app.mcp.live.build_transport", lambda settings: fake
    )
    _token, headers, _student = aarav

    response = client.post("/api/mcp/tools/get_addresses", json={}, headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["source"] == "stub" and body["simulated"] is True
    assert body["result"]["source"] == "stub"
    assert body["result"]["addresses"]
    assert fake.calls[0][0] == "get_addresses"

    status = client.get("/api/mcp/status").json()
    assert status["mode"] == "live"
    assert status["active_source"] == "stub"
    assert status["label"] == "Stub"
    assert status["fallback_active"] is True
    assert "Could not reach the Swiggy MCP server." in status["notice"]

    activity = client.get("/api/mcp/activity").json()
    assert activity[0]["tool_name"] == "get_addresses"
    assert activity[0]["source"] == "stub"
    assert activity[0]["simulated"] is True


def test_factory_live_mode_builds_fallback_wrapper_and_uses_transport_hook(
    db, monkeypatch, tmp_path
):
    path = tmp_path / "tokens.json"
    _write_token_file(path)
    settings = Settings(
        swiggy_mcp_mode="live", swiggy_mcp_token_file=str(path)
    )
    fake = FakeTransport({"get_addresses": ADDRESSES_PAYLOAD})
    monkeypatch.setattr(
        "app.mcp.live.build_transport", lambda settings: fake
    )
    student = _aarav(db)
    adapter = build_adapter(db, settings, student, NOW)
    assert isinstance(adapter, FallbackMcpAdapter)
    result = adapter.get_addresses(GetAddressesArgs())
    assert result.source == "live"
    assert fake.calls == [("get_addresses", {"page": 1, "pageSize": 10})]
    assert adapter.source == "live"


def test_service_records_per_call_source_when_fallback_switches(client, aarav, monkeypatch, tmp_path):
    """Mixed activity: live call, then fallback, then stub-only coupon."""
    path = tmp_path / "tokens.json"
    _write_token_file(path)
    live_settings = Settings(
        swiggy_mcp_mode="live", swiggy_mcp_token_file=str(path)
    )
    state = {"fail": False}

    def addresses(_arguments):
        if state["fail"]:
            raise McpNetworkError("network_unavailable", "Network down.")
        return ADDRESSES_PAYLOAD

    fake = FakeTransport({"get_addresses": addresses})
    monkeypatch.setattr("app.services.mcp.get_settings", lambda: live_settings)
    monkeypatch.setattr("app.mcp.live.build_transport", lambda settings: fake)
    _token, headers, _student = aarav

    first = client.post("/api/mcp/tools/get_addresses", json={}, headers=headers)
    assert first.json()["source"] == "live"
    state["fail"] = True
    second = client.post("/api/mcp/tools/get_addresses", json={}, headers=headers)
    assert second.json()["source"] == "stub"
    assert second.json()["result"]["source"] == "stub"

    activity = client.get("/api/mcp/activity").json()
    assert [row["source"] for row in activity] == ["stub", "live"]
    assert [row["simulated"] for row in activity] == [True, False]
