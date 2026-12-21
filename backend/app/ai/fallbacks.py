"""Deterministic fallbacks for every AI feature (ARCHITECTURE section 6).

Pure functions: no network, no database, no API key. They only repeat or
describe facts already computed from the database, so the demo works offline
and without `GEMINI_API_KEY`.
"""

from __future__ import annotations

import re

from app.config import Settings, get_settings
from app.schemas.ai import GroupFilters, SearchFilters

ASPECTS = ("taste", "portion", "value")
DIET_LABEL = {"veg": "veg", "egg": "egg", "nonveg": "non-veg"}


def _join_clauses(clauses: list[str]) -> str:
    if len(clauses) <= 1:
        return "".join(clauses)
    if len(clauses) == 2:
        return f"{clauses[0]} and {clauses[1]}"
    return f"{', '.join(clauses[:-1])} and {clauses[-1]}"


def summarize_reviews(facts: dict) -> str:
    """Top positive/negative aspects by rating count, using only the facts."""
    provider_name = facts["provider"]["name"]
    count = int(facts["published_review_count"])
    if count == 0:
        return f"No published reviews yet for {provider_name}, so there is nothing to summarize."

    averages = facts["averages"]
    counts = facts["aspect_counts"]
    overall = averages["overall"]
    taste = averages["taste"]
    portion = averages["portion"]
    value = averages["value"]
    noun = "review" if count == 1 else "reviews"
    lead = (
        f"Based on {count} published student {noun} for {provider_name}, the average "
        f"overall rating is {overall:.1f}/5 (taste {taste:.1f}, portion {portion:.1f}, "
        f"value {value:.1f})."
    )

    strongest = max(ASPECTS, key=lambda a: (averages[a], -ASPECTS.index(a)))
    weakest = min(ASPECTS, key=lambda a: (averages[a], ASPECTS.index(a)))
    if strongest == weakest:
        return f"{lead} Taste, portion and value are rated similarly."

    praise = counts[strongest]["praise"]
    concern = counts[weakest]["concern"]
    return (
        f"{lead} {strongest.capitalize()} is the strongest aspect ({praise} of {count} "
        f"rated it 4 or higher), while {weakest} has the most room to improve "
        f"({concern} rated it 2 or lower)."
    )


def explain_recommendation(facts: dict) -> str:
    """Explain a deterministic ranking result from its score components."""
    meal = facts["meal"]
    ranking = facts["ranking"]
    rank = int(ranking["rank"])
    candidate_count = int(ranking["candidate_count"])
    diet = facts.get("diet_filter")
    scope = f"{DIET_LABEL[diet]} " if diet in DIET_LABEL else ""
    lead = (
        f"{meal['name']} ranks #{rank} of {candidate_count} {scope}campus meals on "
        f"the deterministic recommendation score ({ranking['score']:.2f})."
    )

    protein_g = meal.get("protein_g")
    value_score = ranking["value_score"]
    protein_score = ranking["protein_score"]
    budget_fit = ranking["budget_fit"]
    rating_score = ranking["rating_score"]
    if protein_g is None:
        components = (
            f" Protein is not listed for this meal, so its value and protein sub-scores "
            f"are {value_score:.2f} and {protein_score:.2f}; its budget-fit score is "
            f"{budget_fit:.2f} and campus-rating score is {rating_score:.2f}."
        )
    else:
        ratio = meal.get("protein_per_rupee")
        ratio_text = (
            f" ({ratio:.2f} g protein per rupee)" if ratio is not None else ""
        )
        components = (
            f" It earns {value_score:.2f} for value{ratio_text}, {protein_score:.2f} "
            f"for protein, {budget_fit:.2f} for budget fit and {rating_score:.2f} for "
            f"the provider's campus rating."
        )

    rating = facts.get("provider_rating") or {}
    if rating.get("score") is not None:
        provider_note = (
            f" {meal['provider_name']}'s Bayesian campus rating is "
            f"{rating['score']:.2f} from {rating['review_count']} published reviews."
        )
    else:
        provider_note = (
            f" {meal['provider_name']} is marked New (fewer than 3 published reviews), "
            "so its rating sub-score is 0.00."
        )
    return f"{lead}{components}{provider_note}"


