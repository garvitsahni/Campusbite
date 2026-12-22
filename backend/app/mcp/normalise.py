"""Normalise live Swiggy Food MCP payloads into the existing schemas (PRD F16).

Rules:
- every money value is converted from Swiggy rupees to integer paise exactly once,
  at the adapter boundary (`rupees_to_paise`); nothing downstream sees rupees
- live string IDs (address / restaurant / menu item) map to stable integer IDs
  for the existing `app/schemas/mcp.py` contracts; reverse lookups are kept in
  the per-process `LiveIdRegistry`
- no ratings, offers, delivery times or nutrition are invented: missing live
  fields stay `None` / `0` / `False` defaults
- cart pricing is whatever Swiggy returned (in paise); the Builders Club cap
  verdict still comes from the deterministic `engines/mcp_cart.py`
"""

from __future__ import annotations

import hashlib
import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any

from app.config import Settings
from app.engines import mcp_cart
from app.mcp.errors import McpLiveError
from app.schemas.mcp import (
    GetAddressesOut,
    GetRestaurantMenuOut,
    McpAddressOut,
    McpCartCapOut,
    McpCartItemOut,
    McpCartOut,
    McpCartPricingOut,
    McpCartRestaurantOut,
    McpDishOut,
    McpMenuCategoryOut,
    McpMenuItemOut,
    McpMenuRestaurantOut,
    McpPaginationOut,
    McpResolutionOut,
    McpRestaurantOut,
    SearchRestaurantsOut,
)

CAP_WARNING = (
    "Cart total exceeds the Builders Club order cap. Reduce items before checkout."
)

# Live IDs are hashed into a high integer range so they can never collide with
# seeded CampusBite primary keys (1..N).
ID_OFFSET = 1_000_000
ID_MODULUS = 900_000_000

_NUMBER_RE = re.compile(r"-?\d+(?:\.\d+)?")


class LiveIdRegistry:
    """Maps live Swiggy string IDs <-> stable integer IDs for the schemas."""

    def __init__(self) -> None:
        self._by_int: dict[int, tuple[str, str]] = {}
        self._by_key: dict[tuple[str, str], int] = {}

    def to_int(self, kind: str, external_id: str) -> int:
        external = str(external_id)
        key = (kind, external)
        existing = self._by_key.get(key)
        if existing is not None:
            return existing
        digest = hashlib.blake2b(
            f"{kind}:{external}".encode("utf-8"), digest_size=8
        ).digest()
        candidate = ID_OFFSET + int.from_bytes(digest, "big") % ID_MODULUS
        while candidate in self._by_int and self._by_int[candidate] != key:
            candidate += 1
        self._by_int[candidate] = key
        self._by_key[key] = candidate
        return candidate

    def to_external(self, kind: str, internal_id: int) -> str:
        stored = self._by_int.get(internal_id)
        if stored is None or stored[0] != kind:
            raise McpLiveError(
                "unknown_live_id",
                f"Unknown live {kind} id {internal_id}; refresh it from the adapter first.",
            )
        return stored[1]

    def known(self, kind: str, internal_id: int) -> bool:
        stored = self._by_int.get(internal_id)
        return stored is not None and stored[0] == kind


# --- scalar helpers -----------------------------------------------------------


