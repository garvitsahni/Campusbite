"""Official MCP Python SDK transport for the live Swiggy Food server (PRD F16).

Uses the `mcp` package (Streamable HTTP client + ClientSession) against
`SWIGGY_MCP_URL` (`https://mcp.swiggy.com/food`) with the Bearer access token
obtained through OAuth 2.1 + PKCE (`app/mcp/oauth.py`). Swiggy runs the server
in stateless JSON mode, so one short session per tool call is enough.

The `mcp` import is lazy so the Stub demo and the test-suite work without the
SDK installed; if it is missing a `McpLiveError` triggers the Stub fallback.
"""

from __future__ import annotations

import asyncio
import concurrent.futures
import json
from typing import Any

import httpx

from app.config import Settings
from app.mcp import oauth
from app.mcp.errors import (
    McpAuthError,
    McpLiveError,
    McpNetworkError,
    McpToolError,
)

AUTH_MARKERS = ("401", "unauthorized", "unauthenticated", "-32001", "invalid_token")
NETWORK_MARKERS = (
    "timeout",
    "timed out",
    "connect",
    "connection",
    "network",
    "dns",
    "temporarily unavailable",
    "502",
    "503",
    "504",
)


def _scrub(text: str, token: str | None) -> str:
    cleaned = (text or "").strip()
    if token:
        cleaned = cleaned.replace(token, "***")
    return cleaned[:200]


def classify_exception(exc: BaseException, token: str | None = None) -> McpLiveError:
    """Map SDK/httpx/transport exceptions onto token-free McpLiveError reasons."""
    if isinstance(exc, McpLiveError):
        return exc
    name = type(exc).__name__.lower()
    text = _scrub(str(exc), token).lower()
    haystack = f"{name} {text}"
    if any(marker in haystack for marker in AUTH_MARKERS):
        return McpAuthError(
            "token_rejected",
            "Swiggy MCP rejected the access token. Run: python -m app.mcp.login",
        )
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError, httpx.TimeoutException)) or any(
        marker in haystack for marker in NETWORK_MARKERS
    ):
        return McpNetworkError(
            "network_unavailable", "Could not reach the Swiggy MCP server."
        )
    return McpToolError(
        "mcp_error", f"Swiggy MCP call failed ({type(exc).__name__})."
    )


def _block_text(block: Any) -> str | None:
    if isinstance(block, dict):
        if block.get("type", "text") == "text" and isinstance(block.get("text"), str):
            return block["text"]
        return None
    if getattr(block, "type", "text") == "text":
        text = getattr(block, "text", None)
        if isinstance(text, str):
            return text
    return None


def _failed(payload: Any) -> bool:
    return (
        isinstance(payload, dict)
        and payload.get("success") is False
        and payload.get("error") is not None
    )


def extract_tool_data(result: Any) -> dict[str, Any]:
    """Read machine-readable data from a CallToolResult (Swiggy docs pattern).

    Prefers `structuredContent`, falls back to the JSON envelope in the first
    text content block, and raises `McpToolError` on `isError` / failed envelopes.
    """
    if isinstance(result, dict):
        structured = result.get("structuredContent") or result.get("structured_content")
        content = result.get("content") or []
        is_error = bool(result.get("isError") or result.get("is_error"))
    else:
        structured = getattr(result, "structuredContent", None)
        if structured is None:
            structured = getattr(result, "structured_content", None)
        content = getattr(result, "content", None) or []
        is_error = bool(getattr(result, "isError", False) or getattr(result, "is_error", False))

    text = None
    for block in content or []:
        text = _block_text(block)
        if text is not None:
            break

    envelope: Any = None
    if text:
        try:
            envelope = json.loads(text)
        except ValueError:
            envelope = None  # prose summary, not machine-readable

    if is_error or _failed(structured) or _failed(envelope):
        source = structured if isinstance(structured, dict) else envelope
        error = source.get("error") if isinstance(source, dict) else None
        if isinstance(error, dict):
            message = error.get("message")
        elif isinstance(error, str):
            message = error
        else:
            message = None
        raise McpToolError(
            "tool_error", str(message or "Swiggy MCP tool call failed.")[:200]
        )

    if isinstance(structured, dict) and structured:
        return structured
    if isinstance(envelope, dict):
        siblings = {
            key: value
            for key, value in envelope.items()
            if key not in {"success", "message", "data"}
        }
        if "data" not in envelope:
            return siblings
        data = envelope["data"]
        if isinstance(data, dict):
            return {**siblings, **data}
        return {"data": data, **siblings}
    raise McpLiveError(
        "empty_result", "Swiggy MCP tool result had no machine-readable payload."
    )


def _run_sync(coroutine: Any) -> Any:
    """Run an async coroutine from sync FastAPI route handlers."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coroutine)
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(asyncio.run, coroutine).result()


class McpSdkTransport:
    """Real transport: one Streamable HTTP MCP session per tool call."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def call_tool(self, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        token = oauth.get_access_token(self.settings)
        try:
            result = self._call_once(tool_name, arguments, token)
        except Exception as exc:  # noqa: BLE001 - classified below
            classified = classify_exception(exc, token)
            if not isinstance(classified, McpAuthError):
                raise classified from None
            # 401 / -32001: refresh once, then re-raise a clean auth error.
            try:
                token = oauth.get_access_token(self.settings, force_refresh=True)
            except McpLiveError:
                raise classified from None
            try:
                result = self._call_once(tool_name, arguments, token)
            except Exception as retry_exc:  # noqa: BLE001
                raise classify_exception(retry_exc, token) from None
        return extract_tool_data(result)

    def _call_once(self, tool_name: str, arguments: dict[str, Any], token: str) -> Any:
        try:
            from mcp import ClientSession
            from mcp.client.streamable_http import streamablehttp_client
        except ImportError as exc:  # pragma: no cover - depends on environment
            raise McpLiveError(
                "sdk_missing",
                "The official 'mcp' Python package is required for live mode (pip install -r requirements.txt).",
            ) from exc

        url = self.settings.swiggy_mcp_url
        timeout = self.settings.swiggy_mcp_timeout_seconds
        headers = {"Authorization": f"Bearer {token}"}

        async def _session() -> Any:
            async with streamablehttp_client(url, headers=headers, timeout=timeout) as streams:
                read_stream, write_stream = streams[0], streams[1]
                async with ClientSession(read_stream, write_stream) as session:
                    await session.initialize()
                    return await session.call_tool(tool_name, arguments)

        return _run_sync(_session())


def build_transport(settings: Settings) -> McpSdkTransport:
    """Factory hook so tests can inject a mocked transport (no live calls in CI)."""
    return McpSdkTransport(settings)