def describe_filters(filters: SearchFilters) -> str:
    """Describe parsed filters without inventing facts or formatting currency."""
    diet_label = DIET_LABEL.get(filters.diet or "")
    subject = f"{diet_label} meals" if diet_label else "meals"
    qualifiers: list[str] = []
    if filters.min_protein_g is not None:
        qualifiers.append(f"at least {filters.min_protein_g} g protein")
    if filters.max_calories is not None:
        qualifiers.append(f"at most {filters.max_calories} kcal")
    if filters.max_price_paise is not None:
        qualifiers.append("a price cap")
    if not qualifiers:
        return "No specific filters were recognized; showing all campus meals ranked by protein per rupee."
    return (
        f"Showing {subject} with {_join_clauses(qualifiers)}, ranked by protein per rupee."
    )


def parse_search_filters(query: str, settings: Settings | None = None) -> SearchFilters:
    """Regex parser for phrases like 'high protein veg under 120'."""
    s = settings or get_settings()
    text = " ".join(query.lower().replace("₹", " ₹ ").split())

    diet: str | None = None
    if re.search(r"\bnon[\s-]?veg(?:etarian)?\b", text):
        diet = "nonveg"
    elif re.search(r"\begg(?:etarian)?s?\b", text):
        diet = "egg"
    elif re.search(r"\bveg(?:etarian)?\b", text):
        diet = "veg"

    price_text = text
    max_calories: int | None = None
    calories_match = re.search(
        r"(?:(?:under|below|less than|max(?:imum)?|up to|at most|<=|≤)\s*)?"
        r"(\d+)\s*(?:kcal|calories|cal)\b",
        price_text,
    )
    if calories_match:
        max_calories = min(int(calories_match.group(1)), 5000)
        price_text = (
            price_text[: calories_match.start()] + " " + price_text[calories_match.end() :]
        )

    max_price_paise: int | None = None
    number = r"(\d+(?:\.\d{1,2})?)"
    money_prefix = r"(?:₹|rs\.?|inr)?"
    price_patterns = (
        rf"(?:under|below|less than|max(?:imum)?|up to|at most|within|<=|≤)\s*"
        rf"{money_prefix}\s*{number}(?!\s*(?:g|grams?|kcal|calories|cal)\b)",
        rf"(?:₹|rs\.?|inr)\s*{number}",
        rf"{number}\s*(?:rupees|rs\.?|inr)\b",
        rf"\bbudget(?:\s+of)?\s*{money_prefix}\s*{number}",
    )
    for pattern in price_patterns:
        match = re.search(pattern, price_text)
        if match:
            max_price_paise = min(round(float(match.group(1)) * 100), 1_000_000)
            break

    min_protein_g: int | None = None
    protein_number = re.search(
        r"(?:at least|min(?:imum)?|>=|over|above)\s*(\d+)\s*g(?:rams?)?(?:\s+of)?\s+protein\b",
        text,
    )
    if protein_number is None:
        protein_number = re.search(
            r"\bprotein\s*(?:>=|over|above|at least|min(?:imum)?)\s*(\d+)\s*g?\b", text
        )
    if protein_number is not None:
        min_protein_g = min(int(protein_number.group(1)), 500)
    elif re.search(r"\bhigh[\s-]?protein\b|\bprotein[\s-]?rich\b", text):
        min_protein_g = min(s.ai_high_protein_min_g, 500)
    elif re.search(r"\bprotein\b", text):
        min_protein_g = min(s.ai_protein_min_g, 500)

    return SearchFilters(
        diet=diet,
        max_price_paise=max_price_paise,
        min_protein_g=min_protein_g,
        max_calories=max_calories,
    )



_WORD_NUMBERS = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
}


