# PHASE 5.5 PLAN — FitFuel

Scope: PRD F6 and ARCHITECTURE 5.4. A FitFuel page that filters campus meals by diet, price, protein and calories, ranks them by protein per rupee through the existing deterministic `engines/fitfuel.py`, includes the "Exclude estimates" toggle and "Best protein under ₹100" quick chips, and labels every nutrition block with its `SourceBadge`. The natural-language search box stays disabled until Phase 6.

## Frontend decisions

- **FitFuel page (`/fitfuel`, `FitFuelPage.tsx`)**
  - Replaces the `FitFuelPage` stub in `Stubs.tsx`; the route in `App.tsx` now imports the real page.
  - Signed-out gate with onboarding CTA, matching the other student screens. Signed-in students default to their profile `campus_id` and `diet`; all filtering and ordering is requested from `GET /api/fitfuel` with `sort=protein_per_rupee`.
  - Filter panel: diet chips (All / Veg / Egg / Non-veg), Max price (₹, converted to integer paise only for the API request), Min protein (g), Max calories (kcal), and an accessible `role="switch"` **Exclude estimates** toggle. Inputs are debounced (350 ms); invalid numbers show inline errors and are not sent.
  - Quick picks: **Best protein under ₹100** and **Best protein under ₹80**. Selecting a chip sets `max_price` in paise while keeping the default `protein_per_rupee` sort and profile diet; clicking the selected chip clears the price cap. All filters combine server-side.
  - Ranked cards show rank, meal, linked provider, price, slot/diet, a protein-per-rupee block (`formatProteinPerRupee` from API data, never computed in the browser), and `NutritionRow` with its `SourceBadge`. Meals whose `protein_g` is null render "No ratio for this meal", protein as `—`, and never a ratio.
  - Progressive disclosure: first 12 meals with **Show 12 more** and **Show all N meals** actions so the full campus list stays scannable.
  - Loading skeleton, retryable error state (`ErrorState`), filtered-empty state with reset, and diet-empty state are all implemented.
  - The natural-language search field renders disabled with hint **"Coming in the AI phase. For now, use the quick picks and filters below."**
- **Reuse:** existing `Card`, `Chip`, `DietDot`, `TextField`, `Button`, `LinkButton`, `NutritionRow`, `PriceTag`, `EmptyState`, `ErrorState`, `Skeleton`, `useDebouncedValue`, `useSession`, `formatPaise` and `formatProteinPerRupee`. No shared components or backend endpoints were added.

## Rulings recorded during implementation

- FitFuel requires a signed-in student because ranking scope (campus) and the starting diet come from the student profile; signed-out visitors see an onboarding gate instead of a global list.
- Quick chips only manipulate the price filter; diet stays at the student's profile value so "Best protein under ₹100" for the demo student (veg) returns 53 meals, topped by `Soya Chunk Curry Bowl` at `0.40 g/₹`.
- Null-protein meals rank last and are only visible without a `min_protein` filter; the null-ratio screenshot uses `Max calories = 200`, which returns the 8 seeded `Grilled Corn Cup` estimates.
- Verification-only Playwright script (`verify-fitfuel.mjs`) was deleted after the checks passed, matching earlier phases. Read-only capture actions remain in `frontend/scripts/capture.mjs`.

## Verification

- Backend engine and API tests: `backend/tests/engines/test_fitfuel.py` (fixture ranking `[1, 7, 6, 2, 3, 10, 9, 4, 5]`, winner `0.40 g/₹`, trap `12/220`, null protein last) and `backend/tests/test_api_fitfuel.py` (seeded `Soya Chunk Curry Bowl` `0.40` under ₹100, estimated flags, exclude estimates, sorts, 422/404). Full suite: `214 passed`.
- Frontend: `npm run build` and `npm run lint` pass.
- Live UI checks against the built preview (mobile 390 px): disabled NL search with "Coming in the AI phase"; first 12 cards match the API order/names/prices/ratios; top card `Soya Chunk Curry Bowl`, `0.40 g/₹`, `32 g protein`, `₹80 per meal`, `Provider data`; quick chip sends `max_price=10000` and returns 53 meals; exclude estimates sends `exclude_estimates=true` and returns 47 meals with only `Provider data` badges; `max_cal=200` returns 8 null-protein cards with no `g/₹`, "No ratio for this meal" and `Estimated` badges; combined filters return 26 meals from the API; empty state and reset work; offline API shows `NETWORK_ERROR` with retry.
- Screenshots in `docs/screens/`: `fitfuel-signedout-390-light`, `fitfuel-390-light`, `fitfuel-390-dark`, `fitfuel-1280-light`, `fitfuel-quick-under100-390-light`, `fitfuel-exclude-estimates-390-light`, `fitfuel-filters-390-light`, `fitfuel-null-ratio-390-light`, `fitfuel-empty-390-light`, `fitfuel-error-390-light` (all `overflow=0`).
