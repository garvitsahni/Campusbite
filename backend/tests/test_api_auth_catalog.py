"""API tests: campuses, auth, students, providers, meals (happy path + key rejection)."""

from __future__ import annotations

AARAV_EMAIL = "aarav@dronacharya.edu.example"


def test_campuses_returns_three_seeded_campuses(client):
    response = client.get("/api/campuses")
    assert response.status_code == 200
    campuses = response.json()
    assert len(campuses) == 3
    assert campuses[0]["name"] == "Dronacharya College of Engineering"
    assert campuses[0]["email_domain"] == "dronacharya.edu.example"


def test_verify_email_rejects_other_domain_with_envelope(client):
    response = client.post(
        "/api/auth/verify-email",
        json={"campus_id": 1, "email": "someone@gmail.com"},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "EMAIL_DOMAIN_MISMATCH"
    assert "dronacharya.edu.example" in response.json()["error"]["message"]


def test_verify_email_existing_student_returns_token(client):
    response = client.post(
        "/api/auth/verify-email",
        json={"campus_id": 1, "email": AARAV_EMAIL},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["verified"] is True
    assert body["needs_profile"] is False
    assert body["simulated"] is True
    assert body["token"]
    assert body["student"]["name"] == "Aarav Sharma"
    assert body["student"]["email"] == AARAV_EMAIL


def test_verify_email_unknown_valid_email_needs_profile(client):
    response = client.post(
        "/api/auth/verify-email",
        json={"campus_id": 2, "email": "new.student@dit.edu.example"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["needs_profile"] is True
    assert body["token"] is None
    assert body["student"] is None


def test_verify_email_wrong_campus_for_domain_is_rejected(client):
    response = client.post(
        "/api/auth/verify-email",
        json={"campus_id": 2, "email": AARAV_EMAIL},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "EMAIL_DOMAIN_MISMATCH"


def test_create_student_happy_path_and_token_works(client):
    response = client.post(
        "/api/students",
        json={
            "campus_id": 2,
            "name": "New Student",
            "email": "new.student@dit.edu.example",
            "diet": "veg",
            "monthly_budget_paise": 400000,
            "protein_goal_g": 75,
        },
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["token"]
    assert body["simulated"] is True
    assert body["student"]["email"] == "new.student@dit.edu.example"
    assert body["student"]["diet"] == "veg"
    me = client.get(
        "/api/subscriptions/me",
        headers={"Authorization": f"Bearer {body['token']}"},
    )
    assert me.status_code == 200
    assert me.json()["subscriptions"] == []


def test_create_student_duplicate_email_rejected(client):
    response = client.post(
        "/api/students",
        json={
            "campus_id": 1,
            "name": "Aarav Again",
            "email": AARAV_EMAIL,
            "diet": "veg",
            "monthly_budget_paise": 450000,
            "protein_goal_g": 90,
        },
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"


def test_create_student_bad_domain_rejected(client):
    response = client.post(
        "/api/students",
        json={
            "campus_id": 1,
            "name": "Gmail User",
            "email": "student@gmail.com",
            "diet": "veg",
            "monthly_budget_paise": 450000,
        },
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "EMAIL_DOMAIN_MISMATCH"


def test_providers_campus_filter_ratings_and_new_badge(client):
    response = client.get("/api/providers", params={"campus_id": 1})
    assert response.status_code == 200
    providers = response.json()
    assert len(providers) == 8
    by_name = {p["name"]: p for p in providers}
    assert by_name["ProteinPot Kitchen"]["rating"]["display"] == "New"
    assert by_name["ProteinPot Kitchen"]["rating"]["is_new"] is True
    assert by_name["ProteinPot Kitchen"]["rating"]["score"] is None
    assert by_name["ProteinPot Kitchen"]["rating"]["review_count"] < 3
    rated = by_name["Maa Ka Tiffin Co."]
    assert rated["rating"]["is_new"] is False
    assert rated["rating"]["score"] is not None
    assert rated["rating"]["display"] == f"{rated['rating']['score']:.1f}"
    for p in providers:
        assert p["meal_count"] == 13
        assert p["distance_m"] > 0
        assert "/" not in p["rating"]["display"]  # no invented star assets, just a number


def test_providers_filters_by_diet_and_price(client):
    response = client.get(
        "/api/providers", params={"campus_id": 1, "diet": "nonveg", "max_price": 16000}
    )
    assert response.status_code == 200
    providers = response.json()
    assert providers
    for p in providers:
        assert p["price_max_paise"] <= 16000
        assert "nonveg" in p["diet_tags"]
    # Campus 2 has only its own 4 providers
    pune = client.get("/api/providers", params={"campus_id": 2}).json()
    assert {p["name"] for p in pune} == {
        "Maa Ka Tiffin Co.",
        "Annapurna Mess & Tiffin",
        "Deccan Dabba Co.",
        "Pune Platter Cloud Kitchen",
    }


def test_providers_unknown_campus_404_and_bad_diet_422(client):
    missing = client.get("/api/providers", params={"campus_id": 999})
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NOT_FOUND"
    bad = client.get("/api/providers", params={"diet": "fish"})
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "VALIDATION_ERROR"


def test_provider_detail_matches_list_rating_and_404(client):
    listed = client.get("/api/providers", params={"campus_id": 1}).json()
    first = listed[0]
    detail = client.get(f"/api/providers/{first['id']}")
    assert detail.status_code == 200
    body = detail.json()
    assert body["rating"] == first["rating"]
    assert body["campus_ids"] == [1, 2, 3]
    assert body["seed_note"]
    assert client.get("/api/providers/9999").status_code == 404


def test_meals_by_provider_and_filters(client):
    meals = client.get("/api/meals", params={"provider_id": 1}).json()
    assert len(meals) == 13
    assert {m["slot"] for m in meals} == {"breakfast", "lunch", "dinner", "snack"}
    cheap = client.get(
        "/api/meals", params={"provider_id": 1, "max_price": 8000, "diet": "veg"}
    ).json()
    assert cheap
    for meal in cheap:
        assert meal["price_paise"] <= 8000
        assert meal["diet"] == "veg"
    high = client.get("/api/meals", params={"min_protein": 20}).json()
    assert high
    assert all(m["protein_g"] is not None and m["protein_g"] >= 20 for m in high)
    assert client.get("/api/meals", params={"provider_id": 9999}).status_code == 404
