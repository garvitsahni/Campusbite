"""OAuth 2.1 + PKCE login for the live Swiggy Food MCP server (PRD F16).

Flow (https://mcp.swiggy.com/builders/docs/start/authenticate.md):
  1. discover authorization-server metadata (falls back to the documented endpoints)
  2. Dynamic Client Registration (RFC 7591) for the `http://localhost` redirect URI
  3. PKCE S256 authorize URL -> browser opens Swiggy's phone + OTP consent screen
  4. catch `?code=&state=` on the local redirect URI (or accept a pasted URL)
  5. exchange the code at `/auth/token`; refresh with the rotating refresh token

Tokens are written ONLY to the git-ignored token file (`SWIGGY_MCP_TOKEN_FILE`)
and are never logged, returned by an API or included in error messages.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import secrets
import time
import webbrowser
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any, Callable
from urllib.parse import parse_qs, urlencode, urlparse

import httpx

from app.config import Settings
from app.mcp.errors import McpAuthError

TOKEN_REFRESH_LEEWAY_SECONDS = 60

_CALLBACK_HTML = """<!doctype html>
<html><head><meta charset="utf-8"><title>CampusBite — Swiggy MCP</title></head>
<body style="font-family:system-ui,sans-serif;padding:2rem">
<h1>Swiggy MCP connected</h1>
<p>You can close this tab and return to CampusBite.</p>
</body></html>
"""


def _default_endpoints(oauth_base_url: str) -> dict[str, str]:
    base = oauth_base_url.rstrip("/")
    return {
        "authorization_endpoint": f"{base}/auth/authorize",
        "token_endpoint": f"{base}/auth/token",
        "registration_endpoint": f"{base}/auth/register",
    }


def discover_oauth_endpoints(
    oauth_base_url: str,
    timeout: float = 10.0,
    client: httpx.Client | None = None,
) -> dict[str, str]:
    """Read RFC 8414 metadata; any failure falls back to the documented paths."""
    endpoints = _default_endpoints(oauth_base_url)
    base = oauth_base_url.rstrip("/")
    own_client = client is None
    http = client or httpx.Client(timeout=timeout)
    try:
        try:
            response = http.get(f"{base}/.well-known/oauth-authorization-server")
        except httpx.HTTPError:
            return endpoints
        if response.status_code >= 400:
            return endpoints
        try:
            payload = response.json()
        except ValueError:
            return endpoints
        if isinstance(payload, dict):
            for key in endpoints:
                value = payload.get(key)
                if isinstance(value, str) and value.startswith("http"):
                    endpoints[key] = value
        return endpoints
    finally:
        if own_client:
            http.close()


def generate_pkce() -> tuple[str, str]:
    """Return (code_verifier, S256 code_challenge) per RFC 7636."""
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def build_authorize_url(
    authorization_endpoint: str,
    *,
    client_id: str,
    redirect_uri: str,
    code_challenge: str,
    state: str,
    scope: str,
) -> str:
    query = urlencode(
        {
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "state": state,
            "scope": scope,
        }
    )
    separator = "&" if "?" in authorization_endpoint else "?"
    return f"{authorization_endpoint}{separator}{query}"


def parse_redirect_input(text: str) -> tuple[str | None, str | None]:
    """Accept a pasted redirect URL or a bare authorization code."""
    raw = (text or "").strip()
    if not raw:
        return None, None
    if raw.startswith("http://") or raw.startswith("https://"):
        params = parse_qs(urlparse(raw).query)
        code = (params.get("code") or [None])[0]
        state = (params.get("state") or [None])[0]
        return code, state
    return raw, None


@dataclass
class TokenRecord:
    access_token: str
    refresh_token: str | None
    expires_at: int
    client_id: str | None = None
    token_endpoint: str | None = None
    redirect_uri: str | None = None

    def to_json(self) -> dict[str, Any]:
        return {
            "access_token": self.access_token,
            "refresh_token": self.refresh_token,
            "expires_at": self.expires_at,
            "client_id": self.client_id,
            "token_endpoint": self.token_endpoint,
            "redirect_uri": self.redirect_uri,
        }

    @classmethod
    def from_json(cls, data: dict[str, Any]) -> "TokenRecord | None":
        access = data.get("access_token")
        if not isinstance(access, str) or not access:
            return None
        try:
            expires_at = int(data.get("expires_at") or 0)
        except (TypeError, ValueError):
            expires_at = 0
        return cls(
            access_token=access,
            refresh_token=data.get("refresh_token")
            if isinstance(data.get("refresh_token"), str)
            else None,
            expires_at=expires_at,
            client_id=data.get("client_id")
            if isinstance(data.get("client_id"), str)
            else None,
            token_endpoint=data.get("token_endpoint")
            if isinstance(data.get("token_endpoint"), str)
            else None,
            redirect_uri=data.get("redirect_uri")
            if isinstance(data.get("redirect_uri"), str)
            else None,
        )

    def __repr__(self) -> str:  # never leak tokens through repr/logging
        return (
            f"TokenRecord(expires_at={self.expires_at}, "
            f"has_refresh_token={bool(self.refresh_token)})"
        )


class TokenStore:
    """Git-ignored local token file. Never logs or prints token values."""

    def __init__(self, path: str | Path) -> None:
        self.path = Path(path)

    def exists(self) -> bool:
        return self.path.is_file()

    def load(self) -> TokenRecord | None:
        try:
            raw = self.path.read_text(encoding="utf-8")
        except OSError:
            return None
        try:
            data = json.loads(raw)
        except ValueError:
            return None
        if not isinstance(data, dict):
            return None
        return TokenRecord.from_json(data)

    def save(self, record: TokenRecord) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(self.path.name + ".tmp")
        tmp.write_text(
            json.dumps(record.to_json(), indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        try:
            os.chmod(tmp, 0o600)
        except OSError:  # pragma: no cover - platform dependent
            pass
        os.replace(tmp, self.path)

    def clear(self) -> bool:
        try:
            self.path.unlink()
        except FileNotFoundError:
            return False
        return True

    def has_token(self) -> bool:
        record = self.load()
        return bool(record and (record.access_token or record.refresh_token))


def token_path(settings: Settings) -> Path:
    return Path(settings.swiggy_mcp_token_file)


def token_is_expired(
    record: TokenRecord, now: float | None = None, leeway: float = TOKEN_REFRESH_LEEWAY_SECONDS
) -> bool:
    current = time.time() if now is None else now
    return current >= record.expires_at - leeway


def token_status(settings: Settings) -> dict[str, Any]:
    """Safe status for CLI/API: never returns token values."""
    store = TokenStore(token_path(settings))
    record = store.load()
    return {
        "connected": bool(record and record.access_token),
        "expired": bool(record and token_is_expired(record)),
        "expires_at": record.expires_at if record else None,
        "token_file": str(store.path),
        "redirect_uri": settings.swiggy_mcp_redirect_uri,
    }


def _token_request(
    http: httpx.Client,
    endpoint: str,
    body: dict[str, Any],
    failure_reason: str,
    failure_message: str,
) -> dict[str, Any]:
    try:
        response = http.post(endpoint, json=body)
    except httpx.HTTPError as exc:
        raise McpAuthError(
            "oauth_unreachable", "Could not reach the Swiggy OAuth server."
        ) from exc
    if response.status_code >= 400:
        raise McpAuthError(failure_reason, failure_message)
    try:
        payload = response.json()
    except ValueError as exc:
        raise McpAuthError(failure_reason, failure_message) from exc
    if not isinstance(payload, dict) or not payload.get("access_token"):
        raise McpAuthError(failure_reason, failure_message)
    return payload


def exchange_code(
    *,
    token_endpoint: str,
    code: str,
    code_verifier: str,
    redirect_uri: str,
    client_id: str,
    timeout: float = 15.0,
    client: httpx.Client | None = None,
) -> dict[str, Any]:
    own_client = client is None
    http = client or httpx.Client(timeout=timeout)
    try:
        return _token_request(
            http,
            token_endpoint,
            {
                "grant_type": "authorization_code",
                "code": code,
                "code_verifier": code_verifier,
                "redirect_uri": redirect_uri,
                "client_id": client_id,
            },
            "token_exchange_failed",
            "Swiggy rejected the authorization code. Run the login command again.",
        )
    finally:
        if own_client:
            http.close()


def refresh_tokens(
    settings: Settings,
    *,
    client: httpx.Client | None = None,
    store: TokenStore | None = None,
) -> TokenRecord:
    """Exchange the rotating refresh token for a fresh access token."""
    token_store = store or TokenStore(token_path(settings))
    record = token_store.load()
    if record is None or not record.refresh_token:
        raise McpAuthError(
            "not_signed_in",
            "Swiggy MCP is not connected. Run: python -m app.mcp.login",
        )
    endpoint = (
        record.token_endpoint
        or _default_endpoints(settings.swiggy_mcp_oauth_base_url)["token_endpoint"]
    )
    own_client = client is None
    http = client or httpx.Client(timeout=settings.swiggy_mcp_timeout_seconds)
    try:
        payload = _token_request(
            http,
            endpoint,
            {"grant_type": "refresh_token", "refresh_token": record.refresh_token},
            "token_refresh_failed",
            "Swiggy MCP session expired. Run: python -m app.mcp.login",
        )
    finally:
        if own_client:
            http.close()
    refreshed = TokenRecord(
        access_token=str(payload["access_token"]),
        refresh_token=str(payload.get("refresh_token") or record.refresh_token),
        expires_at=int(time.time()) + int(payload.get("expires_in") or 0),
        client_id=record.client_id,
        token_endpoint=endpoint,
        redirect_uri=record.redirect_uri,
    )
    token_store.save(refreshed)
    return refreshed


def get_access_token(
    settings: Settings,
    *,
    force_refresh: bool = False,
    client: httpx.Client | None = None,
    now: float | None = None,
) -> str:
    """Return a valid access token, refreshing proactively before it expires."""
    store = TokenStore(token_path(settings))
    record = store.load()
    if record is None:
        raise McpAuthError(
            "not_signed_in",
            "Swiggy MCP is not connected. Run: python -m app.mcp.login",
        )
    if force_refresh or token_is_expired(record, now):
        if not record.refresh_token:
            raise McpAuthError(
                "token_expired",
                "Swiggy MCP session expired. Run: python -m app.mcp.login",
            )
        record = refresh_tokens(settings, client=client, store=store)
    return record.access_token


# --- interactive login -------------------------------------------------------


class _CallbackServer(HTTPServer):
    captured: dict[str, str] | None = None


class _CallbackHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802 - stdlib name
        parsed = urlparse(self.path)
        params = parse_qs(parsed.query)
        server = self.server
        if isinstance(server, _CallbackServer) and ("code" in params or "error" in params):
            server.captured = {
                "code": (params.get("code") or [""])[0],
                "state": (params.get("state") or [""])[0],
                "error": (params.get("error") or [""])[0],
            }
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(_CALLBACK_HTML.encode("utf-8"))

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return  # never log query strings (they can contain the authorization code)


def _register_client(
    http: httpx.Client,
    registration_endpoint: str,
    settings: Settings,
) -> str:
    try:
        response = http.post(
            registration_endpoint,
            json={
                "client_name": "CampusBite Prototype",
                "redirect_uris": [settings.swiggy_mcp_redirect_uri],
                "grant_types": ["authorization_code", "refresh_token"],
                "response_types": ["code"],
                "token_endpoint_auth_method": "none",
                "scope": settings.swiggy_mcp_scope,
            },
        )
    except httpx.HTTPError as exc:
        raise McpAuthError(
            "registration_unreachable",
            "Could not reach the Swiggy OAuth server to register this client.",
        ) from exc
    client_id = None
    if response.status_code < 400:
        try:
            client_id = response.json().get("client_id")
        except (ValueError, AttributeError):
            client_id = None
    if not isinstance(client_id, str) or not client_id:
        raise McpAuthError(
            "registration_failed",
            "Swiggy Dynamic Client Registration failed. Check the redirect URI.",
        )
    return client_id


def _await_callback(
    redirect_uri: str,
    timeout_seconds: float,
    expected_state: str,
    manual_prompt: Callable[[str], str] | None,
) -> dict[str, str]:
    parsed = urlparse(redirect_uri)
    host = parsed.hostname or "localhost"
    if host not in {"localhost", "127.0.0.1"}:
        raise McpAuthError(
            "invalid_redirect_uri",
            "The redirect URI must point at http://localhost for local login.",
        )
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        server = _CallbackServer((host, port), _CallbackHandler)
    except OSError:
        if manual_prompt is None:
            raise McpAuthError(
                "redirect_port_unavailable",
                f"Port {port} on {host} is busy. Re-run with --manual and paste the redirect URL.",
            ) from None
        pasted = manual_prompt(
            f"Port {port} is busy, so paste the full {redirect_uri}?... URL from your browser:"
        )
        code, state = parse_redirect_input(pasted)
        return {"code": code or "", "state": state or "", "error": ""}

    try:
        deadline = time.monotonic() + timeout_seconds
        server.timeout = 0.5
        while server.captured is None and time.monotonic() < deadline:
            server.handle_request()
    finally:
        server.server_close()

    captured = server.captured
    if captured is None:
        if manual_prompt is None:
            raise McpAuthError(
                "login_timeout",
                "Timed out waiting for the Swiggy sign-in redirect. Run the login command again.",
            )
        pasted = manual_prompt(
            f"Timed out waiting on {redirect_uri}. Paste the redirect URL (or code):"
        )
        code, state = parse_redirect_input(pasted)
        return {"code": code or "", "state": state or "", "error": ""}
    if captured.get("state") and captured["state"] != expected_state:
        raise McpAuthError(
            "state_mismatch", "Sign-in state did not match. Run the login command again."
        )
    return captured


@dataclass
class LoginResult:
    status: str
    expires_at: int
    token_file: str
    mode: str
    redirect_uri: str


def run_login(
    settings: Settings,
    *,
    open_browser: bool = True,
    manual_only: bool = False,
    manual_prompt: Callable[[str], str] | None = None,
    launch: Callable[[str], Any] | None = None,
    timeout_seconds: float | None = None,
    client: httpx.Client | None = None,
) -> LoginResult:
    """Run the OAuth 2.1 + PKCE flow and persist tokens to the token file."""
    own_client = client is None
    http = client or httpx.Client(timeout=min(settings.swiggy_mcp_timeout_seconds, 30.0))
    store = TokenStore(token_path(settings))
    try:
        endpoints = discover_oauth_endpoints(
            settings.swiggy_mcp_oauth_base_url,
            timeout=min(settings.swiggy_mcp_timeout_seconds, 10.0),
            client=http,
        )
        existing = store.load()
        client_id = existing.client_id if existing and existing.client_id else None
        if not client_id:
            client_id = _register_client(http, endpoints["registration_endpoint"], settings)

        verifier, challenge = generate_pkce()
        state = secrets.token_urlsafe(24)
        url = build_authorize_url(
            endpoints["authorization_endpoint"],
            client_id=client_id,
            redirect_uri=settings.swiggy_mcp_redirect_uri,
            code_challenge=challenge,
            state=state,
            scope=settings.swiggy_mcp_scope,
        )

        if manual_only:
            code_state = _await_manual(url, manual_prompt)
        else:
            if open_browser:
                opener = launch or webbrowser.open
                opener(url)
            code_state = _await_callback(
                settings.swiggy_mcp_redirect_uri,
                timeout_seconds or settings.swiggy_mcp_login_timeout_seconds,
                state,
                manual_prompt,
            )
        if code_state.get("error"):
            raise McpAuthError(
                "authorization_denied", "Swiggy sign-in was cancelled or denied."
            )
        if code_state.get("state") and code_state["state"] != state:
            raise McpAuthError(
                "state_mismatch",
                "Sign-in state did not match. Run the login command again.",
            )
        code = code_state.get("code", "")
        if not code:
            raise McpAuthError(
                "missing_code", "No authorization code was returned. Run the login command again."
            )

        payload = exchange_code(
            token_endpoint=endpoints["token_endpoint"],
            code=code,
            code_verifier=verifier,
            redirect_uri=settings.swiggy_mcp_redirect_uri,
            client_id=client_id,
            timeout=min(settings.swiggy_mcp_timeout_seconds, 30.0),
            client=http,
        )
        record = TokenRecord(
            access_token=str(payload["access_token"]),
            refresh_token=str(payload.get("refresh_token") or ""),
            expires_at=int(time.time()) + int(payload.get("expires_in") or 0),
            client_id=client_id,
            token_endpoint=endpoints["token_endpoint"],
            redirect_uri=settings.swiggy_mcp_redirect_uri,
        )
        store.save(record)
        return LoginResult(
            status="connected",
            expires_at=record.expires_at,
            token_file=str(store.path),
            mode="live",
            redirect_uri=settings.swiggy_mcp_redirect_uri,
        )
    finally:
        if own_client:
            http.close()


def _await_manual(
    url: str, manual_prompt: Callable[[str], str] | None
) -> dict[str, str]:
    prompt = manual_prompt or (lambda _message: input("Redirect URL or code: "))
    print("Open this URL in a browser and sign in with your Swiggy account:")
    print(url)
    pasted = prompt(f"Paste the full {url.split('?')[0]}?... URL (or the code):")
    code, state = parse_redirect_input(pasted)
    return {"code": code or "", "state": state or "", "error": ""}


def logout(settings: Settings, *, client: httpx.Client | None = None) -> bool:
    """Best-effort revoke, then delete the local token file."""
    store = TokenStore(token_path(settings))
    record = store.load()
    if record is not None and record.access_token:
        own_client = client is None
        http = client or httpx.Client(timeout=5.0)
        try:
            http.post(
                f"{settings.swiggy_mcp_oauth_base_url.rstrip('/')}/auth/logout",
                headers={"Authorization": f"Bearer {record.access_token}"},
            )
        except httpx.HTTPError:
            pass
        finally:
            if own_client:
                http.close()
    return store.clear()
