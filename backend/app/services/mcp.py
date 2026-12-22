"""MCP adapter orchestration: validate tool args, dispatch, record activity.

The adapter (Stub by default) owns the tool result; this service only validates
the mirrored MCP argument shape, times the call, stores one `McpActivity` row
for every dispatched tool call (success or failure) and returns the envelope.
"""

from __future__ import annotations

import json
from datetime import datetime
from time import perf_counter
from typing import Any

from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.errors import MCP_TOOL_NOT_FOUND, VALIDATION_ERROR, AppError
from app.mcp.base import SUPPORTED_TOOLS, McpAdapter
from app.mcp.factory import build_adapter, describe_status
from app.models import McpActivity, Student
from app.schemas.mcp import (
    ApplyFoodCouponArgs,
    FetchFoodCouponsArgs,
    GetAddressesArgs,
    GetFoodCartArgs,
    GetRestaurantMenuArgs,
    McpActivityOut,
    McpStatusOut,
    McpToolCallOut,
    SearchRestaurantsArgs,
    TrackFoodOrderArgs,
    UpdateFoodCartArgs,
)

TOOL_ARG_MODELS: dict[str, type[BaseModel]] = {
    "get_addresses": GetAddressesArgs,
    "search_restaurants": SearchRestaurantsArgs,
    "get_restaurant_menu": GetRestaurantMenuArgs,
    "update_food_cart": UpdateFoodCartArgs,
    "get_food_cart": GetFoodCartArgs,
    "fetch_food_coupons": FetchFoodCouponsArgs,
    "apply_food_coupon": ApplyFoodCouponArgs,
    "track_food_order": TrackFoodOrderArgs,
}
assert tuple(TOOL_ARG_MODELS) == SUPPORTED_TOOLS


def _elapsed_ms(started: float) -> int:
    return max(0, int(round((perf_counter() - started) * 1000)))


def _trim(text: str, limit: int = 255) -> str:
    return text if len(text) <= limit else text[: limit - 3] + "..."


def _parse_arguments(raw_json: str) -> dict[str, Any]:
    try:
        parsed = json.loads(raw_json or "{}")
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _summarize(tool_name: str, result: Any) -> str:
    if tool_name == "get_addresses":
        text = f"{len(result.addresses)} pickup address(es) returned"
    elif tool_name == "search_restaurants":
        text = (
            f"{len(result.restaurants)} restaurant(s), {len(result.dishes)} dish(es) "
            f"for '{result.query}'"
        )
    elif tool_name == "get_restaurant_menu":
        text = (
            f"{result.restaurant.name}: {result.total_categories} menu categories "
            f"(page {result.page})"
        )
    elif tool_name in {"update_food_cart", "get_food_cart"}:
        text = (
            f"{result.item_count} item(s), to_pay {result.pricing.to_pay_paise} paise"
            f"{', cap exceeded' if result.cap.exceeded else ''}"
        )
    elif tool_name == "fetch_food_coupons":
        text = (
            f"{result.summary.total_coupons} coupon(s), "
            f"{result.summary.applicable_coupons} applicable"
        )
    elif tool_name == "apply_food_coupon":
        if result.applied:
            text = (
                f"Coupon {result.coupon_code} applied, "
                f"discount {result.coupon_discount_paise} paise"
            )
        else:
            text = f"Coupon not applied: {result.message}"
    elif tool_name == "track_food_order":
        if result.orders:
            first = result.orders[0]
            text = (
                f"{len(result.orders)} order(s), latest #{first.order_id}: "
                f"{first.order_status}"
            )
        else:
            text = "No active orders"
    else:  # pragma: no cover - guarded by SUPPORTED_TOOLS
        text = tool_name
    return _trim(text)


def _provenance(adapter: McpAdapter) -> tuple[str, bool]:
    """Per-call source: falls back to Stub when live mode failed over."""
    source = getattr(adapter, "last_source", getattr(adapter, "source", "stub"))
    simulated = getattr(
        adapter, "last_simulated", getattr(adapter, "simulated", True)
    )
    return str(source)[:10], bool(simulated)


