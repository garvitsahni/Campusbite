"""MCP adapter API: mirror tool-call endpoint plus the activity feed."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Body, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_student, get_now
from app.models import Student
from app.schemas.mcp import McpActivityOut, McpStatusOut, McpToolCallOut
from app.services import mcp as mcp_service

router = APIRouter(prefix="/mcp", tags=["mcp"])


@router.post("/tools/{tool_name}", response_model=McpToolCallOut)
def call_mcp_tool(
    tool_name: str,
    arguments: dict[str, Any] = Body(default={}),
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> McpToolCallOut:
    return mcp_service.call_tool(db, student, tool_name, arguments, now)


@router.get("/activity", response_model=list[McpActivityOut])
def mcp_activity(
    limit: int | None = Query(default=None, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[McpActivityOut]:
    return mcp_service.list_activity(db, limit)


@router.get("/status", response_model=McpStatusOut)
def mcp_status() -> McpStatusOut:
    return mcp_service.get_status()
