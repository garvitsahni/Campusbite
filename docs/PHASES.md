# PHASES — execution plan with exit gates

Each phase ends with a git commit `phase-N: ...` and pasted raw output of the exit-gate commands. Do not start phase N+1 until the gate for N passes.

| Phase | Goal | Exit gate |
|---|---|---|
| 0 | Scaffold repo, tooling, config, health check | `pytest -q` (1 smoke test) passes; `npm run build` passes; `GET /api/health` returns 200 |
| 1 | DB models, migrations-free create_all, seed script | `python -m app.seed` runs twice idempotently; seed integrity test passes |
| 2 | All six engines + unit tests | `pytest tests/engines -q` all green, ≥ 90% line coverage on engines/ |
| 3 | Services + API routers + API tests | `pytest -q` green; curl transcript for 8 key endpoints pasted |
| 4 | Frontend shell, design system, routing, API client | `npm run build`/`lint` pass; screenshots of Home, Discover at 390px |
| 5 | Student screens: Onboarding, Discover, Virtual Mess, Drops, Food Pulse, FitFuel | Walk the demo script steps 1–6 manually; paste checklist with evidence |
| 6 | AI layer with fallbacks | Tests for both modes (key unset / mocked key) pass; screenshots with "Rule-based" label |
| 7 | Ops dashboard with Recharts | Metrics-equals-SQL test passes; screenshot |
| 8 | Polish, README, demo script rehearsal, bug bash | Full `docs/DEMO_SCRIPT.md` runs end-to-end without error from a freshly seeded DB; README quickstart verified on a clean clone |
| 9 | Stale-session self-heal + single-meal cart and simulated ordering | `pytest -q`, `npm run build`, `npm run lint` pass; cart/order engine + API tests; screenshots and simulated checkout verified |
| 10 | Public landing page with 3D hero, refreshed food imagery, layout-fit audit and email-free demo entry | `pytest -q`, `npm run build`, `npm run lint` pass; layout audit 0 issues at 320–1440px; landing/onboarding screenshots captured |
| 11 | Full-width frame layout and landing page link (committed as `phase-11`; seeded food photo refresh followed in `c3eaebd` with local 800×600 files + `CREDITS.md`) | Build/lint pass; main pushed |
| 12 | Swiggy MCP adapter backend (8 real Food tool names/args) + local Stub from seed data + MCP activity log/API + tests | `pytest -q`, `npm run build`, `npm run lint` pass; adapter/activity tests pass |
| 13 | Campus Drops hero journey: start drop via adapter search/menu, host/share link+QR, shared cart, split/host bill, cap warning, simulated order tracking, QR pickup | Build/lint and backend tests pass; create → join → bill → tracking API tests |
| 14 | MCP activity drawer on Drops screens (tool, args, result, time, `Stub` label) | Build/lint pass; drawer verified at 390px |
| 15 | AI group assistant (free text → strict filters → adapter meal suggestions, deterministic fallback) | Engine + fallback + API tests pass; key-unset rule-based mode verified |
| 16 | Pilot metrics on `/ops`: orders/drop, fill rate, delivery fee saved/student, repeat participation, formulas + `Simulated` label | Metrics-equals-SQL tests pass; build/lint pass |
| 17 | Demo polish at 390px: Home Start a Drop CTA, Drops loading/empty/error states, one-command demo reset | Build/lint pass; test suite passes; reset command verified |
| 18 | 3-minute Drops-led `docs/DEMO_SCRIPT.md` update | Docs updated; final `pytest -q`, build, lint pasted |
| 19 | Live Swiggy MCP client behind the adapter (PRD F16): `SWIGGY_MCP_MODE=stub\|live` default `stub`, official MCP Python SDK over Streamable HTTP, OAuth 2.1 + PKCE with `http://localhost` redirect and git-ignored token file, live allowlist (`get_addresses`, `search_restaurants`, `search_menu`, `get_restaurant_menu`, `update_food_cart`, `get_food_cart`) with `place_food_order` hard-blocked, normalisation into existing schemas in integer paise, deterministic engines unchanged, Stub fallback + visible notice on auth/network failure, `Live: Swiggy MCP`/`Stub` badge + activity drawer, mocked-MCP tests, README setup | `pytest -q`, `npm run build`, `npm run lint` pass; live-client/allowlist/normalisation/fallback mocked tests pass; no live network calls in CI |

## Tracked deferrals (agents: add here instead of leaving TODOs in code)
- [ ] Playwright smoke test (nice to have)
- [ ] Postgres run-through (only claim compatibility after a real run)
- [ ] Palette contrast audit: light-mode white on `--cb-primary` is 3.05:1 and small `--cb-success` / `--cb-warning` text on light surfaces is ~4.2:1. Tokens are used exactly as specified in DESIGN_SYSTEM.md; revisit with the design owner before claiming full AA on those pairs.
