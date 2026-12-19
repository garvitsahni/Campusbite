# PHASE 5.1 PLAN — Onboarding, Home, Discover

Scope: PRD F1 (Onboarding) and F2 (Discover) with a campus-aware Home, provider detail, loading/empty/error states on every data view, and 390px + 1280px screenshots. All data comes from the real API; nothing is mocked in components. Reviews and the AI summary on provider detail stay deferred to Phases 5.4 and 6.

## Backend additions

| Endpoint | Why |
|---|---|
| `GET /api/recommendations?campus_id&diet&limit` | The prompt requires Home to use "the deterministic ranking endpoint", but ARCHITECTURE 4 only listed `engines/rank.py` without a route. Added a thin router/service that feeds campus candidates (narrowed by optional `diet`) into the existing `engines/rank.py`; no scoring logic in the route. `limit` defaults to 6 (1–20). |
| `GET /api/providers?...&min_protein` | Discover's min-protein filter. A provider is listed only if at least one meal matches all active filters, and its returned price range reflects only the matching meals (same rule as diet and max price). `diet` and `max_price` semantics are unchanged. |

Both additions are recorded in `docs/ARCHITECTURE.md` (API table and section 5.5) and covered by API tests in `backend/tests/test_api_auth_catalog.py` (rank order matches the engine formula, determinism, limits, diet/campus scoping, 404/422, and provider/meal consistency for `min_protein`). The rank engine already had unit tests from Phase 2; no engine file changed.

## Frontend decisions

- **Session state**: `SessionProvider` + `useSession()` (`src/lib/session.ts`). The opaque bearer token lives in `localStorage` (`cb_token`, existing API client) and the student snapshot is cached in `cb_student` next to it. Signing out clears both; More shows the signed-in profile and a "Sign out & start over" action for demo resets.
- **Onboarding (3 steps)**: Campus → Email → Profile.
  - Campuses come from `GET /api/campuses`; empty/error/loading handled.
  - Email calls `POST /api/auth/verify-email`. Server-side domain rejection (`EMAIL_DOMAIN_MISMATCH`) is shown inline prefixed with "Campus-verified students only." so the demo-script message is explicit. Verification is visibly marked `Simulated`.
  - Existing seeded students (e.g. `aarav@dronacharya.edu.example`) see their saved profile on step 3 and enter CampusBite with the returned token; new campus-domain emails get the profile form (`POST /api/students`) with inline validation for name, diet, monthly budget (₹ → integer paise) and optional protein goal (0–500 g).
  - `/` redirects signed-out visitors to `/onboarding` (the demo opens at `/`), and `/onboarding` redirects signed-in students to `/`.
- **Home**: requires a session. Calls `GET /api/recommendations?campus_id&diet=student.diet&limit=6` (so the student's profile diet filters the candidate set before ranking) and `GET /api/providers?campus_id` for "Kitchens on your campus" (top 4 by Bayesian rating, then New, then distance; link to all). Shows campus name/city, profile chips and a "Deterministic ranking" chip; no AI claim and no Simulated badge because the ranking is real and deterministic.
- **Discover**: campus-scoped to the signed-in student (campus is set by onboarding; verification results changing by campus is covered by backend tests and the campus-2 screenshot). Signed-out visitors see an onboarding gate. Filters: diet chips (All / Veg / Egg / Non-veg), max price (₹ input converted to paise), min protein (grams). Numeric filters are debounced 350 ms; invalid input shows an inline error and is not sent. Active filters show a result count, a note that prices reflect matching meals only, and "Clear all". Empty, loading (skeleton) and error-with-retry states are all rendered.
- **Provider detail** (`/providers/:providerId`): summary card (kind, name, rating badge/New, distance, seeded note, diet tags, price range, meal count, campuses served) and the full menu grouped by slot with `PriceTag`, `DietDot`, `NutritionRow` and source labels. Invalid IDs and API `NOT_FOUND` show a "Kitchen not found" state; loading/error/empty menu states are covered. Reviews and AI summary are intentionally not stubbed with fake content.
- **Shared components added**: `ProviderCard`, `MealCard`, `LinkButton`, `Icons`, `useDebouncedValue`; labels in `lib/catalog.ts`, error helpers in `lib/errors.ts`, `formatDistance` in `lib/format.ts`. All use existing tokens and tabular numerals.
- **21st MCP**: references were found with `find` and reviewed for structure only — the "Multi-Step Setup Wizard" (progress bar + stepper header), filter chip toolbars ("Filters + result count + Clear") and menu card layout (title/meta left, price right, grouped sections). They were re-implemented with CampusBite tokens/components; no external code, theme, fonts or assets were copied.

## Screenshots (`docs/screens/`, 390×844 and 1280×900)

`scripts/capture.mjs` now seeds the real demo session through `POST /api/auth/verify-email`, supports per-shot width/action/offline flags, logs horizontal overflow, and pins the mobile bottom tab bar to the document bottom for full-page captures (capture-only style; it stays fixed in the app).

- Onboarding: `onboarding-step1-390-light`, `onboarding-step1-1280-light`, `onboarding-rejected-390-light`, `onboarding-profile-390-light`, `onboarding-ready-390-light`
- Home: `home-390-light`, `home-390-dark`, `home-1280-light`, `home-error-390-light` (API blocked → error states)
- Discover: `discover-390-light`, `discover-1280-light`, `discover-filters-390-light` (Veg + max ₹80 + min protein 30 → 5 of 8 kitchens), `discover-campus2-390-light` (Demo Institute of Technology → 4 different kitchens), `discover-empty-390-light`, `discover-error-390-light`
- Provider detail: `provider-390-light` (rated Spice Route), `provider-new-390-light` (ProteinPot Kitchen, "New" with 2 reviews), `provider-1280-light`

## Verification

- `pytest -q` (201 passed), `npm run build`, `npm run lint`.
- Screenshot run logged `overflow=0` at both widths for every shot.
- Ad-hoc Playwright flow check (not committed): signed-out `/` → onboarding campus 2 → new email → profile → Home campus-2 content → Discover campus-2 list and filters; 16/16 checks passed. The test student was removed by re-seeding afterwards.
