# PROMPTS.md — OpenCode execution prompts for CampusBite 2.0

## Setup (once)
```bash
mkdir campusbite && cd campusbite && git init
# copy AGENTS.md and docs/ from this pack into the repo root, then:
git add . && git commit -m "docs: initial planning pack"
opencode
```
- Do NOT run `/init` (it would overwrite the guardrails in AGENTS.md).
- Use **Plan** mode (Tab to toggle) for the "Plan first" prompt of each phase, then switch to **Build** for the execute prompt.
- Reference files with `@docs/PRD.md` style mentions so they are loaded into context.
- One phase per session. Start a fresh session per phase, so context stays clean; AGENTS.md reloads automatically.
- After each phase, run the exit-gate commands yourself in a separate terminal. Do not trust the agent's summary.

---

## PHASE 0 — Scaffold

**0a. Plan first (Plan mode)**
```
Read @AGENTS.md, @docs/PRD.md, @docs/ARCHITECTURE.md and @docs/PHASES.md.
We are starting Phase 0 only. Produce a step-by-step plan to scaffold the repo exactly as the layout in ARCHITECTURE.md section 2 describes: FastAPI backend skeleton with /api/health, pytest smoke test, config.py with every threshold named in ARCHITECTURE.md section 5, and a Vite React TypeScript frontend with Tailwind, React Router, TanStack Query and Recharts installed. List every file you will create and every command you will run. Do not write code yet. Flag any ambiguity or conflict between docs.
```

**0b. Execute (Build mode)**
```
Execute the Phase 0 plan. Constraints: follow AGENTS.md working rules strictly. Pin dependency versions in requirements.txt and package.json. Add a root README.md stub with run commands. When done, run: `cd backend && pytest -q`, `cd frontend && npm run build && npm run lint`, and start the backend and `curl -i localhost:8000/api/health`. Paste the RAW output of each command. Then commit as `phase-0: scaffold`. Check the Phase 0 exit gate in docs/PHASES.md and report each item with evidence.
```

---

## PHASE 1 — Models and seed

**1a. Plan**
```
Read @AGENTS.md, @docs/ARCHITECTURE.md (sections 3 and 4) and @docs/SEED_DATA_SPEC.md. We are on Phase 1 only. Plan the SQLAlchemy 2.x models (all money in integer paise, Postgres-compatible types only), db.py session handling, and an idempotent deterministic seed script (random seed 42). Show me the table list with columns and constraints, and the seed generation approach for the 30-day history. Do not write code yet. Point out any entity in the seed spec that has no matching model.
```

**1b. Execute**
```
Implement the Phase 1 plan. Requirements: all models per ARCHITECTURE.md section 3; seed per SEED_DATA_SPEC.md including the exact demo-student scenarios for "Aarav"; `python -m app.seed` must be safe to run twice. Write tests/test_seed_integrity.py implementing every check in the "Integrity test" section of the seed spec, including identical row counts after running the seed twice. Run the seed twice and `pytest -q` and paste raw output. Print the row count per table after seeding. Commit as `phase-1: models and seed`.
```

---

## PHASE 2 — Deterministic engines (most important phase)

**2a. Plan**
```
Read @AGENTS.md and @docs/ARCHITECTURE.md section 5. Phase 2 only: the six pure engines in backend/app/engines (pricing, subscription, drops, reviews, fitfuel, rank). For EACH rule in section 5, write the test case list first (inputs → expected outputs, including every boundary case I listed) as a table. Define the input/output dataclasses. Engines must not import FastAPI, SQLAlchemy, or ai/. Do not write implementation code yet. Show me the test tables and ask about anything ambiguous.
```

**2b. Tests first**
```
Write the pytest files for all engines exactly per the approved test tables, with parametrised cases. Run them and paste the raw output showing them FAILING for the right reason (not import errors). Commit nothing yet.
```

**2c. Implement**
```
Now implement the engines until all tests pass. Do not edit tests to make them pass; if you think a test is wrong, stop and explain why. Config values must come from backend/app/config.py. Run `pytest tests/engines -q --cov=app/engines --cov-report=term-missing` and paste raw output. Coverage on engines must be at least 90%. Commit as `phase-2: engines`.
```

---

## PHASE 3 — Services and API

