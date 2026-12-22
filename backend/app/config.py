"""Central configuration — every business threshold lives here (AGENTS.md rule 8).

All money values are integer paise. All datetimes are stored as naive UTC;
the campus timezone only matters when interpreting a meal's date and slot time.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

# (min_participants, discount_paise)
Tier = tuple[int, int]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    app_name: str = "CampusBite"
    app_version: str = "0.1.0"

    # --- storage & security ---
    database_url: str = "sqlite:///./campusbite.db"
    secret_key: str = "dev-insecure-secret-change-me"
    session_ttl_hours: int = 168
    frontend_origin: str = "http://localhost:5173"

    # --- LLM (absent key -> deterministic fallback) ---
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-2.0-flash"
    gemini_timeout_seconds: float = 5.0
    ai_review_text_limit: int = 300
    ai_max_review_facts: int = 20
    ai_protein_min_g: int = 15
    ai_high_protein_min_g: int = 25
    group_max_party_size: int = 10
    group_assistant_search_query: str = "tiffin"

    # --- time (ARCHITECTURE 5.1) ---
    campus_timezone: str = "Asia/Kolkata"
    slot_times: dict[str, str] = {
        "breakfast": "08:00",
        "lunch": "13:00",
        "dinner": "20:00",
        "snack": "17:00",
    }

    # --- pricing & subscription (ARCHITECTURE 5.1) ---
    plan_discounts_bps: dict[int, int] = {7: 500, 28: 1000}
    skip_cutoff_hours: int = 10
    max_pause_days_per_month: int = 7

    # --- reviews (ARCHITECTURE 5.2) ---
    review_window_hours: int = 72
    bayes_prior_count: int = 5
    min_reviews_for_score: int = 3
    safety_keywords: tuple[str, ...] = (
        "food poisoning",
        "vomit",
        "stomach",
        "insect",
        "worm",
        "cockroach",
        "hair in",
        "expired",
        "fungus",
        "mould",
        "mold",
    )

    # --- group drops (ARCHITECTURE 5.3) ---
    drop_tiers: tuple[Tier, ...] = ((3, 1000), (6, 2000), (10, 3500))
    drop_delivery_fee_paise: int = 3000

    # --- single-meal cart orders (ARCHITECTURE 5.6) ---
    single_delivery_fee_paise: int = 2000

    # --- recommendation ranking (ARCHITECTURE 5.5) ---
    rank_weights: dict[str, float] = {
        "value": 0.4,
        "rating": 0.3,
        "protein": 0.2,
        "budget_fit": 0.1,
    }

    # --- Swiggy MCP adapter (Phase 12; live client Phase 19 / PRD F16) ---
    swiggy_mcp_mode: str = "stub"  # stub | live (default stub)
    swiggy_mcp_url: str = "https://mcp.swiggy.com/food"
    swiggy_mcp_oauth_base_url: str = "https://mcp.swiggy.com"
    swiggy_mcp_redirect_uri: str = "http://localhost"
    swiggy_mcp_scope: str = "mcp:tools"
    swiggy_mcp_token_file: str = ".swiggy_mcp_tokens.json"
    swiggy_mcp_timeout_seconds: float = 20.0
    swiggy_mcp_login_timeout_seconds: float = 180.0
    mcp_cart_cap_paise: int = 100000
    mcp_activity_limit: int = 50
    mcp_search_page_size: int = 5
    mcp_dish_limit: int = 20
    mcp_coupon_code: str = "CAMPUS50"
    mcp_coupon_min_subtotal_paise: int = 19900
    mcp_coupon_discount_paise: int = 5000

    # --- ops dashboard (Phase 7) ---
    ops_window_days: int = 30


@lru_cache
def get_settings() -> Settings:
    return Settings()
