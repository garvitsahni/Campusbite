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


def test_drop_payload_exposes_fee_closed_reason_and_viewer(client, aarav):
    _token, headers, student = aarav
    drops = client.get("/api/drops", params={"campus_id": 1}).json()
    assert all(d["delivery_fee_paise"] == 3000 for d in drops)
    assert all(d["simulated"] is True for d in drops)
    assert all(d["viewer"] is None for d in drops)
    by_key = {(d["status"], d["participants_count"]): d for d in drops}
    open_five = by_key[("open", 5)]
    locked = by_key[("locked", 4)]
    assert open_five["joinable"] is True
    assert open_five["join_block_reason"] is None
    assert locked["joinable"] is False
    assert locked["join_block_reason"] == "DROP_CLOSED"
    assert locked["join_block_message"] == "This drop is closed and no longer accepts joins."

    joined = client.get(f"/api/drops/{by_key[('open', 2)]['id']}", headers=headers)
    assert joined.status_code == 200
    viewer = joined.json()["viewer"]
    assert viewer is not None
    assert viewer["participant_id"] > 0
    assert viewer["order_id"] is None  # seeded Drop A predates the join-order flow
    assert len(viewer["items"]) == 1
    assert viewer["bill"]["subtotal_paise"] > 0
    assert joined.json()["joinable"] is False
    assert joined.json()["join_block_reason"] == "ALREADY_JOINED"
    assert joined.json()["join_block_message"] == "You have already joined this drop."

    # An invalid token must not turn the public read into a 401.
    ignored = client.get(
        f"/api/drops/{open_five['id']}", headers={"Authorization": "Bearer not-a-session"}
    )
    assert ignored.status_code == 200
    assert ignored.json()["viewer"] is None
    assert ignored.json()["joinable"] is True
    assert ignored.json()["campus_id"] == student["campus_id"]


def test_join_preview_matches_join_and_mutates_nothing(client, aarav, db):
    _token, headers, student = aarav
    drop_b = _drops_by_key(client)[("open", 5)]
    meal = client.get("/api/meals", params={"provider_id": 3}).json()[0]
    payload = {"items": [{"meal_id": meal["id"], "qty": 2}]}
    orders_before = db.query(Order).filter(Order.group_drop_id == drop_b["id"]).count()

    preview = client.post(
        f"/api/drops/{drop_b['id']}/join-preview", json=payload, headers=headers
    )
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert body["simulated"] is True
    assert body["allowed"] is True
    assert body["reason"] == ""
    assert body["participants_after_join"] == 6
    assert body["progress_after_join"] == {
        "current_tier_paise": 2000,
        "next_tier_paise": 3500,
        "participants_needed": 4,
    }
    assert body["subtotal_paise"] == meal["price_paise"] * 2
    assert body["discount_paise"] == 2000  # this join unlocks tier 2
    assert body["delivery_fee_paise"] == 3000
    assert body["delivery_fee_share_paise"] == 500  # 3000 / 6
    assert body["payable_paise"] == body["subtotal_paise"] - 2000 + 500
    assert body["wallet_total_before_paise"] == 8100
    assert body["wallet_applied_paise"] == min(8100, body["payable_paise"])
    assert body["payable_after_wallet_paise"] == (
        body["payable_paise"] - body["wallet_applied_paise"]
    )
    assert body["wallet_total_after_paise"] == (
        8100 - body["wallet_applied_paise"]
    )

    # Read-only: still 5 participants, no order, and the student is not a viewer yet.
    unchanged = client.get(f"/api/drops/{drop_b['id']}", headers=headers).json()
    assert unchanged["participants_count"] == 5
    assert unchanged["viewer"] is None
    assert db.query(Order).filter(Order.group_drop_id == drop_b["id"]).count() == orders_before

    joined = client.post(
        f"/api/drops/{drop_b['id']}/join", json=payload, headers=headers
    )
    assert joined.status_code == 200, joined.text
    result = joined.json()
    assert result["bill"] == {
        "participant_id": result["participant_id"],
        "subtotal_paise": body["subtotal_paise"],
        "discount_paise": body["discount_paise"],
        "delivery_fee_share_paise": body["delivery_fee_share_paise"],
        "payable_paise": body["payable_paise"],
    }
    assert result["wallet_applied_paise"] == body["wallet_applied_paise"]
    assert result["payable_after_wallet_paise"] == body["payable_after_wallet_paise"]
    assert result["drop"]["participants_count"] == 6
    assert result["drop"]["viewer"]["participant_id"] == result["participant_id"]

    after = client.get(f"/api/drops/{drop_b['id']}", headers=headers).json()
    assert after["participants_count"] == 6
    assert after["viewer"]["order_id"] == result["order_id"]
    assert after["viewer"]["order_status"] == "placed"
    assert after["viewer"]["items"] == [
        {
            "meal_id": meal["id"],
            "meal_name": meal["name"],
            "qty": 2,
            "price_paise": meal["price_paise"],
        }
    ]

    again = client.post(
        f"/api/drops/{drop_b['id']}/join-preview", json=payload, headers=headers
    )
    assert again.status_code == 200
    assert again.json()["allowed"] is False
    assert again.json()["reason"] == "ALREADY_JOINED"


