# PHASE 6 PLAN — AI layer with deterministic fallbacks

Scope: PRD F8 and ARCHITECTURE section 6. Three Gemini-assisted features — review summary, recommendation explanation and natural-language search → structured filters — each with a deterministic fallback so the demo works with no API key and no internet. The deterministic engines keep every money, eligibility, ranking and nutrition verdict.

## Backend decisions

- **Single adapter (`backend/app/ai/client.py`)**
  - `generate(prompt, schema?) -> str | None` calls the Gemini REST API with the existing `httpx` dependency (no new SDK): `POST https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent`.
  - Key is read from `GEMINI_API_KEY` and sent in the `x-goog-api-key` header (never in the URL, never logged). Model and timeout come from `GEMINI_MODEL` (default `gemini-2.0-flash`) and `GEMINI_TIMEOUT_SECONDS` (default `5.0`).
  - Missing key, blank prompt, timeout, HTTP/network error, malformed payload or blank text all return `None`; no HTTP call is made without a key.
  - When a JSON `schema` is supplied, the adapter appends the schema and sets `responseMimeType: application/json`.
- **Config additions (`backend/app/config.py`)**: `gemini_model`, `gemini_timeout_seconds`, `ai_review_text_limit=300`, `ai_max_review_facts=20`, `ai_protein_min_g=15`, `ai_high_protein_min_g=25`.
- **Deterministic fallbacks (`backend/app/ai/fallbacks.py`, pure functions)**
  - `summarize_reviews(facts)`: "No published reviews yet" for zero reviews; otherwise counts noun, overall average and taste/portion/value averages, then strongest aspect (praise count) and weakest aspect (concern count) from the facts only.
  - `explain_recommendation(facts)`: restates rank, candidate count, score, score components (value/protein/budget fit/rating) and provider Bayesian rating; notes "New" providers and missing protein instead of inventing values.
  - `describe_filters(filters)`: describes the parsed filters and the deterministic `protein_per_rupee` ordering.
  - `parse_search_filters(query)`: regex parser for "veg", "non veg", "egg", "under N"/"below N"/"₹N"/"N rupees"/"budget N" (rupees → integer paise), "N g protein"/"protein over N", "protein" → `AI_PROTEIN_MIN_G` (15 g), "high protein"/"protein-rich" → `AI_HIGH_PROTEIN_MIN_G` (25 g) and "N kcal/calories".
- **Strict NL search schema (`backend/app/schemas/ai.py`)**
  - `SearchFilters {diet: "veg"|"egg"|"nonveg"|null, max_price_paise: int|null, min_protein_g: int|null, max_calories: int|null}` with `extra="forbid"` and `strict=True`; ranges clamp via validation (`max_price_paise` ≤ 10,00,000; `min_protein_g` ≤ 500; `max_calories` ≤ 5000).
  - `AiSearchRequest {query (1–200 chars, non-blank), campus_id?}`.
  - `AiSearchOut {mode, filters, results, explanation, simulated: false}`, `AiSummaryOut {mode, provider_id, summary, review_count, simulated: false}`, `AiExplainOut {mode, meal_id, meal_name, reason, simulated: false}`.
- **Feature modules**
  - `ai/summarize.py`: prompt receives the facts JSON only (provider name/kind, published review count, averages, praise/concern counts, up to 20 truncated review snippets — no student names or emails); zero published reviews skips the model and returns the rule-based text.
  - `ai/explain.py`: prompt receives facts JSON built from the deterministic ranking; the model only explains, it cannot reorder or recompute.
  - `ai/nl_search.py`: model output parsed with `SearchFilters.model_validate_json`; `ValidationError`/`ValueError`/blank → regex fallback. Model never returns meal results.
- **Service + router**
  - `services/ai.py` builds facts from the DB (published reviews only; held reports excluded), calls the adapter and falls back on `None`; `search` applies parsed filters through `services.catalog.fitfuel(...)` with `sort="protein_per_rupee"` so ranking stays in the FitFuel engine.
  - `services/catalog.py`: extracted `campus_ranking()` from `recommendations()` (same candidates, normalisation and ordering) so `/ai/explain` explains the exact same deterministic ranking.
  - `routers/ai.py` registered in `main.py`: `POST /api/ai/search`, `GET /api/ai/summary/{provider_id}`, `GET /api/ai/explain?meal_id&campus_id?&diet?`.
  - Errors: unknown provider/meal/campus or meal outside the ranking set → 404; blank query or bad `diet`/missing `meal_id` → 422 `VALIDATION_ERROR`.

