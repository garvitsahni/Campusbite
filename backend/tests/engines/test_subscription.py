from datetime import datetime, timedelta

import pytest

from app.config import Settings
from app.engines.pricing import per_meal_paid
from app.engines.subscription import (
    PAUSE_LIMIT_EXCEEDED,
    SKIP_PAST_MEAL,
    PauseRequest,
    SkipRequest,
    decide_pause,
    decide_skip,
    pause_meal_credit,
)

NOW = datetime(2026, 12, 16, 6, 30)
MEAL = datetime(2026, 12, 16, 7, 30)
CUTOFF = MEAL - timedelta(hours=10)


def skip_req(skipped_at=None, status="scheduled", meal=MEAL, now=NOW, price=9000, bps=1000):
    return SkipRequest(
        status=status,
        meal_datetime=meal,
        skipped_at=skipped_at if skipped_at is not None else CUTOFF,
        price_paise=price,
        discount_bps=bps,
        now=now,
    )


def test_skip_exactly_at_cutoff_earns_credit():
    decision = decide_skip(skip_req(skipped_at=CUTOFF))
    assert decision.allowed is True
    assert decision.credit_paise == 8100
    assert decision.reason == "ok"


def test_skip_one_minute_before_cutoff_earns_credit():
    decision = decide_skip(skip_req(skipped_at=CUTOFF - timedelta(minutes=1)))
    assert decision.allowed is True
    assert decision.credit_paise == 8100


def test_skip_one_minute_after_cutoff_gets_no_credit():
    decision = decide_skip(skip_req(skipped_at=CUTOFF + timedelta(minutes=1)))
    assert decision.allowed is True
    assert decision.credit_paise == 0


def test_skip_well_after_cutoff_still_allowed_with_zero_credit():
    decision = decide_skip(skip_req(skipped_at=MEAL - timedelta(minutes=30)))
    assert decision.allowed is True
    assert decision.credit_paise == 0


def test_skip_of_past_meal_is_rejected():
    decision = decide_skip(skip_req(meal=NOW - timedelta(minutes=1), skipped_at=NOW))
    assert decision.allowed is False
    assert decision.reason == SKIP_PAST_MEAL
    assert decision.credit_paise == 0


def test_skip_at_exact_meal_time_is_rejected():
    decision = decide_skip(skip_req(meal=NOW, skipped_at=NOW))
    assert decision.allowed is False
    assert decision.reason == SKIP_PAST_MEAL


@pytest.mark.parametrize("status", ["delivered", "skipped", "paused", "missed"])
def test_skip_rejected_unless_scheduled(status):
    decision = decide_skip(skip_req(status=status))
    assert decision.allowed is False
    assert decision.reason == SKIP_PAST_MEAL


def test_skip_cutoff_comes_from_config():
    settings = Settings(skip_cutoff_hours=5)
    skipped_at = MEAL - timedelta(hours=6)
    assert decide_skip(skip_req(skipped_at=skipped_at), settings).credit_paise == 8100
    assert decide_skip(skip_req(skipped_at=skipped_at)).credit_paise == 0


def test_pause_seven_days_ok():
    decision = decide_pause(PauseRequest(days_requested=7, paused_days_used_this_month=0))
    assert decision.allowed is True
    assert decision.new_days_used == 7
    assert decision.reason == "ok"


def test_pause_eight_days_rejected():
    decision = decide_pause(PauseRequest(days_requested=8, paused_days_used_this_month=0))
    assert decision.allowed is False
    assert decision.reason == PAUSE_LIMIT_EXCEEDED
    assert decision.new_days_used == 0


def test_pause_limit_is_cumulative_for_the_month():
    ok = decide_pause(PauseRequest(days_requested=4, paused_days_used_this_month=3))
    assert ok.allowed is True and ok.new_days_used == 7
    bad = decide_pause(PauseRequest(days_requested=5, paused_days_used_this_month=3))
    assert bad.allowed is False
    assert bad.reason == PAUSE_LIMIT_EXCEEDED
    assert bad.new_days_used == 3
    assert decide_pause(PauseRequest(days_requested=1, paused_days_used_this_month=6)).allowed is True
    assert decide_pause(PauseRequest(days_requested=1, paused_days_used_this_month=7)).allowed is False


@pytest.mark.parametrize("days", [0, -1])
def test_pause_non_positive_days_raises(days):
    with pytest.raises(ValueError):
        decide_pause(PauseRequest(days_requested=days, paused_days_used_this_month=0))


def test_pause_limit_comes_from_config():
    settings = Settings(max_pause_days_per_month=2)
    assert decide_pause(PauseRequest(days_requested=2, paused_days_used_this_month=0), settings).allowed is True
    decision = decide_pause(PauseRequest(days_requested=3, paused_days_used_this_month=0), settings)
    assert decision.allowed is False and decision.reason == PAUSE_LIMIT_EXCEEDED


def test_pause_meal_credit_matches_on_time_skip():
    assert pause_meal_credit(9000, 1000) == per_meal_paid(9000, 1000) == 8100
    assert pause_meal_credit(4000, 500) == 3800
