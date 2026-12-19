"""API tests: FitFuel ranking (happy path + key rejections)."""

from __future__ import annotations


def test_fitfuel_veg_under_100_ranked_by_protein_per_rupee(client):
    response = client.get(
        "/api/fitfuel", params={"diet": "veg", "max_price": 10000, "sort": "protein_per_rupee"}
    )
    assert response.status_code == 200, response.text
    meals = response.json()
    assert meals
    ratios = [m["protein_per_rupee"] for m in meals if m["protein_per_rupee"] is not None]
    assert ratios == sorted(ratios, reverse=True)
    for meal in meals:
        assert meal["diet"] == "veg"
        assert meal["price_paise"] <= 10000
        assert meal["provider_name"]
    top = meals[0]
    assert top["name"] == "Soya Chunk Curry Bowl"
    assert top["protein_per_rupee"] == 0.4  # 32 g / Rs 80
    # null protein always ranks last, never given a ratio
    nulls = [m for m in meals if m["protein_g"] is None]
    assert nulls
    assert all(m["protein_per_rupee"] is None for m in nulls)
    first_null = next(i for i, m in enumerate(meals) if m["protein_g"] is None)
    assert all(m["protein_g"] is None for m in meals[first_null:])


def test_fitfuel_estimated_flag_and_exclude_estimates(client):
    all_meals = client.get("/api/fitfuel").json()
    assert any(m["estimated"] for m in all_meals)
    assert any(not m["estimated"] for m in all_meals)
    for m in all_meals:
        assert m["estimated"] == (m["nutrition_source"] == "estimate")
    filtered = client.get("/api/fitfuel", params={"exclude_estimates": True}).json()
    assert filtered
    assert all(m["nutrition_source"] == "provider" for m in filtered)
    assert len(filtered) < len(all_meals)


def test_fitfuel_filters_and_sorts(client):
    high = client.get("/api/fitfuel", params={"min_protein": 30}).json()
    assert high
    assert all(m["protein_g"] is not None and m["protein_g"] >= 30 for m in high)
    low_cal = client.get("/api/fitfuel", params={"max_cal": 300}).json()
    assert low_cal and all(m["calories"] <= 300 for m in low_cal)
    by_price = client.get("/api/fitfuel", params={"sort": "price"}).json()
    prices = [m["price_paise"] for m in by_price]
    assert prices == sorted(prices)
    by_protein = client.get("/api/fitfuel", params={"sort": "protein"}).json()
    assert by_protein[0]["protein_g"] == max(m["protein_g"] or 0 for m in by_protein)
    assert by_protein[-1]["protein_g"] is None
    campus = client.get("/api/fitfuel", params={"campus_id": 2}).json()
    assert campus and {m["provider_id"] for m in campus} <= {
        1, 2, 9, 10
    }


def test_fitfuel_invalid_sort_and_unknown_campus(client):
    bad = client.get("/api/fitfuel", params={"sort": "tastiest"})
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "VALIDATION_ERROR"
    assert client.get("/api/fitfuel", params={"campus_id": 999}).status_code == 404
