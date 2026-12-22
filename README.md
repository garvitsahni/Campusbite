# CampusBite 2.0 — concept prototype

A student food ecosystem concept for the Swiggy Food for Thought challenge:
virtual-mess subscriptions, verified student reviews, coordinated campus drops
and protein-per-rupee discovery in one app.

> Concept prototype for the Swiggy Food for Thought challenge. Not affiliated with or endorsed by Swiggy.

Status: **demoable prototype** — all PRD flows (onboarding, Discover, Virtual
Mess, Campus Drops, Food Pulse, FitFuel, AI layer with rule-based fallbacks,
Ops dashboard) are built and tested. See `docs/PHASES.md` for the phase log.

## What works

- **Landing page** — public page at `/` with a 3D hero, seeded food photography, product overview and a **Start the demo** call to action.
- **Onboarding** — pick a seeded campus and enter as its demo student; there is no signup or email-verification step. The seeded demo profile already has a diet, monthly budget and optional protein goal, which can be edited later from **More → Edit preferences**.
- **Home** — your mess plan summary and next scheduled meal, quick links to Your orders / FitFuel / Food Pulse / Ops, deterministic "Recommended for you" ranking, and campus kitchens with food photos.
- **Stale sessions** — if the backend is reseeded or a session expires, the app transparently refreshes the stored session once instead of showing an `UNAUTHORIZED` error; if the profile no longer exists you're returned to onboarding.
- **Discover** — campus providers with Bayesian rating, review count, price range, diet tags and distance; filter by diet, max price and min protein.
- **Virtual Mess** — build a multi-slot plan with per-slot kitchen selection, weekly schedule and 7/28-day terms; transparent pricing quote; skip/pause confirmations that state the exact wallet-credit consequence; calendar with scheduled/skipped/paused states.
- **Cart & simulated ordering** — add meals from one campus kitchen to the cart (header cart badge), review the server-priced bill and delivery fee, place a simulated order, track it on **Your orders**, and mark it delivered (simulated) to unlock a verified review. Payment and delivery always show a `Simulated` badge.
- **Campus Drops** — start a drop through the Swiggy Food MCP adapter (local Stub by default, or live Swiggy MCP when configured; search kitchens, pick a pickup point and window), share the link/QR, join with items (AI group assistant can suggest quantities from "4 of us, 2 veg, under 150 each"), watch the shared cart and tier progress, view the host bill/per-person split, track the simulated order and show a QR collection pass; an MCP activity drawer lists adapter calls with their live/stub source. Drop lifecycle can be advanced by the host or from `/ops` (simulated).
- **Food Pulse** — write a review from a delivered order; eligibility is engine-decided, food-safety keywords are held for moderation and never published; provider pages show published reviews, Bayesian rating and a review summary (AI-assisted or rule-based).
- **FitFuel** — filter by diet, calories, protein and price; rank by protein per rupee; natural-language search ("high protein veg under 120") with a deterministic fallback; every nutrition value carries its source label.
- **Ops dashboard** — Recharts metrics (orders/day, utilization, skip rate, provider ratings, drop fill rate), labelled **Simulated** pilot metrics with formulas and counts (orders per drop, drop fill rate, delivery fee saved per student, repeat participation), moderation queue and simulated drop controls.
- **AI fallbacks** — with no `GEMINI_API_KEY`, all AI features return deterministic output labelled "Rule-based"; with a key they use Gemini and show "AI-assisted".

## Quickstart

Backend (Python 3.11):

```bash
cd backend
py -3.11 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python -m app.seed                      # seed the local SQLite DB (idempotent)
.venv\Scripts\python -m uvicorn app.main:app --reload  # http://localhost:8000
.venv\Scripts\python -m pytest -q
```

Frontend (Node 20+):

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173 (mobile-first; works at 390px and desktop)
npm run build
npm run lint
```

Health check: `GET http://localhost:8000/api/health` -> `{"status":"ok"}`.
MCP status: `GET http://localhost:8000/api/mcp/status` (drives the `Live: Swiggy MCP` / `Stub` badge).

## Connect a Swiggy account (live MCP)

CampusBite defaults to `SWIGGY_MCP_MODE=stub`, which runs fully offline from seeded campus data. Live mode is optional and puts the real Swiggy Food MCP server (`https://mcp.swiggy.com/food`) behind the same adapter.

