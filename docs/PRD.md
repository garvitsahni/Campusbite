# PRD — CampusBite 2.0 Prototype

## 1. Goal
A working, demoable prototype proving one idea: **college students get a better everyday food experience when virtual-mess subscriptions, verified student reviews and coordinated campus delivery live in one product.** The prototype is for a case challenge where a demo is mandatory.

## 2. Wedge (what we are really testing)
Primary wedge: **Virtual Mess + Campus Food Pulse (verified student reviews)**.
Supporting: **Campus Drops** (batched delivery to pickup points) and **FitFuel** (protein-per-rupee discovery).
Deferred to "Phase 2 of the product" (shown only as a roadmap slide, NOT built): Smart Split, Budget Buddy, Campus Dineout, receipt scanning.

## 3. Users
- **Student** (primary): lives in hostel/PG, eats mess/canteen food, budget ₹3,000–6,000/month on food.
- **Provider** (secondary, read-only dashboard): cloud kitchen / tiffin / restaurant near campus.
- **Campus admin / Swiggy ops** (read-only dashboard): sees pilot metrics.

## 4. Scope — features and acceptance criteria

### F1. Onboarding
- Pick a seeded campus and enter as its seeded demo student (no signup or email-verification step)
- The demo student lands with a diet, monthly food budget and optional protein goal already set; preferences can be edited from More
- AC: after onboarding the student lands on Home with campus-specific content only

### F2. Discover (campus-aware)
- List providers serving the student's campus with: Bayesian campus rating, review count, price range, diet tags, distance-to-campus (seeded number)
- Meal list per provider with price, diet tag, nutrition (with source label `provider` or `estimate`)
- AC: filters work (diet, max price, min protein); results change by campus

### F3. Virtual Mess (subscription)
- Student builds a plan: choose provider(s) per slot (breakfast/lunch/dinner), days of week, start date, 1-week or 4-week term
- Price is computed by the pricing engine (plan discount applies); show breakdown
- Skip / pause: skip a meal before cutoff → wallet credit; after cutoff → no credit; pause up to configured days per month
- AC: every rule in ARCHITECTURE §5.1 has a passing test; UI shows the calendar with meals, skipped, paused states

### F4. Campus Food Pulse (verified reviews)
- Rate a meal (taste, portion, value: 1–5 each) + optional text
- Only students with a DELIVERED order/subscription meal for that meal in the last 72h can review (engine-decided)
- Reviews with food-safety keywords are NOT published as facts: they go to a moderation queue and the student sees "Sent to the food-safety reporting channel"
- Provider page shows aggregate scores and an AI-written summary (with deterministic fallback: top positive/negative aspects by count)
- AC: unverified student attempting review gets a clear refusal; flagged review does not appear publicly

### F5. Campus Drops
- Provider + pickup point + collection window (e.g. lunch 12:30–13:30). Student joins an open drop via link/QR code, adds items
- Discount tiers unlock by participant count (config); live progress bar "3 more students to unlock ₹X off"
- Drop closes at cutoff; status moves OPEN → LOCKED → READY → COLLECTED (status changes simulated via admin button)
- QR for collection shown on the order (generated client-side)
- AC: tier logic and delivery-fee split are engine-computed and tested; closed drops reject new joins

### F6. FitFuel
- Filter: calories, protein, price, diet
- Rank by protein-per-rupee (engine); "Best protein under ₹X" quick chips
- Each nutrition number shows its source label; estimates visibly marked "Estimated"
- AC: ranking is reproducible and matches a unit test with fixed data

### F7. Ops dashboard (read-only)
- Recharts views: orders/day, subscription utilization %, skip rate, average rating per provider, drop fill rate
- Backed by seeded history (30 days) so charts are never empty
- AC: numbers on the dashboard equal SQL aggregates over seed data (test)

### F8. AI features (all with fallback)
- Review summary per provider
- "Why this meal?" explanation for recommendation
- Natural-language search → structured filters ("high protein veg under 120")
- AC: with `GEMINI_API_KEY` unset, all three still return sensible output and carry label "Rule-based"; with key set label is "AI-assisted"