```
Read @AGENTS.md, @docs/ARCHITECTURE.md (sections 4–5) and @docs/PHASES.md. Phase 3 only. Implement services and routers for every endpoint in the API contract EXCEPT /ai/* and /ops/* (later phases). Routers stay thin: validate with Pydantic, call a service, which loads data, calls an engine, persists. Engines make all decisions; never reimplement rules in routers or services. Use the error envelope from section 4 with the codes REVIEW_NOT_ELIGIBLE, PAUSE_LIMIT_EXCEEDED, DROP_CLOSED, SKIP_PAST_MEAL, EMAIL_DOMAIN_MISMATCH. Add API tests for each router: one happy path and the key rejection. Then start the server, seed, and run a curl transcript covering: verify-email (fail + pass), subscription quote + create, skip before and after cutoff, join drop that unlocks tier 2, eligible and ineligible review, review with the word "insect", fitfuel ranking. Paste the raw curl output and `pytest -q` output. Commit as `phase-3: api`.
```

---

## PHASE 4 — Frontend shell and design system

**4a. Plan (use Google Stitch mockups if you made them: attach screenshots)**
```
Read @AGENTS.md, @docs/DESIGN_SYSTEM.md and @docs/PRD.md. Phase 4 only. Plan the frontend foundation: Tailwind theme from the tokens (light and dark), fonts (Fraunces, Inter), the typed API client in src/lib/api.ts generated by hand from the contract in ARCHITECTURE.md section 4, formatters (paise → ₹), routing for all pages in the Page inventory (stubs allowed), AppShell with bottom tab bar at mobile width, and all core components listed in the design system with their props. Do not build screens yet. List the files and component props.
```

**4b. Execute**
```
Implement the Phase 4 plan. Build every core component from DESIGN_SYSTEM.md including loading, empty and error states. Create a temporary `/styleguide` route that renders every component in every state at 390px so it can be reviewed. Respect prefers-reduced-motion and keyboard focus rings. Run `npm run build` and `npm run lint` and paste raw output. Take screenshots of /styleguide in light and dark mode at 390px width using Playwright or an equivalent headless tool, save in docs/screens/, and list the paths. Commit as `phase-4: frontend foundation`.
```

---

## PHASE 5 — Student screens (run each prompt separately, commit between)

**5.1 Onboarding + Home + Discover**
```
Read @AGENTS.md, @docs/PRD.md (F1, F2) and @docs/DESIGN_SYSTEM.md. Implement Onboarding (3 steps, inline validation, the rejected-email message from the demo script) , Home (campus-specific recommended meals using the deterministic ranking endpoint) and Discover with provider list, filters (diet, max price, min protein) and provider detail. Use only the real API; no mock data in components. Every data view must have loading, empty and error states. Verify at 390px and 1280px with screenshots in docs/screens/. Paste `npm run build` and `npm run lint` output. Commit `phase-5.1: onboarding discover`.
```

**5.2 Virtual Mess**
```
Read @docs/PRD.md F3 and @docs/ARCHITECTURE.md 5.1. Implement the Plan Builder (slot → provider/meal, weekdays, start date, term), live quote via POST /subscriptions/quote with a clear gross/discount/net breakdown, creation, and My Mess calendar with scheduled/skipped/paused/delivered states. Skip and pause use a confirm sheet that states the exact credit consequence BEFORE confirming, using values returned by the backend (do not compute credits in the frontend). Show wallet credit. Verify skip before and after cutoff using the seeded demo student; paste screenshots and the network responses. Commit `phase-5.2: virtual mess`.
```

**5.3 Campus Drops**
```
Read @docs/PRD.md F5 and @docs/ARCHITECTURE.md 5.3. Implement Drops list, Drop detail with ProgressTiers ("1 more student unlocks ₹20 off"), join flow with item selection, QRCard for collection (generated client-side, SimulatedBadge on delivery status), and an admin-only "advance status" button visible only on /ops. Joining a closed drop must show the DROP_CLOSED message. All tier and fee values come from the API. Demonstrate the seeded Drop B tier unlock with before/after screenshots. Commit `phase-5.3: drops`.
```

