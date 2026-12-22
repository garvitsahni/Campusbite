"""Adapter factory: local Stub by default, live Swiggy MCP behind a fallback wrapper.

Mode comes from `SWIGGY_MCP_MODE`:
- `stub` (default): `StubSwiggyMcpAdapter`, no network, no credentials
- `live`: `LiveSwiggyMcpAdapter` wrapped in `FallbackMcpAdapter`; any auth /
  network / transport failure falls back to the local Stub for that call and
  records a visible notice for `GET /api/mcp/status` so the demo never crashes.

Unknown modes fail cleanly with `MCP_UNAVAILABLE` (503).
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.config import Settings
from app.errors import MCP_UNAVAILABLE, AppError
from app.mcp import oauth
from app.mcp.base import McpAdapter
from app.mcp.errors import McpLiveError
from app.mcp.live import LIVE_ALLOWED_TOOLS, LiveSwiggyMcpAdapter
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
    McpStatusOut,
    SearchRestaurantsArgs,
    SearchRestaurantsOut,
    TrackFoodOrderArgs,
    TrackFoodOrderOut,
    UpdateFoodCartArgs,
)

LIVE_LABEL = "Live: Swiggy MCP"
STUB_LABEL = "Stub"


def normalise_mode(settings: Settings) -> str:
    mode = (settings.swiggy_mcp_mode or "stub").strip().lower()
    return "live" if mode == "live" else "stub"


# --- process-local fallback notice -------------------------------------------

_fallback_active = False
_fallback_notice: str | None = None


def reset_fallback_state() -> None:
    """Clear the notice (tests and after a successful live call)."""
    global _fallback_active, _fallback_notice
    _fallback_active = False
    _fallback_notice = None


def _note_fallback(exc: McpLiveError) -> None:
    global _fallback_active, _fallback_notice
    _fallback_active = True
    _fallback_notice = (
        f"{exc.message} Using the local Stub so the demo keeps working."
    )


def describe_status(settings: Settings) -> McpStatusOut:
    """Build the UI-facing MCP mode status (never exposes tokens)."""
    mode = normalise_mode(settings)
    if mode != "live":
        return McpStatusOut(
            mode="stub",
            active_source="stub",
            label=STUB_LABEL,
            live_url=None,
            token_present=False,
            fallback_active=False,
            notice=None,
        )

    status = oauth.token_status(settings)
    token_present = bool(status["connected"])
    if not token_present:
        notice = (
            f"{_fallback_notice} "
            if _fallback_notice
            else "Swiggy MCP is not connected. Run: python -m app.mcp.login. "
        )
        return McpStatusOut(
            mode="live",
            active_source="stub",
            label=STUB_LABEL,
            live_url=None,
            token_present=False,
            fallback_active=True,
            notice=notice + "Using the local Stub so the demo keeps working.",
        )
    if _fallback_active:
        return McpStatusOut(
            mode="live",
            active_source="stub",
            label=STUB_LABEL,
            live_url=None,
            token_present=True,
            fallback_active=True,
            notice=_fallback_notice,
        )
    return McpStatusOut(
        mode="live",
        active_source="live",
        label=LIVE_LABEL,
        live_url=settings.swiggy_mcp_url,
        token_present=True,
        fallback_active=False,
        notice=None,
    )


class FallbackMcpAdapter(McpAdapter):
    """Try live for allowlisted tools; on infra failure serve from the Stub."""

    def __init__(
        self,
        live: LiveSwiggyMcpAdapter,
        stub: StubSwiggyMcpAdapter,
        settings: Settings,
    ) -> None:
        self._live = live
        self._stub = stub
        self.settings = settings
        self.last_source = "stub"
        self.last_simulated = True

    # Dynamic provenance so the activity log records who actually answered.
    @property
    def source(self) -> str:  # type: ignore[override]
        return self.last_source

    @property
    def simulated(self) -> bool:  # type: ignore[override]
        return self.last_simulated

    def _serve(self, tool_name: str, args: Any) -> Any:
        if tool_name not in LIVE_ALLOWED_TOOLS:
            self.last_source = "stub"
            self.last_simulated = True
            return getattr(self._stub, tool_name)(args)
        try:
            result = getattr(self._live, tool_name)(args)
        except McpLiveError as exc:
            _note_fallback(exc)
            self.last_source = "stub"
            self.last_simulated = True
            return getattr(self._stub, tool_name)(args)
        self.last_source = str(getattr(self._live, "last_source", "live"))
        self.last_simulated = bool(getattr(self._live, "last_simulated", False))
        if self.last_source == "live":
            reset_fallback_state()
        return result

    def get_addresses(self, args: GetAddressesArgs) -> GetAddressesOut:
        return self._serve("get_addresses", args)

    def search_restaurants(self, args: SearchRestaurantsArgs) -> SearchRestaurantsOut:
        return self._serve("search_restaurants", args)

    def get_restaurant_menu(
        self, args: GetRestaurantMenuArgs
    ) -> GetRestaurantMenuOut:
        return self._serve("get_restaurant_menu", args)

    def update_food_cart(self, args: UpdateFoodCartArgs) -> McpCartOut:
        return self._serve("update_food_cart", args)

    def get_food_cart(self, args: GetFoodCartArgs) -> McpCartOut:
        return self._serve("get_food_cart", args)

    def fetch_food_coupons(self, args: FetchFoodCouponsArgs) -> FetchFoodCouponsOut:
        return self._serve("fetch_food_coupons", args)

    def apply_food_coupon(self, args: ApplyFoodCouponArgs) -> ApplyFoodCouponOut:
        return self._serve("apply_food_coupon", args)

    def track_food_order(self, args: TrackFoodOrderArgs) -> TrackFoodOrderOut:
        return self._serve("track_food_order", args)


def build_adapter(
    db: Session, settings: Settings, student: Student, now: datetime
) -> McpAdapter:
    mode = (settings.swiggy_mcp_mode or "stub").strip().lower()
    if mode == "stub":
        return StubSwiggyMcpAdapter(db, settings, student, now)
    if mode == "live":
        stub = StubSwiggyMcpAdapter(db, settings, student, now)
        live = LiveSwiggyMcpAdapter(db, settings, student, now, stub=stub)
        return FallbackMcpAdapter(live, stub, settings)
    raise AppError(
        MCP_UNAVAILABLE,
        "Unknown SWIGGY_MCP_MODE. Use 'stub' or 'live'.",
        503,
    )
