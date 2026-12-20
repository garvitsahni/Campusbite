# PHASE 5.4 PLAN — Campus Food Pulse

Scope: PRD F4 and ARCHITECTURE 5.2. A verified-student review composer (taste/portion/value 1–5 + optional text), a provider review list showing published reviews only, aggregate ratings with the "New" rule under 3 published reviews, and clear UI for all three outcomes: published, refused as not eligible (`REVIEW_NOT_ELIGIBLE` with an explanation), and held for safety ("Sent to the food-safety reporting channel", never shown publicly). Eligibility and safety verdicts stay in `engines/reviews.py`; the frontend only renders API results.

## Backend additions

| Endpoint / field | Why |
|---|---|
| `GET /api/reviews/candidates` | The composer needs the signed-in student's delivered order items and the engine's eligibility verdict without guessing from order history. Requires a bearer token and returns `{review_window_hours, candidates[]}`, newest delivery first. Each candidate includes meal/provider names, `delivered_at`, `order_source`, `eligible`, `reason`, `already_reviewed`, and `review_status`. |
| Held-review message | `POST /api/reviews` now returns a message beginning with the PRD's exact phrase `Sent to the food-safety reporting channel` while keeping `status="held_for_safety"`, `published=false`, `needs_report=true` and the `ReviewReport` row. |

## Frontend decisions

- **Review composer (`/reviews/new`, `ReviewComposerPage.tsx`)**
  - Signed-out gate with onboarding CTA. Signed-in view fetches `GET /reviews/candidates` with loading skeleton, error-with-retry and empty states.
  - Step 1 lists every delivered meal as a radio card. A status pill shows the engine verdict (`Eligible to review`, `Outside 72-hour window`, `Already reviewed`, or `Held for safety review`). The first eligible meal is preselected; ineligible cards remain selectable so submitting an old delivered meal demonstrates the server's 403 refusal.
  - Step 2 uses the existing `RatingInput` for Taste, Portion and Value (1–5, required) plus an optional 1000-character notes textarea with a visible label and character count. Client-side checks only catch missing fields; eligibility and safety are decided by the API.
  - Outcomes render directly under the submit button:
    - Published: green `Review published` panel with the API message and a link to the provider's reviews.
    - Refused: red `Review refused — not eligible` panel with the `REVIEW_NOT_ELIGIBLE` code, backend explanation, and the selected meal/delivery time.
    - Held: warning panel headed `Sent to the food-safety reporting channel`, saying the review is held, is not shown publicly, and does not count toward the kitchen's rating.
  - Successful submissions invalidate review candidates, provider reviews, provider detail and provider list queries so scores and candidate statuses stay in sync.
- **Provider detail (`/providers/:providerId`, `ProviderDetailPage.tsx`)**
  - New "Campus Food Pulse / Verified reviews" section after the menu, fetching `GET /reviews?provider_id=…`. Shows the `RatingBadge` (Bayesian score or "New" under 3 published reviews), published review count, and a list of published reviews with student, meal, date, overall score and taste/portion/value breakdown.
  - Loading skeleton, error-with-retry and empty state are implemented; longer lists show the first 5 with a "Show all N reviews" toggle. Held reviews never appear because the list endpoint filters to `published`.
  - AI-written summary remains Phase 6 scope.
- **Reuse:** existing `Card`, `Button`, `LinkButton`, `RatingInput`, `RatingBadge`, `EmptyState`, `ErrorState`, `Skeleton` and icon components. No new shared components are introduced.

## Rulings recorded during implementation

- `ReviewCandidateOut.eligible` is derived by calling the deterministic `decide_eligibility` engine per delivered item in the service; the API never exposes a locally computed verdict.
- The status label "Outside 72-hour window" is only a display mapping for `eligible=false` and `already_reviewed=false` (the window length comes from the API); the refusal itself is always the backend 403.
- Held reviews consume the item's one-review slot, matching the existing unique `order_items → reviews` rule; candidates report them as `already_reviewed=true` with `review_status="held_for_safety"`.
- Verification-only mutating Playwright flow scripts were deleted after capturing evidence, matching earlier phases.

## Verification

- Backend: `pytest -q` covers candidate auth/ownership/order/refusal transitions, exact held-message phrase, and existing published/held/refusal API rules.
- Frontend: `npm run build` and `npm run lint` pass.
- Screenshots in `docs/screens/`: provider review sections (`provider-390-light`, `provider-1280-light`, `provider-new-390-light`) and composer states (`reviews-composer-*`), plus live outcome captures (`reviews-published-390-light`, `reviews-refused-390-light`, `reviews-held-390-light`, `reviews-provider-after-390-light` full page and `reviews-provider-after-reviews-390-light` viewport) from a fresh seed.
- Live demo (demo student Aarav Sharma, fresh seed): published `POST /api/reviews` → 201 `status=published`, `review_id=126`; old meal `POST /api/reviews` → 403 `REVIEW_NOT_ELIGIBLE`; `"insect"` text `POST /api/reviews` → 201 `status=held_for_safety`, `needs_report=true`, `review_id=127`; `GET /api/reviews?provider_id=1` returned 15 published reviews (including review 126) and did not contain the held review.
