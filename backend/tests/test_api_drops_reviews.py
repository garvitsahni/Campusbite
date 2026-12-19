"""API tests: drops and reviews (happy paths + key rejections)."""

from __future__ import annotations

from datetime import datetime, timedelta

from app.models import Meal, Order, OrderItem, Review, ReviewReport

NOW = datetime(2026, 12, 16, 6, 30)


def _drops_by_key(client):
    drops = client.get("/api/drops", params={"campus_id": 1}).json()
    out = {}
    for d in drops:
        out[(d["status"], d["participants_count"])] = d
    return out


def _eligible_item(db, student_id: int, *, within_hours: int = 72) -> OrderItem:
    rows = (
        db.query(Order.delivered_at, OrderItem.id)
        .join(OrderItem, OrderItem.order_id == Order.id)
        .filter(
            Order.student_id == student_id,
            Order.source == "subscription",
            Order.delivered_at.is_not(None),
        )
        .order_by(Order.delivered_at.desc())
        .all()
    )
    if within_hours > 0:
        item_id = next(
            oid for delivered, oid in rows if NOW - delivered <= timedelta(hours=within_hours)
        )
    else:
        item_id = next(
            oid for delivered, oid in rows if NOW - delivered > timedelta(hours=-within_hours)
        )
    return db.get(OrderItem, item_id)


# --- drops ---


def test_list_drops_progress_and_filters(client):
    drops = client.get("/api/drops", params={"campus_id": 1}).json()
    assert len(drops) == 4
    assert [(d["status"], d["participants_count"]) for d in drops] == [
        ("collected", 4),
        ("locked", 4),
        ("open", 2),
        ("open", 5),
    ]
    two, five = drops[2], drops[3]
    assert two["progress"] == {
        "current_tier_paise": 0,
        "next_tier_paise": 1000,
        "participants_needed": 1,
    }
    assert five["progress"] == {
        "current_tier_paise": 1000,
        "next_tier_paise": 2000,
        "participants_needed": 1,
    }
    assert two["tiers"] == [
        {"min_participants": 3, "discount_paise": 1000},
        {"min_participants": 6, "discount_paise": 2000},
        {"min_participants": 10, "discount_paise": 3500},
    ]
    assert two["simulated"] is True
    assert two["campus_id"] == 1
    open_only = client.get("/api/drops", params={"campus_id": 1, "status": "open"}).json()
    assert [d["participants_count"] for d in open_only] == [2, 5]
    assert client.get("/api/drops", params={"status": "bogus"}).status_code == 422
    assert client.get("/api/drops", params={"campus_id": 999}).status_code == 404


def test_get_drop_detail_and_404(client):
    drops = _drops_by_key(client)
    drop = drops[("open", 5)]
    detail = client.get(f"/api/drops/{drop['id']}")
    assert detail.status_code == 200
    assert detail.json() == drop
    assert client.get("/api/drops/99999").status_code == 404


def test_create_drop_requires_auth_and_validates(client, aarav):
    payload = {
        "provider_id": 1,
        "pickup_point_id": 2,
        "window_start": "2026-12-16T10:00:00",
        "window_end": "2026-12-16T11:00:00",
        "cutoff_at": "2026-12-16T09:00:00",
    }
    assert client.post("/api/drops", json=payload).status_code == 401
    _token, headers, _student = aarav
    created = client.post("/api/drops", json=payload, headers=headers)
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["status"] == "open"
    assert body["participants_count"] == 0
    assert body["progress"]["participants_needed"] == 3
    assert client.get(f"/api/drops/{body['id']}").json() == body
    bad = dict(payload, window_end="2026-12-16T09:30:00", cutoff_at="2026-12-16T10:00:00")
    assert client.post("/api/drops", json=bad, headers=headers).status_code == 422


