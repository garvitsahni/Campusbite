# ARCHITECTURE — CampusBite 2.0 Prototype

## 1. Overview
```
React (Vite, TS, Tailwind)  ──HTTP/JSON──►  FastAPI
                                             ├─ routers/      (thin: validate, call services)
                                             ├─ services/     (orchestration, DB access)
                                             ├─ engines/      (PURE deterministic logic, no DB, no network)
                                             ├─ ai/           (Gemini adapter + fallbacks)
                                             └─ SQLAlchemy ──► SQLite (Postgres-compatible schema)
```
Rule: **engines/ are pure functions** (input dataclasses in, result dataclasses out). They import nothing from FastAPI, SQLAlchemy or ai/. This makes them trivially testable and keeps verdicts deterministic.

## 2. Repo layout
```
campusbite/
  AGENTS.md
  docs/            (these files)
  backend/
    app/
      main.py  config.py  db.py  seed.py
      models/      (SQLAlchemy models)
      schemas/     (Pydantic request/response)
      routers/     (auth, campuses, providers, meals, subscriptions, drops, reviews, fitfuel, ai, mcp, ops)
      services/
      engines/     pricing.py  subscription.py  drops.py  reviews.py  fitfuel.py  rank.py  mcp_cart.py
      ai/          client.py  summarize.py  explain.py  nl_search.py  fallbacks.py
      mcp/         base.py  stub.py  factory.py  live.py  normalise.py  oauth.py  sdk_transport.py  login.py  (Swiggy Food adapter interface, local Stub, live client)
    tests/
  frontend/
    src/ (pages/, components/, lib/api.ts, lib/format.ts, styles/)
  README.md
```

## 3. Data model (all money = integer paise)
- **Campus**(id, name, email_domain, city)
- **Student**(id, campus_id, name, email, diet [veg|egg|nonveg], monthly_budget_paise, protein_goal_g?, verified_at)
- **Provider**(id, name, kind [mess|cloud_kitchen|tiffin|restaurant], distance_m, rating_seed_note)
- **ProviderCampus**(provider_id, campus_id)
- **Meal**(id, provider_id, name, slot [breakfast|lunch|dinner|snack], diet, price_paise, calories, protein_g, carbs_g, fat_g, nutrition_source [provider|estimate])
- **Plan**(id, name, term_days [7|28], discount_bps) — discount in basis points
- **Subscription**(id, student_id, plan_id, start_date, status [active|paused|ended], wallet_credit_paise)
- **SubscriptionItem**(id, subscription_id, meal_id, weekday 0-6)
- **MealInstance**(id, subscription_item_id, date, status [scheduled|skipped|paused|delivered|missed], skipped_at?, credit_paise)
- **PauseGrant**(id, subscription_id, start_date, days, granted_at) — every granted pause, so the cumulative monthly pause limit is counted exactly
- **PickupPoint**(id, campus_id, name)
- **GroupDrop**(id, provider_id, pickup_point_id, window_start, window_end, cutoff_at, status [open|locked|ready|collected])
- **DropParticipant**(id, drop_id, student_id, joined_at)
- **DropItem**(id, participant_id, meal_id, qty)
- **Order**(id, student_id, source [subscription|drop|single], status, placed_at, delivered_at?, group_drop_id?) and **OrderItem**(order_id, meal_id, qty, price_paise — unit price)
- **Review**(id, student_id, order_item_id, meal_id, taste, portion, value, text?, status [published|held_for_safety|rejected], created_at)
- **ReviewReport**(id, review_id, reason, created_at) — moderation/safety channel
- **Session**(id, student_id, token_hash, expires_at, created_at) — prototype auth token issued by `/auth/verify-email`; only a SHA-256 hash of the token is stored, never the token itself
- **McpCart**(student_id PK, restaurant_id, restaurant_name, items_json, coupon_code?, updated_at) — Phase 12 stub cart behind the MCP adapter
- **McpActivity**(id, tool_name, arguments_json, result_summary, duration_ms, source, simulated, created_at) — Phase 12 MCP tool call log (index on created_at)
- **ConfigSnapshot** not needed; thresholds live in config.py

Indexes: Meal(provider_id), Review(meal_id,status), MealInstance(date,status), DropParticipant(drop_id), Session(token_hash), McpActivity(created_at).