### F9. Single-meal cart & simulated ordering
- Add meals from one campus kitchen to a cart (quantity stepper, remove, one kitchen per cart) and preview a server-priced bill
- Checkout and delivery are simulated and always carry a visible "Simulated" badge
- Deliver a placed order (simulated) to make its items eligible for a verified review
- AC: bill totals are computed by `engines/orders.py` in integer paise (`subtotal + flat delivery fee`); mixed-kitchen and off-campus carts are rejected; cart/order API tests and engine tests pass

## 4A. Competition-readiness scope (authorised beyond the original prototype PRD)

Submission for Swiggy Food for Thought 2.0 (22 Dec 2026) judges problem-solution fit, the core user journey, Swiggy MCP usage and feasibility. These additions are explicitly in scope; they must not remove or break any existing route, feature or test.

### F10. Swiggy MCP adapter (backend) + MCP activity drawer
- One backend adapter interface mirrors these real Swiggy Food MCP tool names and argument shapes from `https://mcp.swiggy.com/builders/docs/reference/food/`: `get_addresses`, `search_restaurants`, `get_restaurant_menu`, `update_food_cart`, `get_food_cart`, `fetch_food_coupons`, `apply_food_coupon`, `track_food_order`.
- Default implementation is a local **Stub** built from seeded campus data so demos work offline. A live client can replace it behind the same interface (F16: `SWIGGY_MCP_MODE=live`); the prototype never calls a real order-placing tool (`place_food_order`) and never publishes/deploys anything publicly.
- Every adapter tool call is recorded (tool name, arguments, short result, duration ms, source) and exposed in an **MCP activity** drawer on the Drops screens with an explicit `Stub` label.
- AC: unit/API tests cover each stub tool and the activity log; unknown tools/empty search/invalid ids fail cleanly; activity endpoint returns newest first with a `Stub` source.

### F11. Campus Drops hero journey
- A student can start a drop: search and pick a campus restaurant through the adapter (`get_addresses` → `search_restaurants` → `get_restaurant_menu`), choose pickup point and window, and create the drop as host.
- Friends join by copied link or client-side QR; the shared cart fills from participants' items; the group discount tier unlocks; the host reviews the final bill and per-person split; the order is simulated; tracking comes from the adapter (`track_food_order`); collection shows a client-side QR pickup pass.
- Any cart above the Builders Club order cap (`MCP_CART_CAP_PAISE`, default ₹1,000) shows a clear warning (warning only; prototype flows stay usable).
- AC: create-drop route works for a signed-in student; drop responses include shared cart, host flag/name, per-person split and tracking endpoint; cap warning is engine-computed and tested; existing Drops tests keep passing.

### F12. AI group assistant
- A Drops assistant turns free text like "4 of us, 2 veg, under 150 each" into strict structured filters (`party_size`, `veg_count`, `max_per_person_paise`), then suggests meals from adapter results.
- The LLM may only parse the text into filters and explain the deterministic result; the deterministic engine filters/ranks/suggests and computes totals. With no API key a regex fallback parser and rule-based explanation work identically.
- AC: unit tests for the group-plan engine and fallback parser; API returns `mode: "rule_based" | "ai_assisted"`; UI lets the student apply suggested quantities in the drop join form.

### F13. Pilot metrics on `/ops`
- Read-only `/ops` adds pilot metrics computed from seeded rows and clearly labelled **Simulated**: orders per drop, drop fill rate, delivery fee saved per student, repeat participation.
- Each metric displays its formula on the page; API returns the underlying counts and formula strings.
- AC: tests assert every pilot number equals an independent SQL aggregate (or deterministic formula over SQL rows).

### F14. Demo polish at 390px
- Home shows a prominent **Start a Drop** button linking to the drop creation flow.
- Loading, empty and error states cover every Drops screen (list, new drop, detail, join preview, tracking, assistant, activity drawer).
- One command resets the demo data (seed + local state), documented in README/DEMO_SCRIPT.
- AC: existing layout audit passes; build/lint pass; new Drops screens fit 390px.

