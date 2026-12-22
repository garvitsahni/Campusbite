"""Live Swiggy Food MCP adapter (PRD F16).

Talks to `https://mcp.swiggy.com/food` through the official MCP Python SDK
transport (`app/mcp/sdk_transport.py`) and normalises results into the existing
`app/schemas/mcp.py` contracts in integer paise.

Safety boundary:
- only `LIVE_ALLOWED_TOOLS` may ever reach the transport; `place_food_order`
  is hard-blocked (`assert_live_tool_allowed`) and has no method on this class
- order placement and delivery stay simulated in CampusBite
- coupon tools (`fetch_food_coupons`, `apply_food_coupon`) and `track_food_order`
  are not in the live allowlist; they are served locally by the Stub adapter
  so the demo keeps those features and labels them `Stub`
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.config import Settings
from app.errors import MCP_ORDER_BLOCKED, MCP_TOOL_BLOCKED, MCP_TOOL_ERROR, NOT_FOUND, AppError
from app.mcp.base import McpAdapter
from app.mcp.errors import McpLiveError, McpToolError
from app.mcp.normalise import (
    LiveIdRegistry,
    normalise_addresses,
    normalise_cart,
    normalise_menu,
    normalise_search_menu,
    normalise_search_restaurants,
)
from app.mcp.sdk_transport import build_transport
from app.mcp.stub import StubSwiggyMcpAdapter
from app.models import Student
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
    SearchMenuArgs,
    SearchRestaurantsArgs,
    SearchRestaurantsOut,
    TrackFoodOrderArgs,
    TrackFoodOrderOut,
    UpdateFoodCartArgs,
)

LIVE_ALLOWED_TOOLS: frozenset[str] = frozenset(
    {
        "get_addresses",
        "search_restaurants",
        "search_menu",
        "get_restaurant_menu",
        "update_food_cart",
        "get_food_cart",
    }
)

# Explicit deny-list. `place_food_order` is the one tool that would spend money,
# so it gets its own error code and is checked before the allowlist.
LIVE_BLOCKED_TOOLS: frozenset[str] = frozenset({"place_food_order"})


def assert_live_tool_allowed(tool_name: str) -> None:
    """Hard block anything outside the live allowlist (PRD F16)."""
    if tool_name in LIVE_BLOCKED_TOOLS:
        raise AppError(
            MCP_ORDER_BLOCKED,
            "place_food_order is permanently blocked in CampusBite; order placing stays simulated.",
            403,
        )
    if tool_name not in LIVE_ALLOWED_TOOLS:
        raise AppError(
            MCP_TOOL_BLOCKED,
            f"Live Swiggy MCP mode may not call '{tool_name}'.",
            403,
        )


class LiveSwiggyMcpAdapter(McpAdapter):
    source = "live"
    simulated = False

    def __init__(
        self,
        db: Session,
        settings: Settings,
        student: Student,
        now: datetime,
        *,
        transport: Any | None = None,
        stub: StubSwiggyMcpAdapter | None = None,
        registry: LiveIdRegistry | None = None,
    ) -> None:
        self.db = db
        self.settings = settings
        self.student = student
        self.now = now
        self._transport = transport if transport is not None else build_transport(settings)
        self._stub = stub or StubSwiggyMcpAdapter(db, settings, student, now)
        self.registry = registry or LiveIdRegistry()
        # Per-call provenance read by the activity service after each call.
        self.last_source = "live"
        self.last_simulated = False
        self.last_notice: str | None = None

    # --- guarded transport entry point ---------------------------------------

    def call_tool(self, tool_name: str, arguments: dict[str, Any] | None = None) -> Any:
        """The ONLY path to the live Swiggy transport in this codebase."""
        assert_live_tool_allowed(tool_name)
        return self._transport.call_tool(tool_name, arguments or {})

    def _live(self, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        self.last_source = "live"
        self.last_simulated = False
        try:
            payload = self.call_tool(tool_name, arguments)
        except McpToolError as exc:
            # A real Swiggy domain error (e.g. item out of stock): surface it,
            # do not silently pretend the local Stub answered.
            raise AppError(MCP_TOOL_ERROR, exc.message, 502) from None
        if not isinstance(payload, dict):
            raise McpLiveError(
                "invalid_payload", "Swiggy MCP returned a non-object payload."
            )
        return payload

    def _external(self, kind: str, internal_id: int) -> str:
        try:
            return self.registry.to_external(kind, internal_id)
        except McpLiveError:
            raise AppError(
                NOT_FOUND,
                f"Unknown live Swiggy {kind} id {internal_id}. Refresh the list and try again.",
                404,
            ) from None

    def _delegate_to_stub(self, tool_name: str, args: Any) -> Any:
        result = getattr(self._stub, tool_name)(args)
        self.last_source = "stub"
        self.last_simulated = True
        return result

    # --- allowed live tools ---------------------------------------------------

    def get_addresses(self, args: GetAddressesArgs) -> GetAddressesOut:
        arguments: dict[str, Any] = {"page": args.page, "pageSize": args.pageSize}
        if args.explicitAddressId is not None:
            arguments["explicitAddressId"] = self._external(
                "address", args.explicitAddressId
            )
        if args.selectedAddressId is not None:
            arguments["selectedAddressId"] = self._external(
                "address", args.selectedAddressId
            )
        if args.latitude is not None and args.longitude is not None:
            arguments["latitude"] = args.latitude
            arguments["longitude"] = args.longitude
        payload = self._live("get_addresses", arguments)
        return normalise_addresses(payload, self.registry)

    def search_restaurants(self, args: SearchRestaurantsArgs) -> SearchRestaurantsOut:
        arguments: dict[str, Any] = {"query": args.query}
        if args.addressId is not None:
            arguments["addressId"] = self._external("address", args.addressId)
        if args.latitude is not None and args.longitude is not None:
            arguments["latitude"] = args.latitude
            arguments["longitude"] = args.longitude
        if args.offset:
            arguments["offset"] = args.offset
        if args.filters:
            arguments["filters"] = list(args.filters)
        if args.sortKey:
            arguments["sortKey"] = args.sortKey
        payload = self._live("search_restaurants", arguments)
        return normalise_search_restaurants(payload, self.registry, query=args.query)

    def search_menu(self, args: SearchMenuArgs) -> SearchRestaurantsOut:
        """Live-only dish search (allowed tool; not on the 8-tool stub interface)."""
        arguments: dict[str, Any] = {"query": args.query}
        if args.addressId is not None:
            arguments["addressId"] = self._external("address", args.addressId)
        if args.restaurantIdOfAddedItem is not None:
            arguments["restaurantIdOfAddedItem"] = self._external(
                "restaurant", args.restaurantIdOfAddedItem
            )
        if args.vegFilter is not None:
            arguments["vegFilter"] = args.vegFilter
        if args.offset:
            arguments["offset"] = args.offset
        payload = self._live("search_menu", arguments)
        return normalise_search_menu(payload, self.registry, query=args.query)

    def get_restaurant_menu(
        self, args: GetRestaurantMenuArgs
    ) -> GetRestaurantMenuOut:
        arguments: dict[str, Any] = {
            "restaurantId": self._external("restaurant", args.restaurantId),
            "page": args.page,
            "pageSize": args.pageSize,
        }
        if args.addressId is not None:
            arguments["addressId"] = self._external("address", args.addressId)
        if args.latitude is not None and args.longitude is not None:
            arguments["latitude"] = args.latitude
            arguments["longitude"] = args.longitude
        payload = self._live("get_restaurant_menu", arguments)
        return normalise_menu(
            payload,
            self.registry,
            page=args.page,
            page_size=args.pageSize,
        )

    def update_food_cart(self, args: UpdateFoodCartArgs) -> McpCartOut:
        arguments: dict[str, Any] = {
            "restaurantId": self._external("restaurant", args.restaurantId),
            "cartItems": [
                {
                    "menu_item_id": self._external("menu_item", item.menu_item_id),
                    "quantity": item.quantity,
                }
                for item in args.cartItems
            ],
        }
        if args.addressId is not None:
            arguments["addressId"] = self._external("address", args.addressId)
        if args.latitude is not None and args.longitude is not None:
            arguments["latitude"] = args.latitude
            arguments["longitude"] = args.longitude
        if args.restaurantName:
            arguments["restaurantName"] = args.restaurantName
        if args.cutleryOptIn is not None:
            arguments["cutleryOptIn"] = args.cutleryOptIn
        payload = self._live("update_food_cart", arguments)
        return normalise_cart(payload, self.registry, self.settings)

    def get_food_cart(self, args: GetFoodCartArgs) -> McpCartOut:
        arguments: dict[str, Any] = {
            "addressId": self._external("address", args.addressId)
        }
        if args.restaurantName:
            arguments["restaurantName"] = args.restaurantName
        payload = self._live("get_food_cart", arguments)
        return normalise_cart(payload, self.registry, self.settings)

    # --- stub-served tools (not on the live allowlist) ------------------------

    def fetch_food_coupons(self, args: FetchFoodCouponsArgs) -> FetchFoodCouponsOut:
        return self._delegate_to_stub("fetch_food_coupons", args)

    def apply_food_coupon(self, args: ApplyFoodCouponArgs) -> ApplyFoodCouponOut:
        return self._delegate_to_stub("apply_food_coupon", args)

    def track_food_order(self, args: TrackFoodOrderArgs) -> TrackFoodOrderOut:
        return self._delegate_to_stub("track_food_order", args)