## 4. API contract (JSON, prefix /api)
| Method | Path | Purpose |
|---|---|---|
| GET | /campuses | list campuses |
| POST | /auth/verify-email | simulated verification → returns student token (JWT-lite or session id) |
| POST | /students | create profile from onboarding |
| PATCH | /students/me | update the signed-in student's name, diet, budget or protein goal (bearer token) |
| GET | /providers?campus_id&diet&max_price&min_protein | discover |
| GET | /providers/{id} | detail + aggregate rating + summary |
| GET | /meals?provider_id&diet&max_price&min_protein | meals |
| GET | /recommendations?campus_id&diet&limit | ranked "Recommended for you" meals (engines/rank.py) |
| POST | /subscriptions/quote | pricing engine preview (no write) |
| POST | /subscriptions | create |
| GET | /subscriptions/me | with calendar |
| GET | /meal-instances/{id}/skip-preview | read-only skip consequence from the skip engine (no write) |
| POST | /meal-instances/{id}/skip | skip engine decides credit |
| POST | /subscriptions/{id}/pause-preview | read-only pause consequence from the pause rules (no write) |
| POST | /subscriptions/{id}/pause | pause engine |
| GET | /drops?campus_id&status | list drops (optional bearer adds `viewer`) |
| POST | /drops | create drop |
| POST | /drops/{id}/join-preview | read-only join bill preview from the drop engine (Phase 5.3) |
| POST | /drops/{id}/join | join with items |
| GET | /drops/{id} | tiers, progress, status (optional bearer adds `viewer`) |
| POST | /admin/drops/{id}/advance | simulated status change |
| POST | /orders/preview | read-only single-meal cart bill from the orders engine (Phase 9) |
| POST | /orders | create a single-meal order with simulated payment (bearer token) |
| GET | /orders/me | signed-in student's single-meal orders, newest first |
| POST | /orders/{id}/simulate-delivery | simulated delivery; stamps `delivered_at` so items become reviewable |
| POST | /reviews | create (eligibility engine decides) |
| GET | /reviews?provider_id\|meal_id | published only |
| GET | /reviews/candidates | signed-in student's delivered items + engine eligibility (Phase 5.4) |
| GET | /fitfuel?min_protein&max_cal&max_price&diet&sort | ranked meals |
| POST | /ai/search | NL → filters (+ results) |
| POST | /ai/group-plan | group free text → strict filters + deterministic plan (bearer token; Phase 15) |
| GET | /ai/summary/{provider_id} | review summary |
| GET | /ai/explain?meal_id | recommendation reason |
| GET | /ops/metrics | aggregates for dashboard |
| GET | /ops/moderation | held-for-safety reviews for the moderation queue (Phase 7) |

Every AI response includes `"mode": "ai_assisted" | "rule_based"`. Every simulated flow response includes `"simulated": true`.
Errors: `{ "error": { "code": "REVIEW_NOT_ELIGIBLE", "message": "..." } }` with proper HTTP status.

### Subscription preview contract (Phase 5.2)
The confirm sheets in My Mess must state the exact consequence before anything changes, so the frontend never computes credits or allowance itself. Both preview endpoints are read-only, require the student's bearer token, return 404 for a missing instance/subscription, and reuse the same decision helpers as the mutating endpoints:

- `GET /meal-instances/{id}/skip-preview` → `SkipPreviewOut {instance_id, allowed, reason, meal_name, meal_date, slot, provider_name, credit_paise, wallet_total_before_paise, wallet_total_after_paise}`. A meal that is already delivered or past its meal time returns HTTP 200 with `allowed=false`, `reason="SKIP_PAST_MEAL"`, `credit_paise=0` and unchanged wallet totals. Skipping after the cutoff but before the meal time is allowed with `credit_paise=0`.
- `POST /subscriptions/{id}/pause-preview` with `PauseRequest {start_date, days}` → `PausePreviewOut {subscription_id, allowed, reason, start_date, end_date, days_requested, days_used_this_month, days_after_this_month, days_remaining_this_month, max_pause_days_per_month, meals_paused, credit_paise, wallet_total_before_paise, wallet_total_after_paise}`. Going over the monthly allowance returns HTTP 200 with `allowed=false`, `reason="PAUSE_LIMIT_EXCEEDED"`, `meals_paused=0`, `credit_paise=0` and unchanged wallet totals while still reporting days used/remaining. A pause with zero scheduled meals in the window is allowed and credits 0.
- `wallet_total_*_paise` is the sum of `Subscription.wallet_credit_paise` across all of the student's subscriptions, matching the wallet total in `GET /subscriptions/me`.

### Drops contract (Phase 5.3)
The Drops screens never compute a discount, fee share, participant count or join verdict in the browser. `DropOut` (returned by `GET /drops`, `GET /drops/{id}`, `POST /drops` and `POST /admin/drops/{id}/advance`) carries `delivery_fee_paise`, `joinable`, `join_block_reason`, `join_block_message` and `viewer`:

- `GET /drops` and `GET /drops/{id}` accept an **optional** bearer token. No token, an invalid/expired token or a signed-out read returns public data with `viewer: null` and never turns a public read into a 401. A valid token adds `viewer: {participant_id, joined_at, items[], bill, order_id, order_status, delivered_at}` for the student's participation in that drop, so the QR pass and bill survive a page refresh. `order_id` is null for seeded participations that predate the join-order flow.
- `joinable` is true only when the student has not joined, the drop is `open`, and `now <= cutoff_at`. Otherwise `join_block_reason` is `ALREADY_JOINED` or `DROP_CLOSED`; `join_block_message` is `"You have already joined this drop."` or `"This drop is closed and no longer accepts joins."` (the exact message the join endpoint returns with HTTP 409).
- `POST /drops/{id}/join-preview` requires a bearer token, validates the same `{items: [{meal_id, qty}]}` body and campus membership as join, and returns `DropJoinPreviewOut {drop_id, allowed, reason, message, subtotal_paise, discount_paise, delivery_fee_share_paise, delivery_fee_paise, payable_paise, wallet_total_before_paise, wallet_applied_paise, payable_after_wallet_paise, wallet_total_after_paise, participants_after_join, progress_after_join, tiers, simulated}`. It is read-only and uses the same drop engine bill computation (with a prospective `participant_id=-1`) as the real join. A closed drop or an already-joined student returns HTTP 200 with `allowed=false`, the block reason/message and zeroed bill lines; invalid meals return HTTP 400 `INVALID_MEAL`; a drop outside the student's campus returns 404.
- `POST /drops/{id}/join` keeps its existing contract. On success the returned `drop` includes the new `viewer`. The prototype UI's QR pass encodes `campusbite://collect/drop/{dropId}/participant/{participantId}` and is generated entirely client-side; delivery status is simulated and always paired with a `Simulated` badge.
- `POST /admin/drops/{id}/advance` has no auth in the prototype and remains a status-mutation endpoint for `/ops`; the host journey adds `POST /drops/{id}/advance` (bearer token, host-only; 403 `NOT_DROP_HOST` otherwise) and `GET /drops/{id}/tracking` (bearer token, host or participant; 403 `NOT_DROP_PARTICIPANT` otherwise). Tracking calls the MCP adapter's `track_food_order` tool and returns `DropTrackingOut {drop_id, drop_status, provider_name, pickup_point_name, window_start, window_end, orders[], status_message, source, simulated, duration_ms}`; the local Stub maps drop statuses open→CONFIRMED, locked→PREPARING, ready→READY_FOR_PICKUP, collected→DELIVERED with progress 25/50/80/100 and never places a real order.
- Phase 13 adds host and shared-cart fields to `DropOut`: nullable `host_student_id`/`host_name` (seeded drops use their first participant as host; `POST /drops` sets the signed-in creator as host, requires the pickup point to belong to the student's campus and the provider to serve that campus, else 404 / 400 `PROVIDER_NOT_ON_CAMPUS`), `shared_cart {items[{meal_id, meal_name, qty, price_paise, subtotal_paise, diet}], item_count, item_total_paise, total_payable_paise, cap}`, and `bill {participants_count, item_total_paise, discount_total_paise, delivery_fee_paise, total_payable_paise, cap, lines[{participant_id, student_id, student_name, is_host, items, subtotal_paise, discount_paise, delivery_fee_share_paise, payable_paise}]}`. Both cap objects are computed by `engines/drops.py:shared_cart_bill` over the unlocked bill lines using the Builders Club cap check (`MCP_CART_CAP_PAISE`); exceeding it is warning-only and returns `exceeded=true`, `over_by_paise` and `warning`. The UI renders the shared cart, cap warning, host/per-person split, host advance control, join-link QR and adapter tracking from these API values only.

### Food Pulse contract (Phase 5.4)
The review composer never guesses which delivered items are reviewable or what happens to safety-flagged text. `GET /reviews/candidates` requires the student's bearer token and returns `ReviewCandidatesOut {review_window_hours, candidates[]}` for that student's delivered orders, newest delivery first. Each `ReviewCandidateOut` carries `order_item_id, meal_id, meal_name, provider_id, provider_name, delivered_at, order_source, eligible, reason, already_reviewed, review_status`. `eligible` and `reason` come from `engines/reviews.decide_eligibility` (`reason="ok"` or `REVIEW_NOT_ELIGIBLE`), so a meal already reviewed (published or held) is no longer eligible. The composer still allows selecting an ineligible delivered item and submitting it so the server-side refusal is demonstrated.

- `POST /reviews` keeps HTTP 201 for both published and held-for-safety outcomes with `ReviewCreatedOut {review_id, status, published, needs_report, message}`. A held review's message begins with the exact student-facing phrase `Sent to the food-safety reporting channel` and states that it will not be shown publicly; it creates a `ReviewReport` and never appears in `GET /reviews` or in provider ratings.
- An ineligible submission (outside `REVIEW_WINDOW_HOURS`, already reviewed, or another student's item) returns 403 `REVIEW_NOT_ELIGIBLE` with the explanation `"You can review a delivered meal once, within 72 hours of delivery."`.
- `GET /reviews?provider_id=…` returns published reviews only with `provider_rating`; the provider detail page renders that list, its `RatingBadge` (showing "New" under 3 published reviews) and loading/empty/error states. The AI-written summary is Phase 6 scope.

### FitFuel contract (Phase 5.5)
The FitFuel screen never computes ratios, rankings or filter verdicts in the browser. `GET /fitfuel` accepts `campus_id`, `min_protein` (g), `max_cal`, `max_price` (paise), `diet`, `sort` (`protein_per_rupee` | `price` | `protein`) and `exclude_estimates`; an invalid sort returns 422 `VALIDATION_ERROR` and an unknown campus returns 404. Each returned item includes `protein_per_rupee` (null when `protein_g` is null and always ranked last), `estimated` (`nutrition_source == "estimate"`) and `nutrition_source`.

- The page defaults to the signed-in student's campus and profile diet, gates signed-out visitors with an onboarding CTA, and renders the API order directly; filters, tie-breaks and estimate exclusion stay in `engines/fitfuel.py`.
- Every card shows `NutritionRow` with its `SourceBadge` ("Provider data" / "Estimated"). A meal with null protein shows "No ratio for this meal" and protein as an em dash, never a guessed ratio.
- Quick chips set only `max_price` (`Best protein under ₹100` → 10000 paise) while keeping the `protein_per_rupee` sort and the profile diet; diet, price, protein and calorie filters are AND-combined by the API.
- The natural-language search input posts to `POST /ai/search` (Phase 6): parsed filters fill the filter controls, the returned ranked results are shown with `AiModeBadge`, and any manual filter change clears the NL result.

### Single-meal cart orders contract (Phase 9)
The cart and checkout screens never compute prices or totals in the browser. The client posts only `{items: [{meal_id, qty}]}`; the service loads current menu prices and calls `engines/orders.compute_bill`. One kitchen per cart: mixed providers return 400 `MIXED_PROVIDERS`, a kitchen that doesn't serve the student's campus returns 400 `PROVIDER_NOT_ON_CAMPUS`, an unknown meal returns 400 `INVALID_MEAL`, duplicate meal ids or qty outside 1–10 return 422 `VALIDATION_ERROR`.

- `POST /orders/preview` requires a bearer token, writes nothing, and returns `OrderPreviewOut {provider_id, provider_name, items[], subtotal_paise, delivery_fee_paise, total_paise, simulated: true}` where each item carries `{order_item_id: null, meal_id, meal_name, qty, price_paise, line_total_paise}`.
- `POST /orders` validates the same cart, creates `Order(source="single", status="placed", placed_at=now, delivered_at=null)` plus one `OrderItem` per line with the unit `price_paise` snapshot, and returns HTTP 201 with `OrderOut {id, source, status, placed_at, delivered_at, provider_id, provider_name, items[], subtotal_paise, delivery_fee_paise, total_paise, simulated: true}`. Payment is simulated; no payment or wallet row is written.
- `GET /orders/me` returns the student's single-source orders newest first (including seeded delivered single orders). It never returns another student's order.
- `POST /orders/{id}/simulate-delivery` transitions `placed → delivered`, stamps `delivered_at=now` and returns the updated order. Repeating it returns 409 `ORDER_ALREADY_DELIVERED`; another student's order or a non-single order returns 404 `NOT_FOUND`. Delivered items enter the existing `GET /reviews/candidates` flow through `engines/reviews.decide_eligibility` (no new eligibility rule).
- The UI shows a `SimulatedBadge` on the cart's payment note, the simulated-order cards and the simulated-delivery action. Cart state (provider, meal snapshot, quantities) persists in `localStorage` under `cb_cart`; the API preview is always the source of the displayed bill.

### AI layer contract (Phase 6)
`backend/app/ai/client.py` exposes the single adapter `generate(prompt, schema?) -> str | None`. It calls the Gemini REST API with `httpx` using `GEMINI_MODEL`, `GEMINI_TIMEOUT_SECONDS` (default 5s) and sends `GEMINI_API_KEY` in the `x-goog-api-key` header (never in the URL or logs). A missing key, timeout, HTTP error or malformed response returns `None`, never raises, and never triggers an HTTP call without a key.

- Prompts receive only database-sourced facts as JSON and instruct the model to use only those facts. Student names and emails are never included in any prompt.
- `GET /ai/summary/{provider_id}` → `AiSummaryOut {mode, provider_id, summary, review_count, simulated: false}`. Facts come from **published** reviews only: provider name/kind, count, average overall/taste/portion/value, praise/concern counts per aspect, and at most `AI_MAX_REVIEW_FACTS` review snippets truncated to `AI_REVIEW_TEXT_LIMIT` characters. Held safety reports are excluded. A provider with zero published reviews returns the rule-based "No published reviews yet" text without calling the model. Unknown provider → 404.
- `GET /ai/explain?meal_id&campus_id?&diet?` → `AiExplainOut {mode, meal_id, meal_name, reason, simulated: false}`. Facts come from the deterministic `campus_ranking` (rank, candidate count, score components, weights, provider rating) plus meal facts; the model may only restate them. An unknown meal/campus, or a meal not in that campus's ranking set, returns 404. `diet` must be `veg`, `egg` or `nonveg`.
- `POST /ai/search` with `{query, campus_id?}` → `AiSearchOut {mode, filters, results, explanation, simulated: false}`. The model must return JSON matching the strict `SearchFilters {diet, max_price_paise, min_protein_g, max_calories}` schema (`extra="forbid"`, strict types). Invalid JSON, wrong types, unknown keys or out-of-range values fall back to the regex parser in `fallbacks.py`, which handles "veg", "non veg", "egg", "under N"/"₹N"/"N rupees" (rupees → paise), "N g protein", "protein" (`AI_PROTEIN_MIN_G`, default 15 g), "high protein" (`AI_HIGH_PROTEIN_MIN_G`, default 25 g) and "N kcal/calories". Parsed filters are then applied by the deterministic FitFuel service (`protein_per_rupee` ranking); the model never returns or orders meals. A blank query → 422 and an unknown `campus_id` → 404.
- `POST /ai/group-plan` (Phase 15, PRD F12) requires a bearer token and accepts `{prompt, drop_id?}`. The model may only convert `prompt` into the strict `GroupFilters {party_size, veg_count, max_per_person_paise}` schema (`extra="forbid"`, strict ints, `veg_count <= party_size`, `party_size <= GROUP_MAX_PARTY_SIZE` default 10). Invalid JSON or out-of-range values fall back to the regex parser (`fallbacks.parse_group_filters`), which also handles "4 of us, 2 veg, under 150 each", word numbers, "all veg", rupee/₹ prefixes and "each/per person". With `drop_id` the service validates the drop belongs to the student's campus, calls the MCP adapter's `get_restaurant_menu` for that drop's provider/pickup address and records activity; without `drop_id` it calls `search_restaurants` with `GROUP_ASSISTANT_SEARCH_QUERY` (default "tiffin"). The deterministic `engines/group_plan.py:suggest_group_plan` filters in-stock adapter dishes, picks one restaurant, chooses the cheapest vegetarian meals for `veg_count` people (repeating a meal as allowed) and the cheapest non-veg fillers otherwise (falling back to veg when non-veg would miss the cap), then computes every total through `engines/drops.py:compute_bill`/`shared_cart_bill` (tier discount per participant, delivery fee split, `per_person_paise` = highest individual share). `max_per_person_paise` is checked against the final payable share, so delivery fees and discounts are included; if nothing fits, `feasible=false` with empty suggestions and zeroed totals. Response `GroupPlanOut {mode, drop_id, filters, feasible, restaurant_id, restaurant_name, suggestions[{meal_id, meal_name, is_veg, quantity, unit_price_paise, subtotal_paise}], item_total_paise, discount_total_paise, delivery_fee_paise, total_payable_paise, per_person_paise, explanation, adapter_source, simulated}`. `mode` is `ai_assisted` only when the LLM returned valid filters (then a second facts-only LLM call may explain the deterministic result); otherwise `rule_based` with the fallback explanation and no second model call. The join form's `GroupAssistantCard` renders parsed filters, suggestions, totals and an **Apply suggested quantities** action that fills the join quantities; it never computes money in the browser.
- Every AI response carries `"mode": "ai_assisted" | "rule_based"`, rendered with `AiModeBadge` on the provider detail Review summary card, the Home featured "Why this meal?" panel and the FitFuel NL search result card. The Drops group assistant shows its mode label alongside the adapter's `Stub` label.

### MCP adapter contract (Phase 12, PRD F10)
The single interface `app/mcp/base.py:McpAdapter` mirrors the eight Swiggy Food MCP tools documented at `https://mcp.swiggy.com/builders/docs/reference/food/`: `get_addresses`, `search_restaurants`, `get_restaurant_menu`, `update_food_cart`, `get_food_cart`, `fetch_food_coupons`, `apply_food_coupon`, `track_food_order`. `place_food_order` is intentionally not part of the interface and is never called.

- Argument schemas (`app/schemas/mcp.py`) use the documented camelCase keys (`pageSize`, `explicitAddressId`, `addressId`, `restaurantId`, `cartItems[{menu_item_id, quantity}]`, `couponCode`, `cartId`, `orderId`, ...), `extra="forbid"`, and validate coordinate pairs / non-blank query/coupon strings.
- Default implementation `StubSwiggyMcpAdapter` reads seeded `pickup_points`, `providers`, `meals`, `reviews` (ratings via `services.catalog.provider_rating_for`) and owns one stub cart row per student (`mcp_carts`). `SWIGGY_MCP_MODE=stub` is the default. `SWIGGY_MCP_MODE=live` returns a `FallbackMcpAdapter` wrapping `LiveSwiggyMcpAdapter` (Phase 19, PRD F16) with the local Stub; unknown modes return 503 `MCP_UNAVAILABLE`.
- **Money stays integer paise everywhere in our API** (`price_paise`, `item_total_paise`, `delivery_charge_paise`, `coupon_discount_paise`, `to_pay_paise`, `cap_paise`); a live client must convert Swiggy rupee values at the adapter boundary. No response invents ratings, delivery times or offers: ratings come from published reviews (`null` when "New"), delivery times are omitted (not in seed), coupons come from config (`MCP_COUPON_CODE`, `MCP_COUPON_MIN_SUBTOTAL_PAISE`, `MCP_COUPON_DISCOUNT_PAISE`).
- `POST /api/mcp/tools/{tool_name}` (auth required, body = MCP arguments object, optional/empty for no-arg tools) → `McpToolCallOut {tool_name, arguments, result, source, simulated, duration_ms}`. Unknown tool → 404 `MCP_TOOL_NOT_FOUND`; invalid args → 422 `VALIDATION_ERROR`. Every dispatched call, success or failure, writes one `mcp_activity` row (`tool_name`, `arguments_json`, `result_summary` ≤ 255 chars, `duration_ms`, `source` (`stub`/`live`), `simulated`, `created_at`).
- `GET /api/mcp/activity?limit=` (default `MCP_ACTIVITY_LIMIT` = 50, max 200) → `McpActivityOut[]` newest first. The Drops drawer reads this feed and labels each row by its per-call source (`Live: Swiggy MCP` or `Stub`).
- Phase 19 (PRD F16): `app/mcp/live.py:LiveSwiggyMcpAdapter` calls `https://mcp.swiggy.com/food` through the official MCP Python SDK Streamable HTTP transport (`app/mcp/sdk_transport.py`) and may call only `get_addresses`, `search_restaurants`, `search_menu`, `get_restaurant_menu`, `update_food_cart`, `get_food_cart`. `place_food_order` is hard-blocked (`MCP_ORDER_BLOCKED`, 403) before the transport and has no adapter method. Live payloads are normalised in `app/mcp/normalise.py` into the existing schemas (rupee → integer paise, stable hash-derived integer IDs, no invented facts). `fetch_food_coupons`, `apply_food_coupon` and `track_food_order` are not on the live allowlist and are served by the local Stub in live mode, recorded with `source="stub"`. `app/mcp/oauth.py` implements metadata discovery, Dynamic Client Registration, OAuth 2.1 + PKCE login (`python -m app.mcp.login`, `http://localhost` redirect), refresh and git-ignored token storage (`SWIGGY_MCP_TOKEN_FILE`); tokens are never logged or returned by an API. `FallbackMcpAdapter` serves any auth/network/transport failure from the Stub for that call and records a notice; `GET /api/mcp/status` → `McpStatusOut {mode, active_source, label, live_url, token_present, fallback_active, notice}` drives the `Live: Swiggy MCP` / `Stub` badge and the visible fallback notice.
- Stub cart rules live in `engines/mcp_cart.py` (pure, tested): item total, flat configured coupon (minimum subtotal, never exceeding item total), single delivery fee (`SINGLE_DELIVERY_FEE_PAISE`), and Builders Club cap check (`MCP_CART_CAP_PAISE`, default 100000 = ₹1000) against `to_pay`; exceeding the cap sets `cap.exceeded=true`, `over_by_paise`, and a warning message but never blocks the stub flow. `update_food_cart` replaces the cart contents, is limited to one restaurant per cart, validates every meal belongs to that restaurant, and persists the cart row until cleared by an empty/zero-quantity list.

### Ops contract (Phase 7; pilot metrics Phase 16)
Every dashboard number is a deterministic aggregate over database rows; no metric is hard-coded. Day buckets are UTC calendar dates of the stored naive UTC timestamps and cover `OPS_WINDOW_DAYS` (config, default 30) days ending on `now.date()`, oldest first. Percentages are rounded to 1 decimal place and are `0.0` when the denominator is zero.

- `GET /ops/metrics` → `OpsMetrics {orders_per_day[], subscription_utilization_pct, skip_rate_pct, average_rating_by_provider[], drop_fill_rate_pct, held_reviews_count, totals{students, providers, subscriptions, orders, meal_instances}, pilot}`.
  - `orders_per_day[]` = `OpsOrdersPoint {date, orders, delivered, skipped, missed}` per day: `orders` counts `Order` rows with `placed_at` that day, `delivered` counts those with `status="delivered"`, `skipped`/`missed` count `MealInstance` rows dated that day with those statuses.
  - `subscription_utilization_pct` = delivered meal instances ÷ completed instances (`delivered`, `skipped`, `missed`, `paused`) × 100. `skip_rate_pct` = skipped ÷ the same denominator × 100.
  - `average_rating_by_provider[]` = `OpsProviderRating {provider_id, provider_name, rating, review_count}` for every provider ordered by id; `rating` is the reviews-engine Bayesian score rounded to 2 decimals (same as provider pages, published reviews only) and `null` when `review_count < MIN_REVIEWS_FOR_SCORE` (displayed as "New").
  - `drop_fill_rate_pct` = share of all `GroupDrop` rows whose participant count reached at least the first `DROP_TIERS` threshold × 100.
  - `held_reviews_count` = `Review` rows with `status="held_for_safety"`; held reviews never enter ratings or public listings.
  - `pilot` (Phase 16, PRD F13) = `OpsPilotOut {simulated: true, metrics: OpsPilotMetricOut[]}` computed from seeded rows and labelled `Simulated` on `/ops`. Every metric entry is `{key, label, value, unit, format ("decimal" | "percent" | "paise"), counts: {name: int}, formula, simulated: true}` and the page renders its value, formula and underlying counts. Metric keys in order:
    - `orders_per_drop` = drop-linked `Order` rows (`orders.group_drop_id IS NOT NULL`) ÷ all `GroupDrop` rows, rounded to 2 decimals; counts `{drop_orders, drops}`.
    - `drop_fill_rate_pct` = `GroupDrop` rows with at least the first `DROP_TIERS` threshold participants ÷ all `GroupDrop` rows × 100, rounded to 1 decimal (same value as top-level `drop_fill_rate_pct`); counts `{filled_drops, drops, first_tier_participants}`.
    - `delivery_fee_saved_per_student_paise` = `((drop_participant rows × SINGLE_DELIVERY_FEE_PAISE) − (drops with ≥ 1 participant × DROP_DELIVERY_FEE_PAISE)) ÷ distinct students in drop participants, integer paise floor; counts `{drop_participants, drops_with_participants, distinct_students, single_delivery_fee_paise, drop_delivery_fee_paise, total_saved_paise}`.
    - `repeat_participation_pct` = students in `drop_participants` with ≥ 2 participations ÷ distinct students in `drop_participants` × 100, rounded to 1 decimal; counts `{repeat_students, distinct_students}`.
    Empty denominators yield `0` / `0.0`. Seed data yields orders/drop 1.0, fill rate 75.0%, ₹30 saved per student (3000 paise), repeat participation 83.3%; `backend/tests/test_ops.py` recomputes every pilot value, count and formula independently from SQLite SQL and config.
- `GET /ops/moderation` → `OpsHeldReviewOut[]` newest first: `{review_id, meal_id, meal_name, provider_id, provider_name, student_name, taste, portion, value, text, created_at, report_reason, reported_at}` for held reviews only, joining the matching `ReviewReport`. The `/ops` page renders these in a moderation queue and keeps the `POST /admin/drops/{id}/advance` control (simulated, with `SimulatedBadge`) alongside the Recharts dashboard.

## 5. Business rules (engines) — each needs unit tests

### 5.1 Pricing & subscription (`engines/pricing.py`, `engines/subscription.py`)
- `gross = Σ(meal.price_paise × occurrences in term)`
- `discount = floor(gross × plan.discount_bps / 10_000)`; `net = gross − discount`
- Default plans (config): 7-day = 500 bps (5%), 28-day = 1000 bps (10%)
- Skip: if `skipped_at ≤ meal_datetime − SKIP_CUTOFF_HOURS` (default 10h) → credit = `meal.price_paise − floor(meal.price_paise × plan.discount_bps / 10_000)` (what the student actually paid for that meal); else credit = 0
- Credits go to `wallet_credit_paise`; credits can be used on a later subscription or drop; no cash refunds in prototype
- Pause: max `MAX_PAUSE_DAYS_PER_MONTH` (default 7). Paused days' meals → status `paused`, credited same as an on-time skip. Reject a pause beyond the limit with `PAUSE_LIMIT_EXCEEDED`
- Cannot skip a meal already delivered or in the past
- Time handling: every datetime is stored as naive **UTC** (`TIMESTAMP`, Postgres-compatible). `meal_datetime` is derived from the meal's `date` plus `SLOT_TIMES` interpreted in `CAMPUS_TIMEZONE` (default `Asia/Kolkata`), then converted to UTC before any comparison. A skip **exactly at the cutoff** (`skipped_at == meal_datetime − SKIP_CUTOFF_HOURS`) counts as on time and earns credit.
- The pause limit is **cumulative per calendar month**: reject when `paused days already granted in that month + days requested > MAX_PAUSE_DAYS_PER_MONTH`.

Test cases to include: exact rounding, discount at both plans, skip exactly at cutoff (credit), 1 minute after cutoff (no credit), pause limit boundary (7 ok, 8 rejected), skip of past meal rejected.

### 5.2 Review eligibility & aggregation (`engines/reviews.py`)
- Orders are minted for every reviewable delivery, so eligibility has exactly one code path: a `MealInstance` transitioning to `delivered` creates `Order(source='subscription', status='delivered', delivered_at=<meal datetime>)` with one `OrderItem`; a drop join creates `Order(source='drop', status='placed')` with one `OrderItem` per selected meal, and `delivered_at` is stamped when the drop reaches `collected`; a single-meal checkout creates `Order(source='single', status='placed')`, and `POST /orders/{id}/simulate-delivery` stamps `delivered_at`.
- Eligible iff the student has an `OrderItem` for that meal, with order `delivered_at` within `REVIEW_WINDOW_HOURS` (default 72) of now, and no existing review for that `order_item_id`
- Safety flag: case-insensitive keyword match on text against `SAFETY_KEYWORDS` (config: e.g. "food poisoning", "vomit", "stomach", "insect", "worm", "cockroach", "hair in", "expired", "fungus", "mould", "mold"). Flagged → status `held_for_safety` + ReviewReport row, never published automatically, never counted in ratings
- Aggregate score per provider: Bayesian average = `(C×m + Σratings) / (C + n)` where `m` = campus mean overall rating, `C = BAYES_PRIOR_COUNT` (default 5). Overall rating per review = mean(taste, portion, value)
- Display "New" instead of a score if n < 3 published reviews

### 5.3 Group drops (`engines/drops.py`)
- Tiers (config): ≥3 participants → ₹10 off per participant; ≥6 → ₹20 off; ≥10 → ₹35 off (store in paise)
- Delivery fee for the drop (config, default ₹30) is split equally across participants (remainder paise assigned to earliest joiners)
- Discount applies per participant to their subtotal, never below zero
- Join rejected if status ≠ open or now > cutoff_at (`DROP_CLOSED`)
- Progress helper returns `current_tier`, `next_tier`, `participants_needed`

Test cases: tier boundaries (2,3,5,6,9,10), fee split remainder, closed drop rejection, discount cannot exceed subtotal.

### 5.4 FitFuel (`engines/fitfuel.py`)
- `protein_per_rupee = protein_g / (price_paise / 100)`
- Filters are AND-combined; ties broken by lower price then higher protein
- Meals with `nutrition_source = estimate` are included but flagged `estimated: true`; a toggle "Exclude estimates" is supported
- Never show protein_per_rupee for meals with null protein

### 5.5 Recommendation ranking (`engines/rank.py`)
- Deterministic score for "Recommended for you": `0.4×value_score + 0.3×rating_score + 0.2×protein_score + 0.1×budget_fit`, each normalised 0–1 within the campus candidate set, weights in config
- `GET /recommendations` narrows the campus candidate set by optional `diet` before normalising, so a student's profile diet only ranks meals they eat; scores stay deterministic for the same candidate set and fail closed (`NOT_FOUND` for an unknown campus, `VALIDATION_ERROR` for bad params)
- The AI layer may only EXPLAIN the top result from these numbers; it cannot change the ranking

### 5.6 Single-meal orders (`engines/orders.py`)
- `subtotal_paise = Σ(meal.price_paise × qty)` over the cart lines; `delivery_fee_paise = SINGLE_DELIVERY_FEE_PAISE` (config, default 2000 paise = ₹20); `total_paise = subtotal_paise + delivery_fee_paise`
- All arithmetic is integer paise; line order does not change the bill; a negative delivery fee is rejected
- Every meal in a cart must belong to one provider that serves the student's campus; qty is an integer 1–10 and each meal id appears once
- `OrderItem.price_paise` snapshots the menu price at checkout; the simulated delivery endpoint is the only transition and stamps `delivered_at` for the existing review-eligibility rule (5.2)

Test cases: subtotal + fee sum, integer paise preserved for non-round prices, determinism regardless of line order, negative fee rejected.

### 5.7 MCP stub cart & Builders Club cap (`engines/mcp_cart.py`)
- `item_total_paise = Σ(price_paise × qty)` with non-negative price and qty ≥ 1; negative delivery fee or negative price raises `ValueError`
- `coupon_discount_paise`: case-insensitive match to `MCP_COUPON_CODE`, only when item total ≥ `MCP_COUPON_MIN_SUBTOTAL_PAISE`; discount = `min(MCP_COUPON_DISCOUNT_PAISE, item_total)`, else 0
- `to_pay_paise = item_total + delivery_charge − coupon_discount`; coupon code is echoed only when a positive discount applies
- Builders Club cap: `exceeded = to_pay > MCP_CART_CAP_PAISE` (strictly above; exactly at cap is allowed); `over_by = max(0, to_pay − cap)`; warning only, never blocks
- Tests: `tests/engines/test_mcp_cart.py` cover totals, coupon threshold/case/floor, coupon not exceeding total, cap boundary at 100000/100001, and negative inputs.

### 5.8 Group meal plan (`engines/group_plan.py`)
- Inputs are strict parsed filters (`party_size`, `veg_count`, `max_per_person_paise`) and adapter dishes grouped by restaurant; the engine never calls the network or LLM.
- Supplies `veg_count` slots with the cheapest vegetarian dish (repeating quantity is allowed), fills the remaining slots with the cheapest non-veg dish when available and feasible, otherwise the cheapest available dish; consolidates repeated dishes into one suggestion line with `quantity` and `subtotal_paise = price_paise * quantity`.
- Computes totals only via `drops.compute_bill` and `drops.shared_cart_bill`: `item_total_paise = ? participant subtotals`, `discount_total_paise = ? min(tier_discount, subtotal)`, `delivery_fee_paise = DROP_DELIVERY_FEE_PAISE`, `total_payable_paise = item_total - discount_total + delivery_fee`, `per_person_paise = max(participant payable)`.
- Cap rule: `max_per_person_paise` is inclusive and applies to `per_person_paise` (after discount and fee share); a restaurant plan is feasible only when every participant's payable is ? cap, otherwise try the cheaper veg-filler plan, then next restaurant. Across restaurants choose lowest `total_payable_paise`, tie-break lowest `restaurant_id`; if none fit return `feasible=false` with empty suggestions and zeros.
- Tests: `tests/engines/test_group_plan.py` cover mixed veg/non-veg selection, quantity consolidation, veg-only, budget fallback, cap including fee/discount, missing veg, deterministic restaurant tie-break, empty/invalid input, and custom tier/fee settings.

## 6. AI layer rules
- `ai/client.py`: single function `generate(prompt, schema?) -> str | None`; returns `None` on missing key, timeout (5s) or error. Callers must handle `None` by using `fallbacks.py`
- Prompts include only DB-sourced facts passed in as JSON; instruct the model to use only those facts
- NL search: model returns JSON matching a Pydantic `SearchFilters` schema; validate strictly; on validation failure use the fallback regex parser (handles "veg", "non veg", "under N", "protein", "high protein")
- Never log API keys; never send student emails to the model

## 7. Security & privacy (prototype level)
- No real PII beyond seeded fake data; consent text on onboarding; CORS restricted to the frontend origin; input validation via Pydantic; no raw SQL string building
- Student tokens are opaque random strings (`secrets.token_urlsafe(32)`) sent as `Authorization: Bearer`, stored only as a SHA-256 hash in `Session` with `SESSION_TTL_HOURS` expiry. Prototype-grade: no refresh, no rotation, no revocation list.
- The web client self-heals a stale or expired stored token (for example after a database reseed): on a 401 `UNAUTHORIZED` from an authenticated endpoint it calls `POST /auth/verify-email` once with the stored verified `{campus_id, email}`, stores the fresh token/student and retries the original request once. If that verification no longer yields a student profile, it clears the local session and returns the student to onboarding instead of showing an error screen.

## 8. Testing
- `pytest` unit tests for every engine; API tests for each router happy path + the key rejection (eligibility, pause limit, drop closed); seed integrity test; ops metrics equals SQL aggregate test
- Frontend: build + lint required; add Playwright smoke test for the demo flow in the last phase if time allows
