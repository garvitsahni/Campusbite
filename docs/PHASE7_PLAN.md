# PHASE 7 PLAN — Ops dashboard

Scope: PRD F7 and ARCHITECTURE §4/§8. Add the read-only pilot metrics API and a desktop-first `/ops` dashboard with Recharts, a held-review moderation queue, and the existing simulated drop status controls.

## Metric definitions (recorded rulings)

All metrics are derived from database rows only; nothing is hard-coded or simulated in the response.

- **Window**: `OPS_WINDOW_DAYS` (config, default 30) calendar days ending on `now.date()` (UTC date of the stored naive UTC timestamps), oldest → newest.
- **Orders per day** (`orders_per_day[]`): one point per day in the window:
  - `orders`: `Order` rows whose `placed_at` falls on that day (all sources/statuses).
  - `delivered`: those `Order` rows with `status == "delivered"`.
  - `skipped`: `MealInstance` rows dated that day with `status == "skipped"`.
  - `missed`: `MealInstance` rows dated that day with `status == "missed"`.
- **Subscription utilization %** (`subscription_utilization_pct`): `delivered` meal instances ÷ completed meal instances (`delivered`, `skipped`, `missed`, `paused`) × 100, rounded to 1 decimal. `0.0` when there are no completed instances.
- **Skip rate %** (`skip_rate_pct`): `skipped` meal instances ÷ the same completed-instance denominator × 100, rounded to 1 decimal.
- **Average Bayesian rating per provider** (`average_rating_by_provider[]`): providers ordered by id; `rating` is the existing Bayesian score rounded to 2 decimals used by provider pages (`services.catalog.provider_rating_for`), or `null` when published reviews < `MIN_REVIEWS_FOR_SCORE` (displayed as "New"); `review_count` is published reviews only.
- **Drop fill rate %** (`drop_fill_rate_pct`): share of all `GroupDrop` rows whose participant count reached at least the first `DROP_TIERS` threshold (default 3 participants) × 100, rounded to 1 decimal.
- **Held-for-safety review count** (`held_reviews_count`): `Review` rows with `status == "held_for_safety"`.
- **Totals**: row counts for students, providers, subscriptions, orders and meal instances.

## Backend

- `backend/app/config.py`: add `ops_window_days: int = 30`.
- `backend/app/schemas/ops.py`: `OpsOrdersPoint`, `OpsProviderRating`, `OpsTotals`, `OpsMetrics`, `OpsHeldReviewOut` matching the frontend types already declared in `frontend/src/lib/api.ts`.
- `backend/app/services/ops.py`:
  - `metrics(db, now)` computes the payload; rating uses `provider_rating_for`, which delegates to the reviews engine (no duplicated maths).
  - `list_held_reviews(db)` joins `Review → Meal → Provider → Student` plus the latest/first `ReviewReport`, filters `held_for_safety`, newest first. No public endpoint exposes held reviews; this is the ops moderation queue.
- `backend/app/routers/ops.py`: `GET /api/ops/metrics`, `GET /api/ops/moderation`; registered in `main.py`.
- `backend/tests/test_ops.py`:
  - proves every metric equals an independent raw SQL aggregate over the seeded test database (daily orders/delivered/skipped/missed, utilization, skip rate, drop fill, Bayesian ratings recomputed independently with SQL sums, held count, totals);
  - moderation endpoint returns exactly the held-review ids from SQL, never published ones, with report reasons; posting a safety-flagged review adds it to the queue and increments the count.

## Frontend

- `frontend/src/lib/api.ts`: add `OpsHeldReview` and `getOpsModeration()`.
- `frontend/src/pages/OpsPage.tsx`:
  - Read-only dashboard header + queries for `getOpsMetrics` and `getOpsModeration` with loading skeletons, empty states and retryable error states.
  - Four KPI cards: subscription utilization %, skip rate %, drop fill rate % (Recharts `RadialBarChart` gauges) and held-for-safety count.
  - Recharts `BarChart` for orders per day (tooltip shows orders, delivered, skipped, missed).
  - Recharts horizontal `BarChart` for average Bayesian rating per provider, with "New" providers listed separately.
  - Pilot snapshot totals card.
  - Moderation queue listing held reviews with report reason, ratings and timestamps.
  - Existing drop lifecycle list and confirm sheet retained under "Group drop status"; advancing invalidates metrics/moderation/drops caches.
  - Charts use CSS token variables (`rgb(var(--cb-…-rgb))`), no hard-coded colours, all animations disabled for deterministic screenshots/reduced motion.
- `frontend/scripts/capture.mjs`: refresh `ops-1280-light`, `ops-390-light`, `ops-advance-confirm-390-light`; add `ops-1280-dark`.

## Verification

- `pytest -q`, `npm run build`, `npm run lint`.
- Live capture at 1280px (and mobile) with servers running; check `overflow=0`, inspect screenshots for charts, labels, moderation queue and drop controls.
- Update `docs/ARCHITECTURE.md` with the Phase 7 ops contract.
- Reseed DB (`sessions: 0`), restore unrelated screenshot churn, commit `phase-7: ops`.