def test_join_preview_closed_drop_and_invalid_meal(client, aarav):
    _token, headers, _student = aarav
    drop_c = _drops_by_key(client)[("locked", 4)]
    meal = client.get("/api/meals", params={"provider_id": drop_c["provider_id"]}).json()[0]
    closed = client.post(
        f"/api/drops/{drop_c['id']}/join-preview",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},
        headers=headers,
    )
    assert closed.status_code == 200, closed.text
    body = closed.json()
    assert body["allowed"] is False
    assert body["reason"] == "DROP_CLOSED"
    assert body["message"] == "This drop is closed and no longer accepts joins."
    assert body["subtotal_paise"] == 0
    assert body["participants_after_join"] == 4

    drop_b = _drops_by_key(client)[("open", 5)]
    wrong_meal = client.get("/api/meals", params={"provider_id": 1}).json()[0]
    invalid = client.post(
        f"/api/drops/{drop_b['id']}/join-preview",
        json={"items": [{"meal_id": wrong_meal["id"], "qty": 1}]},
        headers=headers,
    )
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"] == "INVALID_MEAL"
    assert client.post(
        f"/api/drops/{drop_b['id']}/join-preview",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},
    ).status_code == 401

    meera = client.post(
        "/api/auth/verify-email",
        json={"campus_id": 2, "email": "meera@dit.edu.example"},
    ).json()
    other_campus = client.post(
        f"/api/drops/{drop_b['id']}/join-preview",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},
        headers={"Authorization": f"Bearer {meera['token']}"},
    )
    assert other_campus.status_code == 404


def test_advance_drop_viewer_reports_simulated_delivery(client, aarav):
    _token, headers, _student = aarav
    drop_b = _drops_by_key(client)[("open", 5)]
    meal = client.get("/api/meals", params={"provider_id": 3}).json()[0]
    client.post(
        f"/api/drops/{drop_b['id']}/join",
        json={"items": [{"meal_id": meal["id"], "qty": 1}]},
        headers=headers,
    )
    for _ in range(3):
        assert client.post(f"/api/admin/drops/{drop_b['id']}/advance").status_code == 200
    detail = client.get(f"/api/drops/{drop_b['id']}", headers=headers).json()
    assert detail["status"] == "collected"
    assert detail["joinable"] is False
    assert detail["viewer"]["order_status"] == "delivered"
    assert detail["viewer"]["delivered_at"] == "2026-12-16T06:30:00"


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
    error = response.json()["error"]
    assert error["code"] == "REVIEW_NOT_ELIGIBLE"
    assert "within 72 hours" in error["message"]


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
    assert "Sent to the food-safety reporting channel" in body["message"]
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


def test_review_candidates_requires_auth(client):
    response = client.get("/api/reviews/candidates")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"


def test_review_candidates_lists_delivered_items_with_eligibility(client, aarav, db):
    _token, headers, student = aarav
    response = client.get("/api/reviews/candidates", headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["review_window_hours"] == 72
    candidates = body["candidates"]
    assert candidates

    delivered = [candidate["delivered_at"] for candidate in candidates]
    assert delivered == sorted(delivered, reverse=True)

    own_item_ids = {
        item_id
        for (item_id,) in db.query(OrderItem.id)
        .join(Order, OrderItem.order_id == Order.id)
        .filter(Order.student_id == student["id"], Order.delivered_at.is_not(None))
        .all()
    }
    assert {candidate["order_item_id"] for candidate in candidates} == own_item_ids

    eligible = [candidate for candidate in candidates if candidate["eligible"]]
    ineligible = [candidate for candidate in candidates if not candidate["eligible"]]
    assert eligible and ineligible
    for candidate in eligible:
        assert candidate["reason"] == "ok"
        assert candidate["already_reviewed"] is False
        assert candidate["review_status"] is None
        assert candidate["meal_name"] and candidate["provider_name"]
    for candidate in ineligible:
        assert candidate["reason"] == "REVIEW_NOT_ELIGIBLE"

    chosen = eligible[0]
    created = client.post(
        "/api/reviews",
        json={
            "order_item_id": chosen["order_item_id"],
            "taste": 5,
            "portion": 4,
            "value": 5,
            "text": "Great meal",
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text

    refreshed = client.get("/api/reviews/candidates", headers=headers).json()
    match = next(
        candidate
        for candidate in refreshed["candidates"]
        if candidate["order_item_id"] == chosen["order_item_id"]
    )
    assert match["eligible"] is False
    assert match["reason"] == "REVIEW_NOT_ELIGIBLE"
    assert match["already_reviewed"] is True
    assert match["review_status"] == "published"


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
