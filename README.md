# CampusBite 2.0 — concept prototype

A student food ecosystem concept for the Swiggy Food for Thought challenge:
virtual-mess subscriptions, verified student reviews, coordinated campus drops
and protein-per-rupee discovery in one app.

> Concept prototype for the Swiggy Food for Thought challenge. Not affiliated with or endorsed by Swiggy.

Status: **Phase 0 — scaffold**. See `docs/PHASES.md` for what comes next.

## Quickstart

Backend (Python 3.11):

```bash
cd backend
py -3.11 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --reload   # http://localhost:8000
.venv\Scripts\python -m pytest -q
```

Frontend (Node 20+):

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
npm run build
npm run lint
```

Health check: `GET http://localhost:8000/api/health` -> `{"status":"ok"}`.

## Docs

Source of truth lives in `docs/`: `PRD.md`, `ARCHITECTURE.md`, `PHASES.md`,
`DESIGN_SYSTEM.md`, `SEED_DATA_SPEC.md`, `DEMO_SCRIPT.md`. `AGENTS.md` holds
the working rules.
