from datetime import datetime, timedelta

import pytest

from app.config import Settings
from app.engines.reviews import (
    REVIEW_NOT_ELIGIBLE,
    EligibilityCheck,
    ReviewScore,
    bayesian_average,
    classify_review,
    decide_eligibility,
    mean_rating,
    overall_rating,
    provider_rating,
    published_overall_ratings,
    safety_flagged,
)

NOW = datetime(2026, 12, 16, 6, 30)


def check(hours_ago=1.0, already=False, item_id=11, now=NOW):
    return EligibilityCheck(
        order_item_id=item_id,
        delivered_at=NOW - timedelta(hours=hours_ago),
        already_reviewed=already,
        now=now,
    )


def test_eligible_within_window():
    decision = decide_eligibility(check())
    assert decision.eligible is True
    assert decision.reason == "ok"


def test_exactly_72_hours_is_eligible():
    assert decide_eligibility(check(hours_ago=72)).eligible is True


def test_72_hours_plus_one_minute_is_ineligible():
    decision = decide_eligibility(check(hours_ago=72 + 1 / 60))
    assert decision.eligible is False
    assert decision.reason == REVIEW_NOT_ELIGIBLE


def test_future_delivery_is_ineligible():
    assert decide_eligibility(check(hours_ago=-1)).eligible is False


def test_missing_order_item_is_ineligible():
    decision = decide_eligibility(EligibilityCheck(None, NOW - timedelta(hours=1), False, NOW))
    assert decision.eligible is False
    assert decision.reason == REVIEW_NOT_ELIGIBLE


def test_missing_delivered_at_is_ineligible():
    decision = decide_eligibility(EligibilityCheck(5, None, False, NOW))
    assert decision.eligible is False
    assert decision.reason == REVIEW_NOT_ELIGIBLE


def test_already_reviewed_is_ineligible():
    decision = decide_eligibility(check(already=True))
    assert decision.eligible is False
    assert decision.reason == REVIEW_NOT_ELIGIBLE


def test_review_window_comes_from_config():
    settings = Settings(review_window_hours=24)
    assert decide_eligibility(check(hours_ago=23), settings).eligible is True
    assert decide_eligibility(check(hours_ago=25), settings).eligible is False


@pytest.mark.parametrize(
    "text",
    [
        "Found an INSECT in my rice",
        "Food Poisoning last night",
        "There was a worm in the bowl",
        "A cockroach on the plate",
        "Hair in the dal today",
        "The curd was expired",
        "Smells of fungus",
        "Mould on the bread",
        "Mold on the bread",
        "My stomach hurts after eating",
        "I want to vomit",
    ],
)
def test_safety_keywords_are_case_insensitive(text):
    assert safety_flagged(text) is True


@pytest.mark.parametrize("text", [None, "", "Great taste, will order again", "Fresh and hot", "Loved the portion size"])
def test_clean_text_is_not_flagged(text):
    assert safety_flagged(text) is False


def test_safety_keywords_come_from_config():
    settings = Settings(safety_keywords=("plastic",))
    assert safety_flagged("Found plastic in the rice", settings) is True
    assert safety_flagged("Found an insect", settings) is False


def test_classify_publishes_clean_eligible_review():
    verdict = classify_review(check(), "Great food, fresh and hot")
    assert verdict.status == "published"
    assert verdict.needs_report is False
    assert verdict.reason == "ok"


def test_classify_publishes_eligible_review_without_text():
    verdict = classify_review(check(), None)
    assert verdict.status == "published"


def test_classify_holds_safety_keyword_review():
    verdict = classify_review(check(), "Found an insect in my curry")
    assert verdict.status == "held_for_safety"
    assert verdict.needs_report is True
    assert verdict.reason == "safety_keyword"


def test_ineligible_review_is_rejected_even_with_safety_keyword():
    verdict = classify_review(check(hours_ago=100), "found an insect")
    assert verdict.status == "rejected"
    assert verdict.needs_report is False
    assert verdict.reason == REVIEW_NOT_ELIGIBLE


def test_overall_rating_is_mean_of_three():
    assert overall_rating(5, 4, 3) == 4.0
    assert overall_rating(1, 1, 1) == 1.0


def test_bayesian_average_math():
    result = bayesian_average([5.0, 4.0], campus_mean=4.0)
    assert result == pytest.approx((5 * 4.0 + 9.0) / (5 + 2))


def test_bayesian_average_with_no_ratings_equals_prior():
    assert bayesian_average([], campus_mean=4.0) == pytest.approx(4.0)


def test_bayesian_prior_comes_from_config():
    settings = Settings(bayes_prior_count=1)
    assert bayesian_average([5.0], campus_mean=3.0, settings=settings) == pytest.approx(4.0)


def test_mean_rating():
    assert mean_rating([4.0, 5.0]) == 4.5
    assert mean_rating([]) == 0.0


def test_published_overall_ratings_filters_status():
    reviews = [
        ReviewScore("published", 5, 5, 5),
        ReviewScore("held_for_safety", 1, 1, 1),
        ReviewScore("rejected", 1, 1, 1),
        ReviewScore("published", 4, 4, 4),
    ]
    assert published_overall_ratings(reviews) == [5.0, 4.0]


def test_provider_under_three_reviews_is_new():
    reviews = [ReviewScore("published", 5, 5, 5), ReviewScore("published", 4, 4, 4)]
    summary = provider_rating(reviews, campus_mean=4.0)
    assert summary.is_new is True
    assert summary.score is None
    assert summary.review_count == 2


def test_provider_at_three_reviews_is_rated():
    reviews = [ReviewScore("published", 4, 4, 4)] * 3
    summary = provider_rating(reviews, campus_mean=4.0)
    assert summary.is_new is False
    assert summary.score == pytest.approx(4.0)
    assert summary.review_count == 3


def test_held_and_rejected_reviews_never_count_towards_rating():
    reviews = [
        ReviewScore("published", 4, 4, 4),
        ReviewScore("published", 4, 4, 4),
        ReviewScore("held_for_safety", 1, 1, 1),
        ReviewScore("rejected", 1, 1, 1),
    ]
    summary = provider_rating(reviews, campus_mean=4.0)
    assert summary.is_new is True
    assert summary.review_count == 2
    assert summary.score is None


def test_min_reviews_threshold_comes_from_config():
    settings = Settings(min_reviews_for_score=1)
    summary = provider_rating([ReviewScore("published", 5, 5, 5)], campus_mean=4.0, settings=settings)
    assert summary.is_new is False
    assert summary.score == pytest.approx(bayesian_average([5.0], 4.0, settings))
