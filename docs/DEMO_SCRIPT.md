# DEMO SCRIPT — 3 minutes, Drops-led

The Campus Drops journey is the live spine of the 3-minute demo. Reviews, Mess, FitFuel and the roadmap stay reachable and are called out at the end; existing routes and features are unchanged.

## Before you start (20 seconds, off stage)

1. Backend and frontend running (`cd backend && uvicorn app.main:app --reload`, `cd frontend && npm run dev`).
2. From the repo root reset the demo data and browser state with one command:

   ```bash
   npm run demo:reset
   ```

   This re-runs the deterministic backend seed, then opens `http://localhost:5173/?reset=1`, which clears the local `cb_token`, `cb_student`, `cb_cart` and `cb-theme` keys. (Manual fallback: `cd backend && python -m app.seed`, then open `http://localhost:5173/?reset=1`.)
3. Show the browser at 390px width (phone frame or DevTools device toolbar) on `/`.

No API key or internet is required. Every AI feature falls back to deterministic rules (`Rule-based`) and the Swiggy Food MCP adapter uses its local `Stub`.

## The 3-minute run

| # | Time | Action on screen | What to say / point at | Proves |
|---|---|---|---|---|
| 1 | 0:00 | `/` landing → **Start the demo** → Dronacharya College is preselected → **Open CampusBite** | "No signup or verification codes — you land on Home as the seeded demo student, Aarav." Point at the prominent **Start a Drop** CTA. | Frictionless demo entry + F14 Home CTA |
| 2 | 0:15 | Tap **Start a Drop** (`/drops/new`). Section 1 shows the campus pickup point returned by `get_addresses`. In **2. Search kitchens**, type `tiffin` → **Search** (`search_restaurants`) → pick **Maa Ka Tiffin Co.** → menu preview loads from `get_restaurant_menu`. Keep the default collection window and cutoff, then tap **Start drop**. | "The drop is created as host through the adapter's real Swiggy Food tool contracts — `get_addresses`, `search_restaurants`, `get_restaurant_menu` — served by the local Stub." | F11 start drop through the MCP adapter |
| 3 | 0:40 | On the new host drop page, point at **Hosted by Aarav Sharma** / **You're hosting**, **Copy join link**, the **Invite friends** QR card, **Shared cart**, **Host review** and **Host controls**. Open **MCP activity**, show the recorded `get_addresses`, `search_restaurants` and `get_restaurant_menu` calls with arguments, short result, duration and the **Stub** label; close the drawer. Tap **Copy join link**. | "Friends join by the copied link or by scanning this QR. Every adapter call is logged here with tool name, arguments, result and time." | F10 activity drawer + F11 share link/QR |
| 4 | 0:55 | Go to **Drops** → **Drop B** (Spice Route Cloud Kitchen — 5 students joined, one away from the next tier). Scroll to **Join this drop**, tap `+` on any meal, then **Review join**. In the confirm sheet point at the unlocked group discount (₹20 off), delivery fee share and "Students after join"; tap **Join drop**. | "This is a friend opening the shared link: the 6th student unlocks tier 2, so every participant's bill gets ₹20 off. The engine — not the browser — priced the preview." | F11 friend join + shared cart + tier unlock |
| 5 | 1:20 | After the success banner: point at **Shared cart** (every participant's items and the shared total), **Host review** (per-student split lines with subtotal, discount, delivery share and payable), **Track this drop** coming from `track_food_order` with **Simulated** badges, and the **Drop collection pass** QR card. Mention **Host controls** on the newly created drop advances its simulated lifecycle (lock → ready → collected). | "One shared cart, one host-reviewed bill and a per-person split. Delivery and tracking are simulated; the pickup QR pass is generated on the device and is not a real payment or delivery credential." | F11 host bill/split + simulated tracking + QR pickup |
| 6 | 1:40 | Open the drop you created in step 2 from **Drops** (still joinable as host). In **Join this drop**, find the **Group assistant** card and tap the example **4 of us, 2 veg, under 150 each** → **Suggest meals**. Point at the mode badge (`Rule-based` with no API key, `AI-assisted` when a valid key parses the text), the parsed filter chips, suggested meals, totals and per-person share. Tap **Apply suggested quantities** and show the join form quantities fill in. Do not join. | "The model only turns free text into strict filters and explains the result. The deterministic engine picks meals and computes every paise; with no key the regex fallback works identically." | F12 AI group assistant + deterministic fallback |
| 7 | 2:15 | Open `/ops`. Point at the **Pilot metrics** card labelled **Simulated** and its four tiles: orders per drop, drop fill rate, delivery fee saved per student, repeat participation. Show each tile's formula and underlying counts, then the existing orders/day, subscription utilization, skip rate, provider ratings, moderation queue and **Group drop status** controls. | "Every number is a deterministic SQL aggregate over seeded rows, never hard-coded; the page shows each formula and its counts. Seeded baseline: 1.0 order per drop, 75.0% fill rate, ₹30 delivery fee saved per student, 83.3% repeat participation — figures shift as the live demo adds rows." | F13 pilot metrics with SQL-backed formulas |
| 8 | 2:40 | Optional 20-second reachability tour (mention or open one): provider page `/providers/1` + `/reviews/new` (eligible-only reviews, safety keywords held); `/mess` (skip cutoff credit rules); `/fitfuel` (protein-per-rupee + NL search); `/more` (roadmap: Smart Split, Budget Buddy, Dineout). | "Everything from the wider concept stays reachable; the new Drops journey is the hero flow." | Existing features + roadmap remain |
| 9 | 3:00 | Close on `/ops` or the Drops collection pass. | "Campus Drops turns one kitchen into a group order: start, share, unlock, split, track and collect — with deterministic money and a Stub adapter ready for live MCP." | Contest close |

## If things go sideways

- **No internet / API key:** everything still works; step 6 shows **Rule-based** and Drops shows **Stub** + **Simulated**. Say so proactively.
- **Running long:** keep steps 1–5 and 7; mention steps 6 and 8 in one line.
- **State looks off before the run:** run `npm run demo:reset` again (or `python -m app.seed` + open `/?reset=1`) to get the seeded dataset and a fresh browser state.
- **Do not** call a real order-placing MCP tool: the prototype never calls `place_food_order` and all payments, delivery and tracking are simulated.
