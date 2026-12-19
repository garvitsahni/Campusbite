import pytest

from app.config import Settings, get_settings
from app.engines.rank import RankCandidate, rank_recommendations


def test_empty_candidates_returns_empty():
    assert rank_recommendations([]) == []


def test_weights_sum_to_one_in_config():
    weights = get_settings().rank_weights
    assert set(weights) == {"value", "rating", "protein", "budget_fit"}
    assert sum(weights.values()) == pytest.approx(1.0)


def test_extremes_score_one_and_zero_and_input_order_does_not_matter():
    best = RankCandidate(1, 8000, 32, 4.0)
    worst = RankCandidate(2, 16000, 16, 3.0)
    recs = rank_recommendations([worst, best])
    assert [r.meal_id for r in recs] == [1, 2]
    assert recs[0].score == pytest.approx(1.0)
    assert (
        recs[0].value_score,
        recs[0].rating_score,
        recs[0].protein_score,
        recs[0].budget_fit,
    ) == (1.0, 1.0, 1.0, 1.0)
    assert recs[1].score == pytest.approx(0.0)


def test_default_weighted_score_matches_formula():
    a = RankCandidate(1, 8000, 32, 3.0)
    b = RankCandidate(2, 16000, 16, 4.5)
    recs = {r.meal_id: r for r in rank_recommendations([a, b])}
    # a: value 1, rating 0, protein 1, budget 1 -> .4 + .2 + .1 = .7
    assert recs[1].score == pytest.approx(0.4 + 0.2 + 0.1)
    # b: value 0, rating 1, protein 0, budget 0 -> .3
    assert recs[2].score == pytest.approx(0.3)


@pytest.mark.parametrize(
    "weights,winner",
    [
        ({"value": 1.0, "rating": 0.0, "protein": 0.0, "budget_fit": 0.0}, 1),
        ({"value": 0.0, "rating": 1.0, "protein": 0.0, "budget_fit": 0.0}, 2),
        ({"value": 0.0, "rating": 0.0, "protein": 1.0, "budget_fit": 0.0}, 1),
        ({"value": 0.0, "rating": 0.0, "protein": 0.0, "budget_fit": 1.0}, 1),
    ],
)
def test_weights_come_from_config(weights, winner):
    settings = Settings(rank_weights=weights)
    a = RankCandidate(1, 8000, 32, 3.0)
    b = RankCandidate(2, 16000, 16, 4.5)
    recs = rank_recommendations([a, b], settings)
    assert recs[0].meal_id == winner
    assert recs[0].score == pytest.approx(1.0)
    assert recs[1].score == pytest.approx(0.0)


def test_missing_rating_scores_zero():
    new_provider = RankCandidate(1, 8000, 32, None)
    rated = RankCandidate(2, 8000, 32, 4.2)
    recs = rank_recommendations([new_provider, rated])
    assert recs[0].meal_id == 2
    by_id = {r.meal_id: r for r in recs}
    assert by_id[1].rating_score == 0.0
    assert by_id[2].rating_score == 1.0


def test_null_protein_scores_zero_on_value_and_protein():
    unknown = RankCandidate(1, 5000, None, 4.0)
    known = RankCandidate(2, 12000, 20, 4.0)
    by_id = {r.meal_id: r for r in rank_recommendations([unknown, known])}
    assert by_id[1].value_score == 0.0
    assert by_id[1].protein_score == 0.0
    assert by_id[2].value_score == 1.0
    assert by_id[2].protein_score == 1.0


def test_equal_candidates_tie_break_by_meal_id():
    cands = [
        RankCandidate(7, 9000, 20, 4.0),
        RankCandidate(3, 9000, 20, 4.0),
        RankCandidate(5, 9000, 20, 4.0),
    ]
    recs = rank_recommendations(cands)
    assert [r.meal_id for r in recs] == [3, 5, 7]
    assert recs[0].score == pytest.approx(1.0)
    assert all(r.score == pytest.approx(recs[0].score) for r in recs)


def test_scores_stay_bounded_zero_to_one():
    cands = [
        RankCandidate(1, 4000, 10, 2.0),
        RankCandidate(2, 8500, None, None),
        RankCandidate(3, 22000, 12, 4.9),
        RankCandidate(4, 8000, 32, 3.8),
    ]
    for rec in rank_recommendations(cands):
        for component in (rec.value_score, rec.rating_score, rec.protein_score, rec.budget_fit, rec.score):
            assert 0.0 <= component <= 1.0


def test_ranking_is_deterministic_and_order_independent():
    cands = [
        RankCandidate(1, 4000, 10, 2.0),
        RankCandidate(2, 8500, None, None),
        RankCandidate(3, 22000, 12, 4.9),
        RankCandidate(4, 8000, 32, 3.8),
    ]
    first = rank_recommendations(cands)
    second = rank_recommendations(list(reversed(cands)))
    assert first == second