## Frontend decisions

- **Provider detail (`ProviderDetailPage.tsx`)**: new **Review summary** card above the published reviews list with `AiModeBadge`, loading skeleton, retryable `ErrorState`, and a note that only published reviews are used and held food-safety reports are excluded.
- **Home (`HomePage.tsx`)**: featured recommendation's outer link became a card with a **Why this meal?** toggle (`aria-expanded`, lazy `useQuery` to `GET /api/ai/explain` with `campus_id` and profile `diet`) inside a panel with `AiModeBadge`, the explanation and "Explains the deterministic ranking above; it cannot change the order." Title and "Open kitchen" remain links to the provider.
- **FitFuel (`FitFuelPage.tsx`)**
  - The disabled placeholder is replaced by a live natural-language search form (`TextField` + submit button). Submit posts `{query, campus_id}` to `POST /api/ai/search`; button shows "Parsing…" while pending; inline error via `TextField` (`role="alert"`).
  - On success the parsed filters populate the filter form (price paise → rupees only for display), a result card shows the quoted query, `AiModeBadge`, explanation, parsed-filter chips and **Clear search**, and the ranked list renders the API-returned `results`.
  - Any manual filter edit, quick pick, toggle or reset clears the NL result and returns to the deterministic `/api/fitfuel` query. Empty results show "No meals match this search".
- **API client (`frontend/src/lib/api.ts`)**: `AiSearchRequest` gained optional `campus_id`; `aiExplain(mealId, {campus_id, diet})` adds matching query params.

## Tests

- `backend/tests/test_ai.py` (18 tests):
  1. **Key unset**: adapter returns `None` without calling HTTP; all three endpoints return `rule_based`.
  2. **Client returns valid JSON/text**: search → `ai_assisted` with filters applied to deterministic results; summary/explain → `ai_assisted` returning the mocked text.
  3. **Client returns garbage**: six invalid filter payloads (non-JSON, invalid diet, wrong type, extra key, list, empty) all fall back to the regex parser with `mode="rule_based"`.
  4. **Client times out**: real adapter with key set and `httpx.post` raising `TimeoutException` → `generate` returns `None`, all three endpoints return `rule_based`; unit tests also cover missing key, valid Gemini payload, HTTP/network error, malformed payload, and confirm the key never appears in logs or URLs.
- Extra unit tests: fallback parser phrases, zero-review summary, strict `SearchFilters`, prompt privacy (no emails/names; facts JSON only), error cases (404/422).
- Full suite: `232 passed`.

## Verification

- `pytest -q`: `232 passed, 1 warning in 16.80s`.
- `npm run build` and `npm run lint`: pass.
- Rule-based example responses generated against the seeded DB with `GEMINI_API_KEY` unset (adapter blocked from network); AI-assisted examples generated with `ai_client.generate` mocked to return schema-valid filters and facts-only text.
- New screenshots in `docs/screens/` (all `overflow=0`): `provider-ai-summary-390-light`, `provider-ai-summary-1280-light`, `home-ai-explain-390-light`, `home-ai-explain-1280-light`, `fitfuel-nl-search-390-light`, `fitfuel-nl-search-1280-light`, `fitfuel-nl-empty-390-light`, `fitfuel-nl-error-390-light`; existing Home, Provider and FitFuel screenshots refreshed for the new UI.

## Rulings recorded during implementation

- `POST /ai/search` accepts an optional `campus_id` so FitFuel results are campus-scoped; unknown campus returns 404 and the request stays valid without it (all campuses).
- AI responses carry `"simulated": false` — they are not a simulated flow.
- Free-text summary/explanation output is accepted as plain text (trimmed, max 1200 chars); only NL search requires strict JSON validation as specified.
- Explain uses the same `campus_ranking` helper as `/recommendations`; no ranking logic was duplicated or altered.
