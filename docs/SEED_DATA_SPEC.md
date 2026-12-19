# SEED DATA SPEC

Goal: realistic, clearly fictional data so every screen is non-empty and every business rule can be demonstrated. `python -m app.seed` must be idempotent (drop/recreate or upsert by natural key) and deterministic (fixed random seed = 42).

## Campuses (3)
1. Dronacharya College of Engineering — Gurugram — domain `dronacharya.edu.example`
2. Demo Institute of Technology — Pune — `dit.edu.example`
3. Sample University — Delhi — `sampleuni.edu.example`
(Use `.example` domains so nothing real is implied. Campus 1 is the primary demo campus with the richest data.)

## Providers
- Campus 1: 8 providers (2 mess-style tiffin services, 3 cloud kitchens, 2 restaurants, 1 healthy-bowl kitchen)
- Campus 2 and 3: 4 providers each; 2 providers shared across campuses
- Names obviously fictional (e.g. "Maa Ka Tiffin Co.", "ProteinPot Kitchen")

## Meals
- 10–14 meals per provider across breakfast/lunch/dinner/snack
- Price range ₹40–₹220 (store paise). At least 12 meals ≤ ₹100 with protein ≥ 20 g (so FitFuel has interesting results)
- Mix veg 60% / egg 10% / non-veg 30%
- Nutrition: 70% `provider` source, 30% `estimate`; a few meals have null protein to test the "never show ratio" rule
- Include at least one clear "winner" and one "trap" for protein-per-rupee so the ranking story is visible in the demo

## Plans
7-day (500 bps), 28-day (1000 bps)

## Students (6 per campus 1; 2 for others)
- One designated **demo student**: "Aarav", campus 1, veg, ₹4,500/month budget, protein goal 90 g. Has: an active 28-day subscription, one skipped meal with credit, one delivered meal eligible for review (within 72h), one delivered meal NOT eligible (older than 72h), joined 1 open drop
- Others provide variety for reviews and drops

## Group drops (campus 1)
- Drop A: OPEN, 2 participants (demo: 1 more joiner unlocks tier 1)
- Drop B: OPEN, 5 participants (demo: 1 more joiner unlocks tier 2)
- Drop C: LOCKED, 4 participants
- Drop D: COLLECTED (history)

## Reviews
- ~120 published reviews across providers with varied sentiment and realistic short text (fictional)
- 3 reviews `held_for_safety` (with matching ReviewReport rows) to show the moderation queue on the ops page
- Ensure at least one provider has < 3 reviews (shows "New")

## History for ops dashboard
30 days of orders, meal instances (with skips), and drop fill rates generated deterministically; derive dashboard numbers purely from these rows.

## Integrity test (must exist)
- Every meal has a provider; every provider serves ≥ 1 campus
- No negative prices; protein/calorie values within sane ranges
- Demo student scenarios above exist exactly as described
- Running seed twice yields identical row counts