def test_join_drop_b_unlocks_tier_two_for_everyone(client, aarav, db):
    _token, headers, student = aarav
    drops = _drops_by_key(client)
    drop_b = drops[("open", 5)]
    assert drop_b["provider_id"] == 3  # Spice Route Cloud Kitchen
    meal = client.get("/api/meals", params={"provider_id": 3}).json()[0]
    response = client.post(
        f"/api/drops/{drop_b['id']}/join",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["simulated"] is True
    assert body["drop"]["participants_count"] == 6
    assert body["drop"]["progress"] == {
        "current_tier_paise": 2000,
        "next_tier_paise": 3500,
        "participants_needed": 4,
    }
    bill = body["bill"]
    assert bill["subtotal_paise"] == meal["price_paise"]
    assert bill["discount_paise"] == 2000  # tier 2 unlocked by the 6th joiner
    assert bill["delivery_fee_share_paise"] == 500  # 3000 / 6
    assert bill["payable_paise"] == meal["price_paise"] - 2000 + 500
    assert body["wallet_applied_paise"] == min(8100, bill["payable_paise"])
    assert body["payable_after_wallet_paise"] == bill["payable_paise"] - body["wallet_applied_paise"]
    db.expire_all()
    order = db.get(Order, body["order_id"])
    assert order is not None
    assert order.source == "drop" and order.status == "placed"
    assert order.group_drop_id == drop_b["id"]
    assert order.delivered_at is None
    assert order.student_id == student["id"]
    items = db.query(OrderItem).filter(OrderItem.order_id == order.id).all()
    assert [(i.meal_id, i.qty, i.price_paise) for i in items] == [
        (meal["id"], 1, meal["price_paise"])
    ]

    # Existing participants' share is re-split equally across all 6.
    detail = client.get(f"/api/drops/{drop_b['id']}").json()
    assert detail["participants_count"] == 6


def test_join_closed_drop_rejected(client, aarav):
    _token, headers, _student = aarav
    drop_c = _drops_by_key(client)[("locked", 4)]
    meal = client.get("/api/meals", params={"provider_id": drop_c["provider_id"]}).json()[0]
    response = client.post(
        f"/api/drops/{drop_c['id']}/join",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},
        headers=headers,
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "DROP_CLOSED"


def test_join_twice_rejected_and_wrong_meal_rejected(client, aarav):
    _token, headers, _student = aarav
    drop_a = _drops_by_key(client)[("open", 2)]  # Aarav already joined this one
    assert drop_a["provider_id"] == 1
    meal = client.get("/api/meals", params={"provider_id": 1}).json()[0]
    again = client.post(
        f"/api/drops/{drop_a['id']}/join",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},
        headers=headers,
    )
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "ALREADY_JOINED"

    drop_b = _drops_by_key(client)[("open", 5)]
    wrong = client.post(
        f"/api/drops/{drop_b['id']}/join",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},  # provider 1 meal on provider 3 drop
        headers=headers,
    )
    assert wrong.status_code == 400
    assert wrong.json()["error"]["code"] == "INVALID_MEAL"
    assert client.post(
        f"/api/drops/{drop_b['id']}/join",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},
    ).status_code == 401


def test_advance_drop_stamps_drop_orders_delivered_and_enables_review(client, aarav, db):
    _token, headers, student = aarav
    drop_b = _drops_by_key(client)[("open", 5)]
    meal = client.get("/api/meals", params={"provider_id": 3}).json()[0]
    joined = client.post(
        f"/api/drops/{drop_b['id']}/join",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},
        headers=headers,
    ).json()
    order_id = joined["order_id"]

    expected = ["locked", "ready", "collected"]
    for status in expected:
        advanced = client.post(f"/api/admin/drops/{drop_b['id']}/advance")
        assert advanced.status_code == 200, advanced.text
        assert advanced.json()["status"] == status
    final = client.post(f"/api/admin/drops/{drop_b['id']}/advance")
    assert final.status_code == 409
    assert final.json()["error"]["code"] == "INVALID_DROP_TRANSITION"

    db.expire_all()
    order = db.get(Order, order_id)
    assert order.status == "delivered"
    assert order.delivered_at == NOW
    order_item = db.query(OrderItem).filter(OrderItem.order_id == order_id).one()
    review = client.post(
        "/api/reviews",
        json={
            "order_item_id": order_item.id,
            "taste": 4,
            "portion": 5,
            "value": 4,
            "text": "Collected from the drop, still hot",
        },
        headers=headers,
    )
    assert review.status_code == 201, review.text
    assert review.json()["published"] is True
    assert order.student_id == student["id"]


# --- reviews ---