**5.4 Food Pulse (reviews)**
```
Read @docs/PRD.md F4 and @docs/ARCHITECTURE.md 5.2. Implement the Review composer (taste/portion/value ratings + text), provider review list (published only), RatingBadge ("New" under 3 reviews). Show the three outcomes with clear UI: published; refused as not eligible (REVIEW_NOT_ELIGIBLE with explanation); held for safety ("Sent to the food-safety reporting channel", never shown publicly). Demonstrate all three using the demo student and paste the API responses and screenshots. Commit `phase-5.4: food pulse`.
```

**5.5 FitFuel**
```
Read @docs/PRD.md F6 and @docs/ARCHITECTURE.md 5.4. Implement the FitFuel page: filters, "Exclude estimates" toggle, quick chips ("Best protein under ₹100"), ranked list showing protein-per-rupee and SourceBadge on every nutrition number. Meals with null protein show no ratio. Natural-language search box is wired in Phase 6, so render it disabled with "Coming in the AI phase" for now. Verify the ranking against the unit-test fixture values. Commit `phase-5.5: fitfuel`.
```

---

## PHASE 6 — AI layer with fallbacks

```
Read @AGENTS.md (especially the architecture principle), @docs/ARCHITECTURE.md section 6 and @docs/PRD.md F8. Phase 6 only. Implement ai/client.py (Gemini adapter, 5s timeout, returns None on any failure, never logs the key), the three features (review summary, recommendation explanation, NL search → SearchFilters), and deterministic fallbacks for each. Prompts must pass only DB facts as JSON and instruct the model to use only those facts. NL search output must be validated against a strict Pydantic schema; on invalid output use the fallback parser. Every response carries mode: ai_assisted | rule_based, displayed with AiModeBadge. Write tests with the client mocked: (1) key unset, (2) client returns valid JSON, (3) client returns garbage, (4) client times out. Then enable the NL search box on FitFuel. Paste raw pytest output and one example response of each feature in both modes. Commit `phase-6: ai layer`.
```

---

## PHASE 7 — Ops dashboard

```
Read @docs/PRD.md F7 and @docs/ARCHITECTURE.md. Implement GET /ops/metrics (orders/day, subscription utilization %, skip rate, average Bayesian rating per provider, drop fill rate, held-for-safety review count) and the /ops page with Recharts, desktop-first. Write a test proving each metric equals an independent SQL aggregate over the seeded data. Add the moderation list showing held reviews and an "advance drop status" control. Screenshot at 1280px. Commit `phase-7: ops`.
```

---

## PHASE 8 — Polish and demo rehearsal

```
Read @docs/DEMO_SCRIPT.md. Phase 8: from a clean clone state (delete the DB, reseed), run the demo script step by step using Playwright and record pass/fail per step with evidence. Fix every failure by reproducing first (AGENTS.md rule 1). Then: write the final README.md (what it is, quickstart in under 10 commands, screenshot gallery, architecture diagram in mermaid, the "deterministic engines vs LLM" principle, known limitations and what is simulated), remove the /styleguide route from production nav, verify the footer disclaimer on every page, and run the full test suites and builds. Paste all raw outputs. Commit `phase-8: polish`.
```

---

## UTILITY PROMPTS

**Bug (reproduce-before-fix)**
```
Bug: <describe>. Follow AGENTS.md rule 1. First write a failing test or command that reproduces it and paste the raw output. Do not change any code until I have seen the reproduction. Then fix, rerun, and paste raw output. Explain the root cause in two sentences.
```

**Verify the agent's claims**
```
You said <claim>. Do not summarise. Run the exact commands that prove it now and paste the raw output. If any part cannot be proven, say which.
```

**Drift check (run before each commit)**
```
Compare `git diff --staged` against @docs/PRD.md and @docs/PHASES.md. List any change that is outside the current phase, any rule duplicated outside engines/, any LLM output that influences money, eligibility or safety, and any hard-coded threshold. Fix or justify each.
```

**Context reset (start of a new session mid-phase)**
```
Read @AGENTS.md and @docs/PHASES.md. Run `git log --oneline -10` and `git status`. Tell me which phase we are in, what is done with evidence, and what the next smallest step is. Do not change anything yet.
```

**Design review**
```
Open the running app at 390px and 1280px. Audit every page against @docs/DESIGN_SYSTEM.md: tokens used (no hard-coded colors), tap targets ≥ 44px, contrast, loading/empty/error states, focus rings, missing SimulatedBadge or AiModeBadge. Produce a table of violations with file:line and fix them.
```
