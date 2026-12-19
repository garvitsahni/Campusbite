# PHASE 4 PLAN — frontend foundation

Scope: design tokens, fonts, typed API client, formatters, routing and the core component library. No student screens yet (Phase 5); every page in the inventory is a route stub.

## Stack additions (pinned)

| Package | Version | Why |
|---|---|---|
| `@fontsource/inter` | 5.3.2 | Inter 400/500/600, self-hosted (latin subset) |
| `@fontsource/fraunces` | 5.3.2 | Fraunces 600 display face, self-hosted (latin subset) |
| `qrcode` | 1.5.4 | Client-side QR for drop collection |
| `@types/qrcode` | 1.5.6 | Types for the QR library |
| `playwright-core` | 1.66.1 | Dev-only 390px screenshot capture using the installed Chrome |

## Files

```
frontend/
  index.html                       pre-paint theme script, meta theme-color
  tailwind.config.js               token colours, Fraunces/Inter, radii, soft shadow, sheet/fade motion
  src/index.css                    --cb-* light/dark variables, base typography, focus-visible ring,
                                   .num tabular numerals, prefers-reduced-motion override
  src/main.tsx                     font imports, ThemeProvider, QueryClientProvider, BrowserRouter
  src/App.tsx                      route table for the Page inventory + /styleguide
  src/lib/api.ts                   hand-written typed client for ARCHITECTURE.md §4
  src/lib/format.ts                paise → ₹, bps, protein/₹, campus-time dates, calendar helpers
  src/lib/calendar.ts              meal status/slot labels + literal tone classes
  src/lib/theme.ts                 theme context types/hook
  src/lib/cx.ts                    tiny className joiner
  src/components/AppShell.tsx      header, desktop nav, mobile bottom tabs, footer disclaimer, skip link
  src/components/ThemeProvider.tsx system/light/dark preference + localStorage persistence
  src/components/ThemeToggle.tsx   Auto → Light → Dark cycle button
  src/components/Button.tsx        primary/secondary/ghost/danger × sm/md/lg, loading, full width
  src/components/Card.tsx          rounded surface, optional padding/shadow
  src/components/Chip.tsx          static tag, filter chip (aria-pressed), diet dot chip
  src/components/DietDot.tsx       veg/egg/non-veg square-dot icon with accessible label
  src/components/PriceTag.tsx      paise → ₹ with tabular numerals
  src/components/SourceBadge.tsx   "Provider data" / "Estimated"
  src/components/NutritionRow.tsx  calories/protein/carbs/fat + source label; null protein = —
  src/components/RatingBadge.tsx   Bayesian score or "New" (< 3 reviews)
  src/components/RatingInput.tsx   1–5 tap stars, labels, radiogroup keyboard support, error/disabled
  src/components/ProgressTiers.tsx drop tier progress bar + markers + next-tier callout
  src/components/CalendarStrip.tsx compact 7-day strip with a dot per meal state
  src/components/MessCalendar.tsx  term calendar + selected-day meal list + skip hook
  src/components/SimulatedBadge.tsx outlined "Simulated" pill
  src/components/AiModeBadge.tsx   "AI-assisted" / "Rule-based"
  src/components/Skeleton.tsx      pulse placeholder (motion disabled under reduced motion)
  src/components/EmptyState.tsx    title, description, optional action/icon
  src/components/ErrorState.tsx    role=alert, code, retry action
  src/components/TextField.tsx     visible label, hint, inline error, aria-invalid/describedby
  src/components/ConfirmSheet.tsx  portal bottom sheet, focus trap, Escape/backdrop close, focus restore
  src/components/QRCard.tsx        client-side QR on a white tile (scans in dark mode)
  src/pages/Stubs.tsx              stubs for every screen in the inventory + More + 404
  src/pages/StyleguidePage.tsx     temporary /styleguide review page (all components/states)
  scripts/capture.mjs              390px screenshots (playwright-core + installed Chrome)
docs/screens/*.png                 captured evidence
```

## Component props