def rupees_to_paise(value: Any) -> int | None:
    """Convert a Swiggy rupee amount (number or "₹249"/"Rs. 1,299.50") to paise."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        try:
            amount = Decimal(str(value))
        except InvalidOperation:
            return None
    elif isinstance(value, str):
        cleaned = (
            value.replace("₹", "")
            .replace(",", "")
            .replace("Rs.", "")
            .replace("Rs", "")
            .strip()
        )
        match = _NUMBER_RE.search(cleaned)
        if match is None:
            return None
        try:
            amount = Decimal(match.group(0))
        except InvalidOperation:
            return None
    else:
        return None
    return int((amount * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _to_int(value: Any, default: int | None = None) -> int | None:
    if value is None or isinstance(value, bool):
        return default
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value)
    if isinstance(value, str):
        try:
            return int(Decimal(value.strip().replace(",", "")))
        except (InvalidOperation, ValueError):
            return default
    return default


def _to_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        cleaned = value.strip().replace(",", "")
        if cleaned in {"", "-", "NEW", "New"}:
            return None
        try:
            return float(Decimal(cleaned))
        except (InvalidOperation, ValueError):
            return None
    return None


def _to_bool(value: Any, default: bool) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in {"true", "1", "yes", "veg"}:
            return True
        if lowered in {"false", "0", "no", "nonveg", "non-veg"}:
            return False
    return default


def unwrap_envelope(payload: Any) -> dict[str, Any]:
    """Accept either structuredContent directly or a {success, data} envelope."""
    if not isinstance(payload, dict):
        return {}
    if payload.get("success") is True and isinstance(payload.get("data"), dict):
        return payload["data"]
    return payload


def _page_count(total: int, page_size: int) -> int:
    if total <= 0 or page_size <= 0:
        return 0
    return (total + page_size - 1) // page_size


def _meta(source: str, simulated: bool) -> dict[str, Any]:
    return {"source": source, "simulated": simulated}


# --- addresses ----------------------------------------------------------------


def normalise_addresses(
    payload: Any,
    registry: LiveIdRegistry,
    *,
    source: str = "live",
    simulated: bool = False,
) -> GetAddressesOut:
    body = unwrap_envelope(payload)
    addresses: list[McpAddressOut] = []
    for row in body.get("addresses") or []:
        if not isinstance(row, dict):
            continue
        external_id = row.get("id")
        if external_id is None or str(external_id).strip() == "":
            continue
        addresses.append(
            McpAddressOut(
                id=registry.to_int("address", str(external_id)),
                address_line=str(
                    row.get("addressLine") or row.get("address_line") or "Saved address"
                ),
                phone_number=row.get("phoneNumber") or row.get("phone_number"),
                address_category=str(
                    row.get("addressCategory")
                    or row.get("address_category")
                    or "Saved"
                ),
                address_tag=row.get("addressTag") or row.get("address_tag"),
            )
        )

    pagination_raw = body.get("pagination") or {}
    page = _to_int(pagination_raw.get("page"), 1) or 1
    page_size = (
        _to_int(pagination_raw.get("pageSize") or pagination_raw.get("page_size"), 10)
        or 10
    )
    total = _to_int(pagination_raw.get("total"), len(addresses)) or 0
    total_pages = (
        _to_int(
            pagination_raw.get("totalPages") or pagination_raw.get("total_pages"),
            _page_count(total, page_size),
        )
        or 0
    )
    has_more = pagination_raw.get("hasMore")
    if has_more is None:
        has_more = page * page_size < total

    resolution_raw = body.get("resolution") or {}
    default_external = resolution_raw.get("defaultAddressId") or resolution_raw.get(
        "default_address_id"
    )
    default_id = (
        registry.to_int("address", str(default_external))
        if default_external is not None and str(default_external).strip() != ""
        else None
    )
    candidates_raw = (
        resolution_raw.get("candidateAddressIds")
        or resolution_raw.get("candidate_address_ids")
        or []
    )
    candidates = [
        registry.to_int("address", str(candidate))
        for candidate in candidates_raw
        if candidate is not None and str(candidate).strip() != ""
    ]
    if not candidates:
        candidates = [address.id for address in addresses]
    resolution_source = str(
        resolution_raw.get("resolutionSource")
        or resolution_raw.get("resolution_source")
        or "ranked_saved_address"
    )
    needs_clarification = resolution_raw.get(
        "needsUserClarification", resolution_raw.get("needs_user_clarification")
    )
    return GetAddressesOut(
        addresses=addresses,
        pagination=McpPaginationOut(
            page=page,
            page_size=page_size,
            total=total,
            total_pages=total_pages,
            has_more=bool(has_more),
        ),
        resolution=McpResolutionOut(
            default_address_id=default_id,
            resolution_source=resolution_source,
            needs_user_clarification=bool(needs_clarification),
            candidate_address_ids=candidates,
        ),
        **_meta(source, simulated),
    )


# --- restaurants & dishes -----------------------------------------------------


def normalise_restaurant(
    row: Any, registry: LiveIdRegistry
) -> McpRestaurantOut | None:
    if not isinstance(row, dict):
        return None
    external_id = row.get("id")
    if external_id is None or str(external_id).strip() == "":
        return None
    status = str(row.get("availabilityStatus") or "OPEN").upper()
    if status not in {"OPEN", "CLOSED", "UNAVAILABLE"}:
        status = "OPEN"
    cuisines = row.get("cuisines")
    return McpRestaurantOut(
        id=registry.to_int("restaurant", str(external_id)),
        name=str(row.get("name") or "Restaurant"),
        cuisines=[str(c) for c in cuisines] if isinstance(cuisines, list) else [],
        avg_rating=_to_float(row.get("avgRating")),
        total_ratings=_to_int(row.get("totalRatings"), 0) or 0,
        cost_for_two_paise=rupees_to_paise(row.get("costForTwo")),
        area_name=row.get("areaName"),
        distance_km=_to_float(row.get("distanceKm")) or 0.0,
        delivery_time_minutes=_to_int(row.get("deliveryTimeMinutes")),
        veg=_to_bool(row.get("veg"), False),
        offer=row.get("offer"),
        image_url=row.get("imageUrl"),
        availability_status=status,  # type: ignore[arg-type]
    )


def normalise_dish(
    row: Any, registry: LiveIdRegistry, *, fallback_restaurant_name: str = ""
) -> McpDishOut | None:
    if not isinstance(row, dict):
        return None
    external_id = row.get("id")
    if external_id is None:
        external_id = row.get("menu_item_id")
    price_paise = rupees_to_paise(row.get("price"))
    if external_id is None or price_paise is None:
        return None
    restaurant_external = row.get("restaurantId") or row.get("restaurant_id")
    restaurant_id = (
        registry.to_int("restaurant", str(restaurant_external))
        if restaurant_external is not None and str(restaurant_external).strip() != ""
        else 0
    )
    return McpDishOut(
        id=registry.to_int("menu_item", str(external_id)),
        name=str(row.get("name") or "Dish"),
        price_paise=price_paise,
        is_veg=_to_bool(row.get("isVeg"), False),
        description=row.get("description"),
        image_url=row.get("imageUrl"),
        category=str(row.get("category") or "Menu"),
        in_stock=_to_bool(row.get("inStock"), True),
        restaurant_id=restaurant_id,
        restaurant_name=str(
            row.get("restaurantName")
            or row.get("restaurant_name")
            or fallback_restaurant_name
        ),
        restaurant_rating=_to_float(row.get("restaurantRating")),
        restaurant_area_name=row.get("restaurantAreaName"),
        delivery_time_minutes=_to_int(row.get("deliveryTimeMinutes")),
    )


def normalise_search_restaurants(
    payload: Any,
    registry: LiveIdRegistry,
    *,
    query: str,
    source: str = "live",
    simulated: bool = False,
) -> SearchRestaurantsOut:
    body = unwrap_envelope(payload)
    restaurants: list[McpRestaurantOut] = []
    for row in body.get("restaurants") or []:
        normalised = normalise_restaurant(row, registry)
        if normalised is not None:
            restaurants.append(normalised)
    by_external = {
        registry.to_external("restaurant", restaurant.id): restaurant.name
        for restaurant in restaurants
    }
    dishes: list[McpDishOut] = []
    for row in body.get("dishes") or []:
        external_restaurant = None
        if isinstance(row, dict):
            external_restaurant = row.get("restaurantId") or row.get("restaurant_id")
        fallback_name = (
            by_external.get(str(external_restaurant), "")
            if external_restaurant is not None
            else ""
        )
        dish = normalise_dish(row, registry, fallback_restaurant_name=fallback_name)
        if dish is not None:
            dishes.append(dish)

    next_offset = _to_int(body.get("nextOffset"))
    total_restaurants = _to_int(body.get("totalRestaurants"), len(restaurants)) or 0
    has_more = body.get("hasMore")
    if has_more is None:
        has_more = next_offset is not None
    return SearchRestaurantsOut(
        restaurants=restaurants,
        dishes=dishes,
        next_offset=next_offset,
        query=str(body.get("query") or query),
        total_restaurants=total_restaurants,
        has_more=bool(has_more),
        **_meta(source, simulated),
    )


def normalise_search_menu(
    payload: Any,
    registry: LiveIdRegistry,
    *,
    query: str,
    source: str = "live",
    simulated: bool = False,
) -> SearchRestaurantsOut:
    """search_menu returns dishes across restaurants; reuse SearchRestaurantsOut."""
    body = unwrap_envelope(payload)
    dishes: list[McpDishOut] = []
    for row in body.get("items") or []:
        dish = normalise_dish(row, registry)
        if dish is not None:
            dishes.append(dish)
    next_offset = _to_int(body.get("nextOffset"))
    total_items = _to_int(body.get("totalItems"), len(dishes)) or 0
    has_more = body.get("hasMore")
    if has_more is None:
        has_more = next_offset is not None
    return SearchRestaurantsOut(
        restaurants=[],
        dishes=dishes,
        next_offset=next_offset,
        query=str(body.get("query") or query),
        total_restaurants=0,
        has_more=bool(has_more),
        **_meta(source, simulated),
    )


# --- menu ---------------------------------------------------------------------


def _menu_item(row: Any, registry: LiveIdRegistry) -> McpMenuItemOut | None:
    if not isinstance(row, dict):
        return None
    external_id = row.get("id") or row.get("menu_item_id")
    price_paise = rupees_to_paise(row.get("price"))
    if external_id is None or price_paise is None:
        return None
    return McpMenuItemOut(
        id=registry.to_int("menu_item", str(external_id)),
        name=str(row.get("name") or "Item"),
        description=row.get("description"),
        price_paise=price_paise,
        in_stock=_to_bool(row.get("inStock"), True),
        is_veg=_to_bool(row.get("isVeg"), False),
        is_bestseller=_to_bool(row.get("isBestseller"), False)
        if row.get("isBestseller") is not None
        else None,
        image_url=row.get("imageUrl"),
        has_variants=_to_bool(row.get("hasVariants"), False),
        has_addons=_to_bool(row.get("hasAddons"), False),
    )


def _category(
    row: dict[str, Any],
    registry: LiveIdRegistry,
    *,
    fallback_id: str,
    title_prefix: str = "",
) -> McpMenuCategoryOut:
    items_raw = row.get("items") or []
    items = [item for item in (_menu_item(x, registry) for x in items_raw) if item]
    total_items = _to_int(row.get("totalItems"), len(items)) or len(items)
    category_id = row.get("categoryId") or row.get("category_id") or fallback_id
    title = str(row.get("title") or "Menu")
    return McpMenuCategoryOut(
        title=f"{title_prefix}{title}",
        category_id=str(category_id),
        image_url=row.get("imageUrl"),
        total_items=total_items,
        has_more_items=_to_bool(row.get("hasMoreItems"), False),
        items=items,
    )


def normalise_menu(
    payload: Any,
    registry: LiveIdRegistry,
    *,
    page: int,
    page_size: int,
    source: str = "live",
    simulated: bool = False,
) -> GetRestaurantMenuOut:
    body = unwrap_envelope(payload)
    restaurant_raw = body.get("restaurant") or {}
    external_id = restaurant_raw.get("id")
    if external_id is None or str(external_id).strip() == "":
        raise McpLiveError("invalid_payload", "Swiggy menu response had no restaurant id.")
    restaurant_id = registry.to_int("restaurant", str(external_id))
    cost_paise = None
    cost_message = restaurant_raw.get("costForTwoMessage")
    if isinstance(cost_message, str):
        cost_paise = rupees_to_paise(cost_message)
    if cost_paise is None:
        cost_paise = rupees_to_paise(restaurant_raw.get("costForTwo"))
    cuisines = restaurant_raw.get("cuisines")
    categories: list[McpMenuCategoryOut] = []
    for index, raw in enumerate(body.get("categories") or []):
        if not isinstance(raw, dict):
            continue
        parent_title = str(raw.get("title") or "Menu")
        subcategories = raw.get("subcategories")
        if isinstance(subcategories, list) and subcategories:
            for sub_index, sub in enumerate(subcategories):
                if not isinstance(sub, dict):
                    continue
                categories.append(
                    _category(
                        sub,
                        registry,
                        fallback_id=f"{external_id}-{index}-{sub_index}",
                        title_prefix=f"{parent_title}/",
                    )
                )
        else:
            categories.append(
                _category(
                    raw,
                    registry,
                    fallback_id=f"{external_id}-{index}",
                )
            )
    response_page = _to_int(body.get("page"), page) or page
    response_page_size = _to_int(body.get("pageSize"), page_size) or page_size
    total_categories = (
        _to_int(body.get("totalCategories"), len(categories)) or len(categories)
    )
    return GetRestaurantMenuOut(
        restaurant=McpMenuRestaurantOut(
            id=restaurant_id,
            name=str(restaurant_raw.get("name") or "Restaurant"),
            city=restaurant_raw.get("city"),
            area_name=restaurant_raw.get("areaName"),
            cuisines=[str(c) for c in cuisines] if isinstance(cuisines, list) else [],
            avg_rating=_to_float(restaurant_raw.get("avgRating")),
            total_ratings=_to_int(
                restaurant_raw.get("totalRatingsString")
                if restaurant_raw.get("totalRatingsString") is not None
                else restaurant_raw.get("totalRatings"),
                0,
            )
            or 0,
            cost_for_two_paise=cost_paise,
            is_open=_to_bool(restaurant_raw.get("isOpen"), True),
            address=restaurant_raw.get("address"),
            image_url=restaurant_raw.get("imageUrl"),
        ),
        categories=categories,
        total_categories=total_categories,
        page=response_page,
        page_size=response_page_size,
        has_more=_to_bool(body.get("hasMore"), False),
        **_meta(source, simulated),
    )


# --- cart ---------------------------------------------------------------------


def normalise_cart(
    payload: Any,
    registry: LiveIdRegistry,
    settings: Settings,
    *,
    source: str = "live",
    simulated: bool = False,
) -> McpCartOut:
    body = unwrap_envelope(payload)
    inner = body.get("data") if isinstance(body.get("data"), dict) else body
    if not isinstance(inner, dict):
        inner = {}

    restaurant_raw = inner.get("restaurant") if isinstance(inner.get("restaurant"), dict) else {}
    restaurant_external = restaurant_raw.get("id")
    restaurant = None
    if restaurant_external is not None and str(restaurant_external).strip() != "":
        restaurant = McpCartRestaurantOut(
            id=registry.to_int("restaurant", str(restaurant_external)),
            name=str(restaurant_raw.get("name") or ""),
            area=restaurant_raw.get("area"),
        )

    items: list[McpCartItemOut] = []
    for row in inner.get("items") or []:
        if not isinstance(row, dict):
            continue
        external_item = row.get("menu_item_id") or row.get("id")
        quantity = _to_int(row.get("quantity"), 0) or 0
        if external_item is None or quantity <= 0:
            continue
        subtotal_paise = rupees_to_paise(row.get("subtotal"))
        if subtotal_paise is None:
            subtotal_paise = rupees_to_paise(row.get("final_price"))
        final_paise = rupees_to_paise(
            row.get("final_price")
            if row.get("final_price") is not None
            else row.get("total")
        )
        if final_paise is None:
            final_paise = subtotal_paise or 0
        if subtotal_paise is None:
            subtotal_paise = final_paise
        unit_paise = (subtotal_paise + quantity // 2) // quantity
        items.append(
            McpCartItemOut(
                menu_item_id=registry.to_int("menu_item", str(external_item)),
                name=str(row.get("name") or "Item"),
                image_url=row.get("imageUrl"),
                quantity=quantity,
                is_veg=_to_bool(row.get("is_veg"), False),
                unit_price_paise=unit_paise,
                subtotal_paise=subtotal_paise,
                final_price_paise=final_paise,
                in_stock=_to_bool(row.get("in_stock"), True),
            )
        )

    pricing_raw = inner.get("pricing") if isinstance(inner.get("pricing"), dict) else {}
    offers = inner.get("offers") if isinstance(inner.get("offers"), dict) else {}
    item_total = rupees_to_paise(pricing_raw.get("item_total")) or 0
    delivery = rupees_to_paise(pricing_raw.get("delivery_charge")) or 0
    taxes = rupees_to_paise(pricing_raw.get("taxes_and_charges")) or 0
    coupon_discount = rupees_to_paise(offers.get("coupon_discount")) or 0
    if coupon_discount < 0:
        coupon_discount = 0
    to_pay = rupees_to_paise(pricing_raw.get("to_pay"))
    if to_pay is None:
        to_pay = max(0, item_total + delivery + taxes - coupon_discount)
    # Swiggy sometimes auto-suggests a coupon with discount 0: only report it
    # as applied when a positive discount actually applies.
    coupon_code = offers.get("coupon_applied") if coupon_discount > 0 else None
    if not items and item_total == 0 and to_pay == 0 and not inner.get("cart_id"):
        return _empty_cart(settings, source=source, simulated=simulated)

    cap = mcp_cart.check_cart_cap(to_pay, settings=settings)
    return McpCartOut(
        cart_id=str(inner["cart_id"]) if inner.get("cart_id") else None,
        restaurant=restaurant,
        items=items,
        item_count=sum(item.quantity for item in items),
        pricing=McpCartPricingOut(
            item_total_paise=item_total,
            delivery_charge_paise=delivery,
            taxes_and_charges_paise=taxes,
            coupon_discount_paise=coupon_discount,
            to_pay_paise=to_pay,
        ),
        coupon_code=str(coupon_code) if coupon_code else None,
        coupon_discount_paise=coupon_discount,
        cap=McpCartCapOut(
            cap_paise=cap.cap_paise,
            exceeded=cap.exceeded,
            over_by_paise=cap.over_by_paise,
            warning=CAP_WARNING if cap.exceeded else None,
        ),
        **_meta(source, simulated),
    )


def _empty_cart(
    settings: Settings, *, source: str, simulated: bool
) -> McpCartOut:
    cap = mcp_cart.check_cart_cap(0, settings=settings)
    return McpCartOut(
        cart_id=None,
        restaurant=None,
        items=[],
        item_count=0,
        pricing=McpCartPricingOut(
            item_total_paise=0,
            delivery_charge_paise=0,
            taxes_and_charges_paise=0,
            coupon_discount_paise=0,
            to_pay_paise=0,
        ),
        coupon_code=None,
        coupon_discount_paise=0,
        cap=McpCartCapOut(
            cap_paise=cap.cap_paise,
            exceeded=cap.exceeded,
            over_by_paise=cap.over_by_paise,
            warning=None,
        ),
        **_meta(source, simulated),
    )
