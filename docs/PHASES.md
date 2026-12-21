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

## Tracked deferrals (agents: add here instead of leaving TODOs in code)
- [ ] Playwright smoke test (nice to have)
- [ ] Postgres run-through (only claim compatibility after a real run)
- [ ] Palette contrast audit: light-mode white on `--cb-primary` is 3.05:1 and small `--cb-success` / `--cb-warning` text on light surfaces is ~4.2:1. Tokens are used exactly as specified in DESIGN_SYSTEM.md; revisit with the design owner before claiming full AA on those pairs.
