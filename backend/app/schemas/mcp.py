"""Pydantic contracts for the Swiggy Food MCP adapter (PRD F10).

Tool names and argument names mirror the Swiggy Food MCP reference:
https://mcp.swiggy.com/builders/docs/reference/food/

All money returned by this API is integer paise (never rupees). The local
Stub adapter reads seeded CampusBite rows; a live MCP client can implement the
same `McpAdapter` interface later.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

McpSource = Literal["stub", "live"]


class McpResult(BaseModel):
    source: McpSource = "stub"
    simulated: bool = True


# --- tool argument schemas (camelCase keys match the MCP docs) ----------------


def _require_pair(latitude: float | None, longitude: float | None, model: str) -> None:
    if (latitude is None) != (longitude is None):
        raise ValueError(f"{model}: latitude and longitude must be passed together")


class GetAddressesArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    page: int = Field(default=1, ge=1)
    pageSize: int = Field(default=10, ge=1, le=10)
    explicitAddressId: int | None = Field(default=None, ge=1)
    selectedAddressId: int | None = Field(default=None, ge=1)
    latitude: float | None = None
    longitude: float | None = None

    @model_validator(mode="after")
    def _check_coordinates(self) -> "GetAddressesArgs":
        _require_pair(self.latitude, self.longitude, "get_addresses")
        return self


class SearchRestaurantsArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(min_length=1, max_length=120)
    addressId: int | None = Field(default=None, ge=1)
    latitude: float | None = None
    longitude: float | None = None
    offset: int = Field(default=0, ge=0)
    filters: list[str] | None = None
    sortKey: str | None = Field(default=None, max_length=80)

    @field_validator("query")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("query cannot be empty")
        return trimmed

    @model_validator(mode="after")
    def _check_coordinates(self) -> "SearchRestaurantsArgs":
        _require_pair(self.latitude, self.longitude, "search_restaurants")
        return self


class GetRestaurantMenuArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    restaurantId: int = Field(ge=1)
    addressId: int | None = Field(default=None, ge=1)
    latitude: float | None = None
    longitude: float | None = None
    page: int = Field(default=1, ge=1)
    pageSize: int = Field(default=5, ge=1)

    @field_validator("pageSize")
    @classmethod
    def _clamp_page_size(cls, value: int) -> int:
        # Swiggy clamps menu pageSize to a maximum of 8 categories.
        return min(value, 8)

    @model_validator(mode="after")
    def _check_coordinates(self) -> "GetRestaurantMenuArgs":
        _require_pair(self.latitude, self.longitude, "get_restaurant_menu")
        return self


class CartItemArg(BaseModel):
    model_config = ConfigDict(extra="forbid")

    menu_item_id: int = Field(ge=1)
    quantity: int = Field(ge=0, le=99)


class UpdateFoodCartArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    restaurantId: int = Field(ge=1)
    cartItems: list[CartItemArg]
    addressId: int | None = Field(default=None, ge=1)
    latitude: float | None = None
    longitude: float | None = None
    restaurantName: str | None = Field(default=None, max_length=120)
    cutleryOptIn: bool | None = None

    @field_validator("restaurantName")
    @classmethod
    def _clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed or None

    @model_validator(mode="after")
    def _check_coordinates(self) -> "UpdateFoodCartArgs":
        _require_pair(self.latitude, self.longitude, "update_food_cart")
        return self


class GetFoodCartArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    addressId: int = Field(ge=1)
    restaurantName: str | None = Field(default=None, max_length=120)


class FetchFoodCouponsArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    restaurantId: int = Field(ge=1)
    addressId: int = Field(ge=1)
    couponCode: str | None = Field(default=None, max_length=40)


class ApplyFoodCouponArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    couponCode: str = Field(min_length=1, max_length=40)
    addressId: int = Field(ge=1)
    cartId: str | None = Field(default=None, max_length=80)

    @field_validator("couponCode")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("couponCode cannot be empty")
        return trimmed


class TrackFoodOrderArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    orderId: int | None = Field(default=None, ge=1)


class SearchMenuArgs(BaseModel):
    """Live-only dish search (PRD F16); not part of the eight-tool stub interface."""

    model_config = ConfigDict(extra="forbid")

    query: str = Field(min_length=1, max_length=120)
    addressId: int | None = Field(default=None, ge=1)
    restaurantIdOfAddedItem: int | None = Field(default=None, ge=1)
    vegFilter: Literal[0, 1] | None = None
    offset: int = Field(default=0, ge=0)

    @field_validator("query")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("query cannot be empty")
        return trimmed


# --- tool result schemas ------------------------------------------------------


class McpAddressOut(BaseModel):
    id: int
    address_line: str
    phone_number: str | None = None
    address_category: str
    address_tag: str | None = None


class McpPaginationOut(BaseModel):
    page: int
    page_size: int
    total: int
    total_pages: int
    has_more: bool


class McpResolutionOut(BaseModel):
    default_address_id: int | None = None
    resolution_source: str
    needs_user_clarification: bool
    candidate_address_ids: list[int] = Field(default_factory=list)


class GetAddressesOut(McpResult):
    addresses: list[McpAddressOut]
    pagination: McpPaginationOut
    resolution: McpResolutionOut


class McpRestaurantOut(BaseModel):
    id: int
    name: str
    cuisines: list[str]
    avg_rating: float | None = None
    total_ratings: int
    cost_for_two_paise: int | None = None
    area_name: str | None = None
    distance_km: float
    delivery_time_minutes: int | None = None
    veg: bool
    offer: str | None = None
    image_url: str | None = None
    availability_status: Literal["OPEN", "CLOSED", "UNAVAILABLE"] = "OPEN"


class McpDishOut(BaseModel):
    id: int
    name: str
    price_paise: int
    is_veg: bool
    description: str | None = None
    image_url: str | None = None
    category: str
    in_stock: bool = True
    restaurant_id: int
    restaurant_name: str
    restaurant_rating: float | None = None
    restaurant_area_name: str | None = None
    delivery_time_minutes: int | None = None


class SearchRestaurantsOut(McpResult):
    restaurants: list[McpRestaurantOut]
    dishes: list[McpDishOut]
    next_offset: int | None = None
    query: str
    total_restaurants: int
    has_more: bool


class McpMenuItemOut(BaseModel):
    id: int
    name: str
    description: str | None = None
    price_paise: int
    in_stock: bool = True
    is_veg: bool
    is_bestseller: bool | None = None
    image_url: str | None = None
    has_variants: bool = False
    has_addons: bool = False


class McpMenuCategoryOut(BaseModel):
    title: str
    category_id: str
    image_url: str | None = None
    total_items: int
    has_more_items: bool = False
    items: list[McpMenuItemOut]


class McpMenuRestaurantOut(BaseModel):
    id: int
    name: str
    city: str | None = None
    area_name: str | None = None
    cuisines: list[str]
    avg_rating: float | None = None
    total_ratings: int
    cost_for_two_paise: int | None = None
    is_open: bool = True
    address: str | None = None
    image_url: str | None = None


class GetRestaurantMenuOut(McpResult):
    restaurant: McpMenuRestaurantOut
    categories: list[McpMenuCategoryOut]
    total_categories: int
    page: int
    page_size: int
    has_more: bool


class McpCartRestaurantOut(BaseModel):
    id: int
    name: str
    area: str | None = None


class McpCartItemOut(BaseModel):
    menu_item_id: int
    name: str
    image_url: str | None = None
    quantity: int
    is_veg: bool
    unit_price_paise: int
    subtotal_paise: int
    final_price_paise: int
    in_stock: bool = True


class McpCartPricingOut(BaseModel):
    item_total_paise: int
    delivery_charge_paise: int
    taxes_and_charges_paise: int = 0
    coupon_discount_paise: int = 0
    to_pay_paise: int


class McpCartCapOut(BaseModel):
    cap_paise: int
    exceeded: bool
    over_by_paise: int
    warning: str | None = None


class McpCartOut(McpResult):
    cart_id: str | None = None
    restaurant: McpCartRestaurantOut | None = None
    items: list[McpCartItemOut] = Field(default_factory=list)
    item_count: int = 0
    pricing: McpCartPricingOut
    coupon_code: str | None = None
    coupon_discount_paise: int = 0
    cap: McpCartCapOut


class ApplyFoodCouponOut(McpCartOut):
    applied: bool = False
    message: str = ""


class McpCouponOut(BaseModel):
    id: str
    applicable: bool
    title: str
    subtitle: str | None = None
    description: str | None = None
    ribbon_text: str | None = None
    min_subtotal_paise: int
    discount_paise: int


class McpCouponSectionOut(BaseModel):
    title: str
    type: str = "coupon"
    coupons: list[McpCouponOut]


class McpCouponSummaryOut(BaseModel):
    total_coupons: int
    applicable_coupons: int
    sections_count: int
    filter_applied: str | None = None


class FetchFoodCouponsOut(McpResult):
    status_message: str | None = None
    coupon_sections: list[McpCouponSectionOut]
    summary: McpCouponSummaryOut


class McpTrackedOrderOut(BaseModel):
    order_id: int
    drop_id: int | None = None
    title: str
    subtitle: str
    eta_text: str | None = None
    order_status: str
    progress_percentage: str | None = None
    pickup_window_start: datetime | None = None
    pickup_window_end: datetime | None = None


class TrackFoodOrderOut(McpResult):
    orders: list[McpTrackedOrderOut]
    status_message: str | None = None


class McpToolCallOut(BaseModel):
    tool_name: str
    arguments: dict[str, Any]
    result: dict[str, Any]
    source: str
    simulated: bool
    duration_ms: int


class McpActivityOut(BaseModel):
    id: int
    tool_name: str
    arguments: dict[str, Any]
    result_summary: str
    duration_ms: int
    source: str
    simulated: bool
    created_at: datetime


class McpStatusOut(BaseModel):
    """Active Swiggy MCP mode for the UI badge and fallback notice (PRD F16)."""

    mode: Literal["stub", "live"] = "stub"
    active_source: Literal["stub", "live"] = "stub"
    label: str = "Stub"
    live_url: str | None = None
    token_present: bool = False
    fallback_active: bool = False
    notice: str | None = None
