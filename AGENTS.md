# AGENTS.md — CampusBite 2.0 (concept prototype)

You are building a **demo-grade prototype** of CampusBite, a student food ecosystem concept for the Swiggy Food for Thought challenge. Read this file fully before every task. Then read the docs named in the task prompt.

## Source-of-truth docs (read in this order when relevant)
1. `docs/PRD.md` — what to build, scope, acceptance criteria
2. `docs/ARCHITECTURE.md` — stack, folders, data model, API contract, business rules
3. `docs/PHASES.md` — phase order and exit gates
4. `docs/DESIGN_SYSTEM.md` — tokens, components, UI rules
5. `docs/SEED_DATA_SPEC.md` — demo data
6. `docs/DEMO_SCRIPT.md` — the flow the demo must support

If docs conflict with a task prompt, stop and ask. Never silently choose.

## Non-negotiable architecture principle
**Deterministic engines own every verdict that touches money, eligibility or safety.** The LLM may only: summarize reviews, explain a recommendation, and parse free-text preferences into structured filters. The LLM must NEVER:
- compute prices, discounts, refunds or totals
- decide whether a review is verified/eligible
- decide whether a group-drop discount is unlocked
- state nutrition values (it may only repeat values from the database, with their source label)
Every LLM feature must have a deterministic fallback so the demo works with no API key and no internet.

## Stack (do not substitute without asking)
- Backend: Python 3.11+, FastAPI, SQLAlchemy 2.x, Pydantic v2, SQLite for the prototype (schema must stay PostgreSQL-compatible: no SQLite-only features), pytest
- Frontend: React + Vite + TypeScript, Tailwind CSS, React Router, TanStack Query, Recharts
- LLM: Gemini API via a single adapter `backend/app/ai/client.py`; read key from `GEMINI_API_KEY`; absent key → fallback path
- No auth provider in the prototype: mock student login, simulated college-email verification

## Working rules (follow exactly)
1. **Reproduce before fix.** For any bug: write or run a command that reproduces it, show the raw output, then fix, then show the raw output again.
2. **Raw terminal output over summaries.** After running tests, linters, builds or servers, paste the actual command output in your reply. Do not paraphrase it as "all tests pass".
3. **Git checkpoints.** Commit at the end of each task with message `phase-N: <what>`. Never commit with failing tests. Never rewrite history.
4. **One phase at a time.** Do not start work from a later phase. Do not add features not in `docs/PRD.md`.
5. **Tests first for engines.** Any file in `backend/app/engines/` needs pytest unit tests covering the rules in `docs/ARCHITECTURE.md` section 5 before it is wired to an API route.
6. **No invented facts in UI.** No fake ratings, fake nutrition or fake quotes outside seed data. Anything simulated (payments, delivery tracking, Swiggy integration) shows a visible "Simulated" badge.
7. **Money in integer paise** in the database and API (`price_paise`). Format to ₹ only in the UI layer.
8. **Config over constants.** Business thresholds live in `backend/app/config.py`, not inline.
9. **Small diffs.** Prefer changing existing files over creating parallel ones. Never leave dead code or TODOs without a matching entry in `docs/PHASES.md`.
10. **Ask when blocked.** If a requirement is ambiguous, list the options and ask. Do not guess.

## Definition of done for any task
- Code runs; `pytest` passes; `npm run build` and `npm run lint` pass (when frontend touched)
- Raw output of those commands pasted in the reply
- Acceptance criteria for the task checked off one by one, each with evidence (command, curl, or screenshot path)
- Changes committed

## Branding and legal
This is an unofficial student concept. Do not copy Swiggy logos or proprietary assets. Use the text wordmark "CampusBite" with the design-system colors. Footer on every page: "Concept prototype for the Swiggy Food for Thought challenge. Not affiliated with or endorsed by Swiggy."

## Commands
- Backend: `cd backend && uvicorn app.main:app --reload` · tests: `pytest -q`
- Seed: `python -m app.seed`
- Frontend: `cd frontend && npm run dev` · `npm run build` · `npm run lint`