def test_create_review_eligible_meal_published(client, aarav, db):
    _token, headers, student = aarav
    item = _eligible_item(db, student["id"])
    response = client.post(
        "/api/reviews",
        json={
            "order_item_id": item.id,
            "taste": 5,
            "portion": 4,
            "value": 5,
            "text": "Fresh, hot and filling",
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "published"
    assert body["published"] is True
    assert body["needs_report"] is False
    db.expire_all()
    review = db.get(Review, body["review_id"])
    assert review.status == "published"
    assert review.order_item_id == item.id
    assert review.meal_id == item.meal_id
    assert review.created_at == NOW
    listed = client.get("/api/reviews", params={"meal_id": item.meal_id}).json()
    assert any(r["id"] == review.id for r in listed["reviews"])


def test_review_old_delivery_rejected(client, aarav, db):
    _token, headers, student = aarav
    old = _eligible_item(db, student["id"], within_hours=-72)
    response = client.post(
        "/api/reviews",
        json={"order_item_id": old.id, "taste": 5, "portion": 5, "value": 5, "text": "Great"},
        headers=headers,
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "REVIEW_NOT_ELIGIBLE"


def test_duplicate_review_rejected(client, aarav, db):
    _token, headers, student = aarav
    item = _eligible_item(db, student["id"])
    payload = {"order_item_id": item.id, "taste": 4, "portion": 4, "value": 4, "text": "Good"}
    first = client.post("/api/reviews", json=payload, headers=headers)
    assert first.status_code == 201
    second = client.post("/api/reviews", json=payload, headers=headers)
    assert second.status_code == 403
    assert second.json()["error"]["code"] == "REVIEW_NOT_ELIGIBLE"


def test_review_another_students_order_item_rejected(client, aarav, db):
    _token, headers, student = aarav
    other_item = (
        db.query(OrderItem)
        .join(Order, OrderItem.order_id == Order.id)
        .filter(
            Order.student_id != student["id"],
            Order.delivered_at.is_not(None),
            Order.delivered_at >= NOW - timedelta(hours=72),
        )
        .first()
    )
    response = client.post(
        "/api/reviews",
        json={"order_item_id": other_item.id, "taste": 5, "portion": 5, "value": 5},
        headers=headers,
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "REVIEW_NOT_ELIGIBLE"
    assert client.post(
        "/api/reviews",
        json={"order_item_id": other_item.id, "taste": 5, "portion": 5, "value": 5},
    ).status_code == 401


def test_review_with_safety_keyword_is_held_and_not_published(client, aarav, db):
    _token, headers, student = aarav
    item = _eligible_item(db, student["id"])
    meal = db.get(Meal, item.meal_id)
    before = client.get(f"/api/providers/{meal.provider_id}").json()["rating"]
    response = client.post(
        "/api/reviews",
        json={
            "order_item_id": item.id,
            "taste": 1,
            "portion": 2,
            "value": 1,
            "text": "Found an INSECT in the curry today",
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "held_for_safety"
    assert body["published"] is False
    assert body["needs_report"] is True
    db.expire_all()
    review = db.get(Review, body["review_id"])
    assert review.status == "held_for_safety"
    reports = db.query(ReviewReport).filter(ReviewReport.review_id == review.id).all()
    assert len(reports) == 1
    listed = client.get("/api/reviews", params={"provider_id": meal.provider_id}).json()
    assert all(r["id"] != review.id for r in listed["reviews"])
    assert all(r["text"] is None or "insect" not in r["text"].lower() for r in listed["reviews"])
    assert listed["provider_rating"] == before
    assert client.get(f"/api/providers/{meal.provider_id}").json()["rating"] == before


def test_list_reviews_only_published_and_filters(client, db):
    response = client.get("/api/reviews", params={"provider_id": 1})
    assert response.status_code == 200
    body = response.json()
    assert body["reviews"]
    assert body["provider_rating"]["is_new"] is False
    assert body["provider_rating"]["review_count"] == len(body["reviews"])
    for r in body["reviews"]:
        assert r["provider_id"] == 1
        assert r["overall"] == (r["taste"] + r["portion"] + r["value"]) / 3
        assert r["student_name"] and r["meal_name"]
    # ProteinPot (id 8) has only 2 published reviews -> "New", never held ones
    new_provider = client.get("/api/reviews", params={"provider_id": 8}).json()
    assert new_provider["provider_rating"]["is_new"] is True
    assert new_provider["provider_rating"]["display"] == "New"
    assert len(new_provider["reviews"]) == 2
    # safety-held seed texts never appear in any public list
    everything = client.get("/api/reviews").json()["reviews"]
    assert len(everything) == 122
    assert all(
        r["text"] is None
        or not any(k in r["text"].lower() for k in ("insect", "hair in", "food poisoning"))
        for r in everything
    )
    assert client.get("/api/reviews", params={"provider_id": 999}).status_code == 404
    assert client.get("/api/reviews", params={"meal_id": 999}).status_code == 404