def _record_activity(
    db: Session,
    *,
    tool_name: str,
    arguments: dict[str, Any],
    summary: str,
    duration_ms: int,
    adapter: McpAdapter,
    now: datetime,
) -> McpActivity:
    source, simulated = _provenance(adapter)
    row = McpActivity(
        tool_name=tool_name,
        arguments_json=json.dumps(arguments, default=str, ensure_ascii=False),
        result_summary=_trim(summary),
        duration_ms=duration_ms,
        source=source,
        simulated=simulated,
        created_at=now,
    )
    db.add(row)
    return row


def _parse_tool_args(tool_name: str, arguments: dict[str, Any]) -> BaseModel:
    arg_model = TOOL_ARG_MODELS[tool_name]
    try:
        return arg_model.model_validate(arguments)
    except ValidationError as exc:
        first = exc.errors()[0]
        location = ".".join(str(part) for part in first.get("loc", []))
        detail = first.get("msg", "Invalid value")
        prefix = f"{location}: " if location else ""
        raise AppError(
            VALIDATION_ERROR,
            f"Invalid arguments for {tool_name}: {prefix}{detail}",
            422,
        ) from None


def call_tool(
    db: Session,
    student: Student,
    tool_name: str,
    arguments: dict[str, Any],
    now: datetime,
    *,
    adapter: McpAdapter | None = None,
    settings: Settings | None = None,
) -> McpToolCallOut:
    if tool_name not in TOOL_ARG_MODELS:
        raise AppError(MCP_TOOL_NOT_FOUND, f"Unknown MCP tool: {tool_name}", 404)
    parsed = _parse_tool_args(tool_name, arguments)
    snapshot = parsed.model_dump(exclude_none=True)
    settings = settings or get_settings()

    started = perf_counter()
    chosen = adapter or build_adapter(db, settings, student, now)
    method = getattr(chosen, tool_name)
    try:
        result = method(parsed)
    except AppError as exc:
        duration_ms = _elapsed_ms(started)
        db.rollback()
        _record_activity(
            db,
            tool_name=tool_name,
            arguments=snapshot,
            summary=f"Error ({exc.code}): {exc.message}",
            duration_ms=duration_ms,
            adapter=chosen,
            now=now,
        )
        db.commit()
        raise
    except Exception as exc:  # unexpected adapter failure is still recorded
        duration_ms = _elapsed_ms(started)
        db.rollback()
        _record_activity(
            db,
            tool_name=tool_name,
            arguments=snapshot,
            summary=f"Error ({type(exc).__name__}): {exc}",
            duration_ms=duration_ms,
            adapter=chosen,
            now=now,
        )
        db.commit()
        raise

    duration_ms = _elapsed_ms(started)
    summary = _summarize(tool_name, result)
    _record_activity(
        db,
        tool_name=tool_name,
        arguments=snapshot,
        summary=summary,
        duration_ms=duration_ms,
        adapter=chosen,
        now=now,
    )
    db.commit()
    result_json = result.model_dump(mode="json")
    source, simulated = _provenance(chosen)
    return McpToolCallOut(
        tool_name=tool_name,
        arguments=snapshot,
        result=result_json,
        source=source,
        simulated=simulated,
        duration_ms=duration_ms,
    )


def get_status(settings: Settings | None = None) -> McpStatusOut:
    """Active Swiggy MCP mode for the UI badge and fallback notice."""
    return describe_status(settings or get_settings())


def list_activity(
    db: Session, limit: int | None = None, settings: Settings | None = None
) -> list[McpActivityOut]:
    settings = settings or get_settings()
    max_rows = settings.mcp_activity_limit if limit is None else limit
    rows = db.scalars(
        select(McpActivity)
        .order_by(McpActivity.created_at.desc(), McpActivity.id.desc())
        .limit(max_rows)
    ).all()
    return [
        McpActivityOut(
            id=row.id,
            tool_name=row.tool_name,
            arguments=_parse_arguments(row.arguments_json),
            result_summary=row.result_summary,
            duration_ms=row.duration_ms,
            source=row.source,
            simulated=row.simulated,
            created_at=row.created_at,
        )
        for row in rows
    ]
