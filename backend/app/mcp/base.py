"""Single replaceable Swiggy Food MCP adapter interface (PRD F10).

The eight methods below mirror the real tool names and argument shapes from
https://mcp.swiggy.com/builders/docs/reference/food/. No order-placing tool
(`place_food_order`) is part of this interface: CampusBite simulates checkout
with its own deterministic engines and never places a real Swiggy order.

`StubSwiggyMcpAdapter` is the default implementation backed by seeded rows.
A live MCP client can implement this same interface and return the same result
schemas; services wrap any implementation with activity recording.
"""

from __future__ import annotations

from abc import ABC, abstractmethod

from app.schemas.mcp import (
    ApplyFoodCouponArgs,
    ApplyFoodCouponOut,
    FetchFoodCouponsArgs,
    FetchFoodCouponsOut,
    GetAddressesArgs,
    GetAddressesOut,
    GetFoodCartArgs,
    GetRestaurantMenuArgs,
    GetRestaurantMenuOut,
    McpCartOut,
    SearchRestaurantsArgs,
    SearchRestaurantsOut,
    TrackFoodOrderArgs,
    TrackFoodOrderOut,
    UpdateFoodCartArgs,
)

SUPPORTED_TOOLS: tuple[str, ...] = (
    "get_addresses",
    "search_restaurants",
    "get_restaurant_menu",
    "update_food_cart",
    "get_food_cart",
    "fetch_food_coupons",
    "apply_food_coupon",
    "track_food_order",
)


class McpAdapter(ABC):
    source: str = "stub"
    simulated: bool = True

    @abstractmethod
    def get_addresses(self, args: GetAddressesArgs) -> GetAddressesOut: ...

    @abstractmethod
    def search_restaurants(self, args: SearchRestaurantsArgs) -> SearchRestaurantsOut: ...

    @abstractmethod
    def get_restaurant_menu(
        self, args: GetRestaurantMenuArgs
    ) -> GetRestaurantMenuOut: ...

    @abstractmethod
    def update_food_cart(self, args: UpdateFoodCartArgs) -> McpCartOut: ...

    @abstractmethod
    def get_food_cart(self, args: GetFoodCartArgs) -> McpCartOut: ...

    @abstractmethod
    def fetch_food_coupons(self, args: FetchFoodCouponsArgs) -> FetchFoodCouponsOut: ...

    @abstractmethod
    def apply_food_coupon(self, args: ApplyFoodCouponArgs) -> ApplyFoodCouponOut: ...

    @abstractmethod
    def track_food_order(self, args: TrackFoodOrderArgs) -> TrackFoodOrderOut: ...