1. Install backend dependencies (including the official `mcp` Python SDK): `cd backend && pip install -r requirements.txt`.
2. Sign in from `backend/`:

   ```bash
   python -m app.mcp.login          # OAuth 2.1 + PKCE with Dynamic Client Registration
   python -m app.mcp.login --manual # if port 80 on http://localhost is busy: paste the redirect URL/code
   python -m app.mcp.login --status # connected / expired; never prints tokens
   python -m app.mcp.login --logout # revoke best-effort and delete the local token file
   ```

   The login flow opens Swiggy's phone + OTP consent screen in your browser. The registered redirect URI is `http://localhost` (override with `SWIGGY_MCP_REDIRECT_URI` if you registered a different one). Access and refresh tokens are written only to `backend/.swiggy_mcp_tokens.json` (override with `SWIGGY_MCP_TOKEN_FILE`), which is git-ignored; tokens are never logged or returned by an API. If you start the backend from another directory, set `SWIGGY_MCP_TOKEN_FILE` to the absolute path.
3. Enable live mode in `backend/.env` (see `backend/.env.example`) and restart the backend:

   ```env
   SWIGGY_MCP_MODE=live
   ```

   Optional overrides: `SWIGGY_MCP_URL` (default `https://mcp.swiggy.com/food`), `SWIGGY_MCP_OAUTH_BASE_URL` (default `https://mcp.swiggy.com`), `SWIGGY_MCP_SCOPE` (default `mcp:tools`), `SWIGGY_MCP_TIMEOUT_SECONDS` (default `20`).

What live mode does:
- Calls only `get_addresses`, `search_restaurants`, `search_menu`, `get_restaurant_menu`, `update_food_cart` and `get_food_cart`. Live results are normalised into our existing schemas and integer paise.
- `place_food_order` is permanently blocked in code (`MCP_ORDER_BLOCKED`, 403) and has no adapter method. Checkout, payments and delivery stay simulated with the `Simulated` badge.
- `fetch_food_coupons`, `apply_food_coupon` and `track_food_order` are not on the live allowlist; they continue to be served by the local Stub and are labelled `Stub` in the MCP activity drawer.
- Group-discount tiers, fee splits, bills, the Builders Club cap and coupons remain in our deterministic engines.
- On any login/expiry/network/transport failure the affected call falls back to the local Stub, the UI shows a visible `Stub fallback` notice, and `GET /api/mcp/status` reports `active_source: "stub"`. The demo never crashes. A later successful live call clears the notice.
- Live discovery and cart calls need at least one saved delivery address on your Swiggy account (the `addressId`/`explicitAddressId` returned by `get_addresses`). With no saved address, live `get_addresses` returns an empty list and `search_restaurants` reports `addressId is required`; add an address in Swiggy or switch `SWIGGY_MCP_MODE=stub` for the offline seeded demo.

The live-client tests mock all MCP traffic (`backend/tests/test_mcp_live.py`) and make no live network calls in CI.

Reset the demo (database seed + browser local state) with one command from the repo root while the frontend is running:

```bash
npm run demo:reset
```

It re-runs the deterministic backend seed, then opens `http://localhost:5173/?reset=1` in your default browser, which clears `cb_token`, `cb_student`, `cb_cart` and `cb-theme` from local/session storage before loading the landing page. Set `DEMO_FRONTEND_URL` if your frontend runs elsewhere, or `DEMO_RESET_NO_OPEN=1` to only print the reset URL. `npm run demo:reset` is also documented in `docs/DEMO_SCRIPT.md`.

The demo script for a 3-minute Drops-led walkthrough lives in `docs/DEMO_SCRIPT.md`.
Demo student: on `/onboarding` pick **Dronacharya College of Engineering** and tap **Open CampusBite** (no signup, verification code or email — simulated session for the seeded student).

## Docs

Source of truth lives in `docs/`: `PRD.md`, `ARCHITECTURE.md`, `PHASES.md`,
`DESIGN_SYSTEM.md`, `SEED_DATA_SPEC.md`, `DEMO_SCRIPT.md`. `AGENTS.md` holds
the working rules.
