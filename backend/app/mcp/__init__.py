"""Swiggy Food MCP adapter package (PRD F10)."""

from app.mcp.base import SUPPORTED_TOOLS, McpAdapter
from app.mcp.factory import build_adapter
from app.mcp.stub import StubSwiggyMcpAdapter

__all__ = [
    "SUPPORTED_TOOLS",
    "McpAdapter",
    "StubSwiggyMcpAdapter",
    "build_adapter",
]