| Component | Props |
|---|---|
| `AppShell` | `children?`, `hideNavigation?`, `className?` |
| `ThemeProvider` | `children` |
| `ThemeToggle` | `showLabel?`, `className?` |
| `Button` | `variant?` primary/secondary/ghost/danger, `size?` sm/md/lg, `fullWidth?`, `loading?`, native button props |
| `Card` | `children`, `padded?`, `raised?`, native div props |
| `Chip` | `children`, `selected?`, `onClick?`, `disabled?`, `tone?` neutral/veg/nonveg/egg, `className?` |
| `DietDot` | `diet` veg/egg/nonveg, `withLabel?`, `size?` sm/md, `className?` |
| `PriceTag` | `paise`, `size?` sm/md/lg, `muted?`, `strikeThrough?`, `showDecimals?`, `className?` |
| `SourceBadge` | `source` provider/estimate, `className?` |
| `NutritionRow` | `calories`, `proteinG` (null = unknown), `carbsG`, `fatG`, `source`, `className?` |
| `RatingBadge` | `rating` (`Rating | null`), `size?` sm/md, `showCount?`, `className?` |
| `RatingInput` | `label`, `value` (0–5), `onChange`, `labels?` (5 strings), `hint?`, `error?`, `disabled?`, `required?`, `name?`, `className?` |
| `ProgressTiers` | `participantsCount`, `tiers` (`Tier[]`), `progress` (`DropProgress`), `className?` |
| `CalendarStrip` | `days` (`{ date, entries: { slot, status }[] }[]`), `selectedDate?`, `onSelectDate?`, `ariaLabel?`, `className?` |
| `MessCalendar` | `entries` (`{ id, date, slot, mealName, status, creditPaise?, canSkip? }[]`), `title?`, `selectedDate?`, `onSelectDate?`, `onSkip?`, `emptyMessage?`, `className?` |
| `SimulatedBadge` | `label?`, `className?` |
| `AiModeBadge` | `mode` ai_assisted/rule_based, `className?` |
| `Skeleton` | `className?`, `rounded?` sm/md/card/full |
| `EmptyState` | `title`, `description?`, `action?`, `icon?`, `className?` |
| `ErrorState` | `title?`, `message?`, `code?`, `onRetry?`, `retryLabel?`, `className?` |
| `TextField` | `label`, `value`, `onChange(value)`, `id?`, `error?`, `hint?`, `suffix?`, native input props |
| `ConfirmSheet` | `open`, `title`, `description`, `breakdown?` (`{ label, value, tone? }[]`), `confirmLabel?`, `cancelLabel?`, `destructive?`, `loading?`, `onConfirm`, `onCancel`, `className?` |
| `QRCard` | `value`, `title?`, `subtitle?`, `caption?`, `size?`, `className?` |

## Routes

| Path | Page | Real content |
|---|---|---|
| `/onboarding` | Onboarding (3 steps) | Phase 5.1 |
| `/` | Home | Phase 5.1 |
| `/discover` | Discover | Phase 5.1 |
| `/providers/:providerId` | Provider detail | Phase 5.4 |
| `/mess/plan` | Plan builder | Phase 5.2 |
| `/mess` | My Mess calendar | Phase 5.2 |
| `/drops` | Drops list | Phase 5.3 |
| `/drops/:dropId` | Drop detail | Phase 5.3 |
| `/reviews/new` | Review composer | Phase 5.4 |
| `/fitfuel` | FitFuel | Phase 5.5 |
| `/ops` | Ops dashboard | Phase 7 |
| `/more` | More (links + theme) | Phase 4 |
| `/styleguide` | Component review page (temporary) | Phase 4; remove in Phase 8 |
| `*` | Not found | Phase 4 |

## API client coverage

`src/lib/api.ts` has one typed function per ARCHITECTURE §4 row: campuses, verify-email, students, providers/detail, meals, subscription quote/create/me/pause, skip, drops list/detail/create/join/advance, reviews create/list, FitFuel, `/ai/*` and `/ops/metrics` placeholders for Phases 6–7. The transport sends the opaque bearer token from `localStorage` (`Authorization: Bearer …`), parses the `{ error: { code, message } }` envelope into `ApiError`, and throws `NETWORK_ERROR` when the backend is unreachable.

## Decisions

- **Tokens are copied exactly from DESIGN_SYSTEM.md** (no hard-coded colours in components). Colours are exposed as `--cb-*-rgb` triplets so Tailwind opacity modifiers work.
- **Text contrast:** labels use `text-text`/`text-muted` rather than small coloured text; colour is carried by dots, borders and tints. The documented pair white-on-`--cb-primary` is 3.05:1 in light mode, so a palette contrast audit is recorded as a tracked deferral instead of silently changing the tokens.
- **Money** stays in integer paise everywhere; only `lib/format.ts` renders ₹.
- **API timestamps** are naive UTC; `parseApiDate` appends `Z`. Date-only strings (`YYYY-MM-DD`) are pinned to UTC midnight so campus-time formatting keeps the calendar day.
- **Theme** defaults to `prefers-color-scheme`; a manual Auto/Light/Dark choice is saved under `cb-theme`, and `index.html` applies it before first paint to avoid a flash.
- **QR** is generated in the browser with `qrcode` on a white tile, so it stays scannable in dark mode.
- **ConfirmSheet** is the destructive-action pattern required by DESIGN_SYSTEM.md; pages supply the exact consequence text and any before/after money breakdown.
- **Screenshots** use the locally installed Chrome through `playwright-core` (no browser download), captured at 390×844 CSS px.

## Exit checks

- `npm run build` (tsc + vite) and `npm run lint` pass.
- `/styleguide` renders every component in every state at 390px in light and dark.
- Screenshots saved in `docs/screens/` and listed in the phase reply.
- Commit `phase-4: frontend foundation`.