def _number_token(token: str) -> int | None:
    token = token.strip().lower()
    if token.isdigit():
        return int(token)
    return _WORD_NUMBERS.get(token)


def parse_group_filters(prompt: str, settings: Settings | None = None) -> GroupFilters:
    """Regex parser for group requests like '4 of us, 2 veg, under 150 each'."""
    s = settings or get_settings()
    max_party = max(1, s.group_max_party_size)
    text = " ".join(
        prompt.lower().replace("\u20b9", " rs ").replace(",", " ").split()
    )
    word = r"(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)"

    party_size: int | None = None
    party_patterns = (
        rf"\b({word})\s*(?:of us|friends|people|persons?|students?|ppl)\b",
        rf"\b(?:we are|we're|party of|group of|table for|for)\s*({word})\b",
    )
    for pattern in party_patterns:
        match = re.search(pattern, text)
        if match:
            value = _number_token(match.group(1))
            if value is not None and value >= 1:
                party_size = min(value, max_party)
                break
    if party_size is None:
        party_size = 1

    veg_count = 0
    if re.search(
        r"\b(?:all veg(?:etarian)?s?|veg only|only veg(?:etarian)?s?)\b", text
    ):
        veg_count = party_size
    else:
        veg_match = re.search(
            rf"\b({word})\s*(?:(?:of us|people|friends|persons?|ppl)\s+)?"
            r"(?:are\s+)?veg(?:etarian)?s?\b",
            text,
        )
        if veg_match:
            value = _number_token(veg_match.group(1))
            if value is not None:
                veg_count = min(max(value, 0), party_size)
    if re.search(r"\b(?:no veg(?:etarian)?s?|zero veg(?:etarian)?s?)\b", text):
        veg_count = 0

    max_per_person_paise: int | None = None
    number = r"(\d+(?:\.\d{1,2})?)"
    money_prefix = r"(?:rs\.?|inr|\u20b9)?"
    price_patterns = (
        rf"(?:under|below|less than|max(?:imum)?|up to|at most|within|<=|\u2264|"
        rf"budget(?: of)?|around)\s*{money_prefix}\s*{number}\b"
        rf"(?!\s*(?:g|grams?|kcal|calories|cal)\b)",
        rf"{money_prefix}\s*{number}\s*(?:rupees|rs\.?|inr)\b",
        rf"{number}\s*(?:rupees|rs\.?|inr)?\s*"
        rf"(?:each|per person|per head|ppl|pp|/person)\b",
        rf"(?:rs\.?|inr|\u20b9)\s*{number}\b",
    )
    for pattern in price_patterns:
        match = re.search(pattern, text)
        if match:
            max_per_person_paise = min(
                round(float(match.group(1)) * 100), 1_000_000
            )
            break

    return GroupFilters(
        party_size=party_size,
        veg_count=veg_count,
        max_per_person_paise=max_per_person_paise,
    )


def explain_group_plan(facts: dict) -> str:
    """Explain the deterministic group plan using only the facts passed in."""
    filters = facts["filters"]
    party = int(filters["party_size"])
    veg = int(filters["veg_count"])
    cap = filters.get("max_per_person_paise")
    cap_text = (
        f" within a {cap} paise per-person cap" if cap is not None else ""
    )
    if not facts.get("feasible"):
        return (
            f"No combination from the available adapter results fits {party} "
            f"people ({veg} veg){cap_text}."
        )
    picks = _join_clauses(
        [
            f"{item['quantity']}x {item['meal_name']}"
            for item in facts["suggestions"]
        ]
    )
    return (
        f"Cheapest fit for {party} people ({veg} veg) from "
        f"{facts['restaurant_name']}: {picks}. Items total "
        f"{facts['item_total_paise']} paise, group tier discount "
        f"{facts['discount_total_paise']} paise, delivery fee "
        f"{facts['delivery_fee_paise']} paise, total payable "
        f"{facts['total_payable_paise']} paise, highest individual share "
        f"{facts['per_person_paise']} paise{cap_text}."
    )
