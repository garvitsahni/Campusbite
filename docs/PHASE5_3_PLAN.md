# PHASE 5.3 PLAN — Campus Drops

Scope: PRD F5 and ARCHITECTURE 5.3. Drops list, drop detail with live tier progress, join flow with item selection, a backend-priced join preview, a client-side QR collection pass, visible simulated delivery state, and an admin-only status-advance control that exists only on `/ops`. Every discount, fee, total and participant count comes from the deterministic drop engine through the API; the frontend only formats paise and renders numbers.

## Backend additions

| Endpoint / field | Why |
|---|---|
| `POST /api/drops/{id}/join-preview` | The join confirm sheet must show the exact bill before anything changes, using the same engine call as the real join. It returns the prospective participant's subtotal, tier discount (including a tier unlocked by this join), delivery-fee share, payable, wallet before/applied/after, participants after joining and progress after joining. Closed or already-joined drops return HTTP 200 with `allowed=false` and the engine/service reason; invalid meals keep the same 400 `INVALID_MEAL` as join. |
| `DropOut.delivery_fee_paise` | The total delivery fee is a config value; exposing it lets the UI say "₹30 delivery fee split across joiners" without hardcoding it. |
| `DropOut.joinable`, `join_block_reason`, `join_block_message` | The detail page can show a closed state without inventing copy. `DROP_CLOSED` and its message come from the same rule the join endpoint enforces. |
| `DropOut.viewer` | `GET /drops` and `GET /drops/{id}` accept an optional bearer token and include the signed-in student's participation: participant id, order id (nullable for the seeded joined Drop A), items, bill, order status and delivered timestamp. This makes the QR pass survive a refresh and prevents the UI from guessing whether the student joined. |

`GET /drops` and `GET /drops/{id}` become optionally authenticated: no token still returns the public drop data, a valid token adds `viewer`, and an invalid token is ignored rather than turning a public read into a 401.

## Frontend decisions

- **Drops list (`/drops`, `DropsPage.tsx`)**
  - Signed-out gate with onboarding CTA. Fetch `GET /drops?campus_id={student.campus_id}`; the bearer token is sent automatically so joined drops show a "Joined" chip.
  - Every drop card shows provider, pickup point, collection window, cutoff, status, `ProgressTiers`, participant count, delivery-fee total and a link to the detail page. Loading skeleton, error-with-retry, empty state.
  - The seeded Drop B card therefore reads "5 students joined … 1 more student to unlock ₹20 off" straight from the API.
- **Drop detail (`/drops/:dropId`, `DropDetailPage.tsx`)**
  - Header, status, pickup window/cutoff, `ProgressTiers`, tier list and delivery-fee explanation. Status is always paired with `SimulatedBadge` because the lifecycle is simulated.
  - If `viewer` exists: show the joined items, the backend bill, and a client-side `QRCard` whose value is `campusbite://collect/drop/{dropId}/participant/{participantId}`. Delivery status (`placed` / `delivered`) is shown next to a `SimulatedBadge`; the QR is a collection pass, not a real payment or delivery credential.
  - If the student has not joined and the drop is joinable: fetch the provider's meals filtered to the student's diet, offer quantity steppers (1–10), then "Review join" calls `join-preview`. The non-destructive `ConfirmSheet` shows the API bill and whether this join unlocks a tier. Confirming calls `POST /drops/{id}/join`.
  - If the drop is closed: show the API `DROP_CLOSED` reason/message and a link back to open drops. If a stale page attempts a join, the join error banner shows the backend message and code, then refetches the drop.
  - Join success banner shows the bill, wallet applied and payable from the join response; `["drops"]`, `["drop", id]` and the wallet query are invalidated.
- **Ops (`/ops`, `OpsPage.tsx`)**
  - The only place the admin "advance status" control exists. It lists drops with current status and a confirm sheet for the next transition (`open → locked → ready → collected`), calling the existing `POST /admin/drops/{id}/advance`. The full metrics dashboard and moderation queue remain Phase 7 scope.
- **Reuse:** existing `ProgressTiers`, `QRCard`, `ConfirmSheet`, `Card`, `Chip`, `PriceTag`, `SimulatedBadge`, `EmptyState`, `ErrorState` and `Skeleton`. No new shared components are introduced.

## Rulings recorded during implementation

- `ProgressTiers` copy now reads "N more student(s) unlock ₹X off" (singular: "1 more student unlocks ₹20 off") to match the Phase 5.3 prompt and the demo script; every number still comes from the API `progress` and `tiers`.
- `/ops` shows only the drops status controls in this phase (with a `Simulated` badge and the admin-only note). The full ops metrics dashboard and moderation queue stay in Phase 7 scope.
- Drop B's items are filtered to the signed-in student's diet (`GET /meals?provider_id=…&diet=…`) as a convenience; the backend still validates that every selected meal belongs to the drop's provider.
- The verification-only Playwright flow scripts were deleted after capturing evidence, matching the Phase 5.1 convention.

## Verification

- Backend: `pytest -q` → 212 passed, 1 warning; new API tests cover join-preview parity with join, closed/already-joined previews, invalid meal, cross-campus 404, unauthenticated 401, `delivery_fee_paise`, optional-auth viewer hydration, ignored invalid token, and simulated collected delivery state.
- Frontend: `npm run build` and `npm run lint` pass. `npm run screenshots` produced 47 screenshots, all `overflow=0`; Drops shots are `drops-*-390-*`, `drops-*-1280-*`, `drops-drop-b-*`, and `ops-*` under `docs/screens/`.
- Live Drop B before/after (fresh seed, recorded via headless Chrome against the preview proxy):
  - before: `5 students joined`, `₹10 off unlocked`, `1 more student unlocks ₹20 off` (`docs/screens/drops-drop-b-before-390-light.png`, `drops-drop-b-before-1280-light.png`).
  - join preview: `You'll join 6 students. This unlocks ₹20 off for every participant's bill. Payment is simulated in this prototype.` with subtotal ₹40, group discount −₹20, delivery share +₹5, wallet applied −₹25, pay after wallet ₹0 (`docs/screens/drops-drop-b-join-confirm-390-light.png`).
  - after: `6 students joined`, `₹20 off unlocked`, `4 more students unlock ₹35 off`, order placed with simulated status, client-side QR pass and bill (`docs/screens/drops-drop-b-after-390-light.png`, `drops-drop-b-after-1280-light.png`).
- Closed drop: the locked Drop C page shows `This drop is closed and no longer accepts joins.` with the `DROP_CLOSED` code, and a live `POST /api/drops/3/join` returned HTTP 409 `{"error":{"code":"DROP_CLOSED","message":"This drop is closed and no longer accepts joins."}}`.
- Ops control: headless check confirmed 0 advance buttons on `/drops`, `/drops/1`, `/drops/2` and 3 on `/ops`; clicking "Advance status" moved Drop #1 from `open` to `locked` and showed `Drop #1 (Maa Ka Tiffin Co.) is now locked. This status change is simulated.`
- 21st `find`/`show` was used for progress and pickup-pass references; the implementation keeps the project's own tokens and components.