### F15. Three-minute Drops-led demo script
- `docs/DEMO_SCRIPT.md` becomes a 3-minute script led by the Campus Drops journey (start drop → adapter restaurant search → share link/QR → friends join/shared cart/tier unlock → host bill/split → simulated order tracking/QR pickup → assistant → ops metrics), keeping reviews, mess, FitFuel and roadmap reachable.

### F16. Live Swiggy MCP client behind the adapter (Phase 19; authorised scope extension)
- `SWIGGY_MCP_MODE=stub|live`, default `stub`. `live` connects to `https://mcp.swiggy.com/food` with the official MCP Python SDK (Streamable HTTP) using OAuth 2.1 + PKCE, Dynamic Client Registration and `http://localhost` as the redirect URI. Access and refresh tokens live only in a git-ignored local file; tokens are never logged, returned by an API or committed. The token file is covered by `.gitignore`.
- Live mode may call only `get_addresses`, `search_restaurants`, `search_menu`, `get_restaurant_menu`, `update_food_cart` and `get_food_cart`. `place_food_order` is hard-blocked in code (`MCP_ORDER_BLOCKED`) and covered by a test that proves it cannot reach the transport. Order placing and delivery stay simulated and keep the `Simulated` badge.
- Live tool results are normalised at the adapter boundary into the existing `app/schemas/mcp.py` contracts (integer paise, stable integer IDs, no invented ratings/offers/delivery times). Group-discount tiers, fee split, bills, the Builders Club cap and coupons stay in our deterministic engines.
- Tools that are not on the live allowlist (`fetch_food_coupons`, `apply_food_coupon`, `track_food_order`) are served locally by the Stub adapter, so coupons and simulated tracking keep working and are labelled `Stub` in the activity feed.
- Any live failure (not signed in, expired/revoked token, network down, MCP error, unknown live ID) falls back to the local Stub for that call with a visible notice; the demo never crashes. `GET /api/mcp/status` reports the active mode, whether live is active or fell back, and the notice.
- The UI shows a `Live: Swiggy MCP` or `Stub` badge (from `GET /api/mcp/status`) and keeps showing every tool call in the MCP activity drawer with its source and duration.
- `python -m app.mcp.login` performs the OAuth 2.1 + PKCE browser sign-in and stores tokens; `--status` and `--logout` inspect/clear the local token file. README documents the setup.
- Tests use mocked MCP tool responses; no live calls run in CI.
- AC: allowlist and `place_food_order` block tests, normalisation tests (rupee → paise), OAuth PKCE/token-store tests, fallback + status endpoint tests pass; existing routes/features/tests keep passing; `pytest -q`, `npm run build`, `npm run lint` pass.

## 5. Out of scope
Real payments, real Swiggy order placement calls (live mode is limited to the six discovery/cart tools above and `place_food_order` is blocked in code; order placement and delivery stay simulated), real delivery tracking, real push notifications, multi-city, provider self-serve onboarding, native mobile apps. Without a configured live login (`SWIGGY_MCP_MODE=stub`, the default), Swiggy MCP usage is represented by the local Stub adapter + recorded tool activity with a `Stub` label. Simulated flows show a "Simulated" badge where they appear in a flow. Live mode's Swiggy restaurant/address IDs are read-only previews normalised into the adapter schemas; campus drops and single-meal carts continue to use seeded campus data and our deterministic engines, so bills, tiers and discounts are never taken from Swiggy.

## 6. Non-functional
- Mobile-first (design at 390px width), works on desktop
- Cold start to seeded demo in under 2 minutes using a documented `make demo` (or README steps)
- All pages load under 1s on seeded local data
- Accessible: keyboard navigable, color contrast AA, labels on inputs

## 7. Success criteria for the challenge
A judge can, within 4 minutes, onboard, subscribe to a week of meals, join a group drop, see a verified review being allowed/blocked, filter by protein-per-rupee, and see the ops dashboard.
