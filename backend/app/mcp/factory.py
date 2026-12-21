"""Adapter factory: local Stub by default, replaceable by a live MCP client."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy.orm import Session

from app.config import Settings
from app.errors import MCP_UNAVAILABLE, AppError
from app.mcp.base import McpAdapter
from app.mcp.stub import StubSwiggyMcpAdapter
from app.models import Student


def build_adapter(
    db: Session, settings: Settings, student: Student, now: datetime
) -> McpAdapter:
    mode = (settings.swiggy_mcp_mode or "stub").strip().lower()
    if mode == "stub":
        return StubSwiggyMcpAdapter(db, settings, student, now)
    raise AppError(
        MCP_UNAVAILABLE,
        "Live Swiggy MCP client is not configured. Set SWIGGY_MCP_MODE=stub for the local stub.",
        503,
    )
