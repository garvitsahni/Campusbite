"""CLI for the Swiggy MCP live sign-in (PRD F16).

Usage (from `backend/`):
    python -m app.mcp.login             # browser OAuth 2.1 + PKCE, callback on http://localhost
    python -m app.mcp.login --manual    # paste the redirect URL / code instead of callback
    python -m app.mcp.login --status    # is a token file present / expired? (never prints tokens)
    python -m app.mcp.login --logout    # revoke best-effort and delete the local token file

Tokens are stored only in the git-ignored `SWIGGY_MCP_TOKEN_FILE`
(default `.swiggy_mcp_tokens.json`) and are never printed or logged.
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone

from app.config import get_settings
from app.mcp import oauth
from app.mcp.errors import McpLiveError


def _format_expiry(expires_at: int | None) -> str:
    if not expires_at:
        return "unknown"
    moment = datetime.fromtimestamp(expires_at, tz=timezone.utc)
    return moment.strftime("%Y-%m-%d %H:%M UTC")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.mcp.login",
        description="Connect a Swiggy account to CampusBite's live MCP mode (OAuth 2.1 + PKCE).",
    )
    parser.add_argument(
        "--status",
        action="store_true",
        help="Show whether a local token exists (never prints token values).",
    )
    parser.add_argument(
        "--logout",
        action="store_true",
        help="Revoke the session best-effort and delete the local token file.",
    )
    parser.add_argument(
        "--manual",
        action="store_true",
        help="Do not open a localhost callback server; paste the redirect URL instead.",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Print the authorization URL without opening a browser.",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=None,
        help="Seconds to wait for the browser redirect (default: settings value).",
    )
    args = parser.parse_args(argv)
    settings = get_settings()

    if args.status:
        status = oauth.token_status(settings)
        state = "connected" if status["connected"] else "not connected"
        if status["expired"]:
            state = "expired"
        print(f"Swiggy MCP login: {state}")
        print(f"Token file: {status['token_file']} (git-ignored)")
        print(f"Expires at: {_format_expiry(status['expires_at'])}")
        print(f"Redirect URI: {status['redirect_uri']}")
        print(f"SWIGGY_MCP_MODE: {(settings.swiggy_mcp_mode or 'stub').strip().lower()}")
        return 0 if status["connected"] and not status["expired"] else 1

    if args.logout:
        removed = oauth.logout(settings)
        print(
            "Removed the local Swiggy MCP token file."
            if removed
            else "No local Swiggy MCP token file was present."
        )
        return 0

    try:
        result = oauth.run_login(
            settings,
            open_browser=not args.no_browser,
            manual_only=args.manual,
            timeout_seconds=args.timeout,
        )
    except McpLiveError as exc:
        print(f"Swiggy MCP login failed ({exc.reason}): {exc.message}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:  # pragma: no cover - interactive cancel
        print("Swiggy MCP login cancelled.", file=sys.stderr)
        return 130

    print("Swiggy MCP connected.")
    print(f"Token file: {result.token_file} (git-ignored)")
    print(f"Expires at: {_format_expiry(result.expires_at)}")
    print("Set SWIGGY_MCP_MODE=live and restart the backend to use live mode.")
    return 0


if __name__ == "__main__":  # pragma: no cover - CLI entry point
    raise SystemExit(main())
