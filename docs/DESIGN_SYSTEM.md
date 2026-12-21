# DESIGN SYSTEM — CampusBite

Mobile-first (design at 390×844), friendly, student-energy, food-forward. Orange-led but NOT a copy of Swiggy's branding: text wordmark only, no Swiggy logo or assets.

## Tokens (define as CSS variables + Tailwind theme extension)
| Token | Light | Dark |
|---|---|---|
| --cb-primary | #D14308 | #FF8A4C |
| --cb-primary-ink (text on primary) | #FFFFFF | #1A0E05 |
| --cb-bg | #F7F5F1 | #14110F |
| --cb-surface | #FFFFFF | #1E1A17 |
| --cb-surface-2 | #FFF0E4 | #2A231E |
| --cb-text | #1B1613 | #F5EEE8 |
| --cb-muted | #655B54 | #B5A89E |
| --cb-border | #E7DCD2 | #3A312B |
| --cb-success | #18864B | #4CC38A |
| --cb-warning | #A35F00 | #F2B24D |
| --cb-danger | #C0342B | #FF7A6E |
| --cb-veg | #18864B | — |
| --cb-nonveg | #A8281D | — |

Dark mode via `prefers-color-scheme` plus a manual toggle. All text/background pairs ≥ 4.5:1.

## Typography
- Display/headings: **Fraunces** (600) — warm, editorial, memorable
- UI/body: **Inter** (400/500/600)
- Numbers (prices, nutrition): Inter with `font-variant-numeric: tabular-nums`
- Scale: 12 / 14 / 16 / 20 / 24 / 32. Body 16, min tap target 44px.

## Spacing & shape
4px base grid. Radius: 16 (cards), 999 (chips/pills), 10 (inputs). Soft shadow only on raised surfaces: `0 8px 24px rgba(45,25,10,.10)`.

## Food imagery
Menu items and kitchens carry a seeded food photo (`image_url`) shown as a card header with a monogram fallback. Photos live in `frontend/public/food/` and are served locally so demos work offline.

## Core components (build once, reuse)
- `AppShell` (bottom tab bar on mobile: Home, Discover, Mess, Drops, More; top bar on desktop)
- `Card`, `Chip` (filter, diet), `DietDot` (veg/non-veg square-dot icon with accessible label)
- `PriceTag` (formats paise → ₹, tabular numerals)
- `NutritionRow` (calories / protein / carbs / fat + `SourceBadge`: "Provider data" or "Estimated")
- `RatingBadge` (Bayesian score, or "New" if < 3 reviews) and `RatingInput` (1–5 tap stars with labels)
- `ProgressTiers` (drop unlock progress with tier markers)
- `CalendarStrip` / `MessCalendar` (states: scheduled, skipped, paused, delivered)
- `SimulatedBadge` (small outlined pill: "Simulated") and `AiModeBadge` ("AI-assisted" / "Rule-based")
- `EmptyState`, `Skeleton`, `ErrorState` (every data view must implement all three + loading)
- `QRCard` (client-side QR, for drop collection)
- `Button`, `TextField`, `ConfirmSheet`, `ThemeToggle` (shared interaction pieces used by the rules above)
- `LinkButton` (router link styled as Button), `ProviderCard` (campus kitchen summary with rating, diet tags, price range and meal count), `MealCard` (menu item: price, diet, nutrition + source label)

## Interaction rules
- Every list has loading skeleton, empty state, error state with retry
- Destructive actions (skip, pause) show a confirm sheet stating the exact consequence ("Skip lunch on Tue: you'll get ₹X credit" / "…no credit, cutoff passed")
- Money changes always show before/after breakdown
- Motion: 150–220ms ease-out for sheets/progress; respect `prefers-reduced-motion`
- Inputs: visible labels, inline errors, no placeholder-only labels

## Content & tone
Plain, friendly, specific. No fake urgency, no dark patterns. Footer disclaimer from AGENTS.md on every page.

## Page inventory
Onboarding (3 steps) · Home · Discover (providers) · Provider detail (meals, reviews, summary) · Plan builder · My Mess (calendar) · Drops list · Drop detail · Review composer · FitFuel · Ops dashboard (`/ops`, desktop-first)
