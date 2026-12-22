"""Infrastructure errors for the live Swiggy MCP client (PRD F16).

These are deliberately distinct from `AppError` (API-facing domain errors):
any `McpLiveError` raised by the live adapter makes the fallback wrapper serve
the call from the local Stub instead. `reason` is a short, token-free label
safe to show in the UI notice and activity summary.
"""

from __future__ import annotations


class McpLiveError(Exception):
    """Live Swiggy MCP call failed for an infrastructure reason."""

    reason: str = "mcp_unavailable"

    def __init__(self, reason: str, message: str | None = None) -> None:
        self.reason = reason
        self.message = message or reason
        super().__init__(self.message)

    def __str__(self) -> str:  # never contains tokens
        return self.message


class McpAuthError(McpLiveError):
    """Not signed in, token expired/revoked, or token refresh failed."""


class McpNetworkError(McpLiveError):
    """Timeout, DNS/connection failure or upstream 5xx."""


class McpToolError(McpLiveError):
    """The MCP server returned an error envelope or an unusable payload."""
