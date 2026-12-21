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

## 5. Out of scope
Real payments, real Swiggy APIs, real delivery tracking, real push notifications, multi-city, provider self-serve onboarding, native mobile apps. These are shown with a "Simulated" badge where they appear in a flow.

## 6. Non-functional
- Mobile-first (design at 390px width), works on desktop
- Cold start to seeded demo in under 2 minutes using a documented `make demo` (or README steps)
- All pages load under 1s on seeded local data
- Accessible: keyboard navigable, color contrast AA, labels on inputs

## 7. Success criteria for the challenge
A judge can, within 4 minutes, onboard, subscribe to a week of meals, join a group drop, see a verified review being allowed/blocked, filter by protein-per-rupee, and see the ops dashboard.
