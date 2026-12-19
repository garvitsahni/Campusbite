"""API tests: subscription quote/create/me, skip, pause (happy path + key rejections)."""

from __future__ import annotations

from datetime import datetime, timedelta

from app.models import Meal, MealInstance, Order, OrderItem, Review, Subscription, SubscriptionItem

MONDAY = "2026-12-21"  # a Monday
LUNCH_DAL = 4  # provider 1 (Maa Ka Tiffin Co.): Dal Tadka Thali 9000 paise
DINNER_MIX = 8  # provider 1: Mix Veg Roti Combo 9500 paise


def _quote_payload(term_days=28, start_date=MONDAY):
    return {
        "term_days": term_days,
        "start_date": start_date,
        "items": [
            {"meal_id": LUNCH_DAL, "weekdays": [0, 1, 2, 3, 4]},
            {"meal_id": DINNER_MIX, "weekdays": [0, 1, 2, 3, 4]},
        ],
    }


def _instance_id(db, subscription_id: int, date: str, slot: str) -> int:
    rows = (
        db.query(MealInstance.id, Meal.slot)
        .join(SubscriptionItem, MealInstance.subscription_item_id == SubscriptionItem.id)
        .join(Meal, SubscriptionItem.meal_id == Meal.id)
        .filter(
            SubscriptionItem.subscription_id == subscription_id,
            MealInstance.date == datetime.fromisoformat(date).date(),
            Meal.slot == slot,
        )
        .all()
    )
    assert len(rows) == 1, rows
    return rows[0][0]


def test_quote_28_day_plan_exact_amounts(client):
    response = client.post("/api/subscriptions/quote", json=_quote_payload(28))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["discount_bps"] == 1000
    assert body["gross_paise"] == 370000
    assert body["discount_paise"] == 37000
    assert body["net_paise"] == 333000
    assert body["end_date"] == "2027-01-17"
    assert [(l["meal_id"], l["occurrences"], l["gross_paise"]) for l in body["lines"]] == [
        (LUNCH_DAL, 20, 180000),
        (DINNER_MIX, 20, 190000),
    ]


def test_quote_7_day_plan_uses_5_percent(client):
    response = client.post("/api/subscriptions/quote", json=_quote_payload(7, "2026-12-14"))
    assert response.status_code == 200
    body = response.json()
    assert body["discount_bps"] == 500
    assert body["gross_paise"] == 92500  # 5 weekdays * (9000 + 9500)
    assert body["discount_paise"] == 4625
    assert body["net_paise"] == 87875


def test_quote_rejects_unknown_plan_and_meal(client):
    bad_plan = client.post("/api/subscriptions/quote", json=_quote_payload(14))
    assert bad_plan.status_code == 422
    assert bad_plan.json()["error"]["code"] == "VALIDATION_ERROR"
    payload = _quote_payload(7)
    payload["items"][0]["meal_id"] = 99999
    bad_meal = client.post("/api/subscriptions/quote", json=payload)
    assert bad_meal.status_code == 404
    assert bad_meal.json()["error"]["code"] == "NOT_FOUND"


def test_create_subscription_requires_auth(client):
    response = client.post("/api/subscriptions", json=_quote_payload())
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"


def test_create_subscription_creates_calendar_and_uses_wallet(client, aarav, db):
    _token, headers, student = aarav
    before = db.query(Subscription).filter(Subscription.student_id == student["id"]).count()
    response = client.post("/api/subscriptions", json=_quote_payload(), headers=headers)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["term_days"] == 28
    assert body["net_paise"] == 333000
    assert body["wallet_applied_paise"] == 8100  # seeded skip credit
    assert body["payable_paise"] == 324900
    assert body["status"] == "active"
    db.expire_all()
    created = db.get(Subscription, body["id"])
    assert created is not None
    item_count = (
        db.query(SubscriptionItem).filter(SubscriptionItem.subscription_id == created.id).count()
    )
    assert item_count == 10  # 2 meals x 5 weekdays
    inst_count = (
        db.query(MealInstance)
        .join(SubscriptionItem, MealInstance.subscription_item_id == SubscriptionItem.id)
        .filter(SubscriptionItem.subscription_id == created.id)
        .count()
    )
    assert inst_count == 40  # 2 meals x 20 weekday occurrences
    # wallet credit was spent, not duplicated
    old_sub = db.query(Subscription).filter(Subscription.student_id == student["id"], Subscription.id != created.id).one()
    assert old_sub.wallet_credit_paise == 0
    assert db.query(Subscription).filter(Subscription.student_id == student["id"]).count() == before + 1


def test_my_subscriptions_includes_calendar_and_wallet(client, aarav):
    _token, headers, _student = aarav
    response = client.get("/api/subscriptions/me", headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["wallet_credit_paise"] == 8100
    sub = body["subscriptions"][0]
    assert sub["term_days"] == 28
    assert sub["discount_bps"] == 1000
    assert sub["net_paise"] == sub["gross_paise"] - sub["discount_paise"]
    assert len(sub["items"]) == 10
    assert len(sub["instances"]) == 40
    statuses = {i["status"] for i in sub["instances"]}
    assert "delivered" in statuses and "skipped" in statuses and "scheduled" in statuses
    skipped = [i for i in sub["instances"] if i["status"] == "skipped"]
    assert len(skipped) == 1 and skipped[0]["credit_paise"] == 8100
    # seeded meal dates are ordered
    dates = [i["date"] for i in sub["instances"]]
    assert dates == sorted(dates)
    assert client.get("/api/subscriptions/me").status_code == 401


def test_skip_before_cutoff_earns_credit_and_updates_wallet(client, aarav, db):
    _token, headers, student = aarav
    sub_id = db.query(Subscription).filter(Subscription.student_id == student["id"]).one().id
    tomorrow_lunch = _instance_id(db, sub_id, "2026-12-17", "lunch")
    response = client.post(f"/api/meal-instances/{tomorrow_lunch}/skip", headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "skipped"
    assert body["credit_paise"] == 8100  # 9000 - 900
    assert body["wallet_credit_paise"] == 8100 + 8100
    db.expire_all()
    inst = db.get(MealInstance, tomorrow_lunch)
    assert inst.status == "skipped"
    assert inst.skipped_at == datetime(2026, 12, 16, 6, 30)


def test_skip_after_cutoff_allowed_with_zero_credit(client, aarav, db):
    _token, headers, student = aarav
    sub_id = db.query(Subscription).filter(Subscription.student_id == student["id"]).one().id
    # Today's lunch (07:30 UTC) is still ahead of NOW (06:30 UTC) but its cutoff passed.
    today_lunch = _instance_id(db, sub_id, "2026-12-16", "lunch")
    response = client.post(f"/api/meal-instances/{today_lunch}/skip", headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "skipped"
    assert body["credit_paise"] == 0
    assert body["wallet_credit_paise"] == 8100


def test_skip_past_delivered_meal_is_rejected(client, aarav, db):
    _token, headers, student = aarav
    sub_id = db.query(Subscription).filter(Subscription.student_id == student["id"]).one().id
    yesterday_lunch = _instance_id(db, sub_id, "2026-12-15", "lunch")
    response = client.post(f"/api/meal-instances/{yesterday_lunch}/skip", headers=headers)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "SKIP_PAST_MEAL"
    db.expire_all()
    assert db.get(MealInstance, yesterday_lunch).status == "delivered"


def test_skip_other_students_meal_is_404(client, aarav, db):
    _token, headers, _student = aarav
    other = db.query(Subscription).filter(Subscription.student_id != 1).first()
    inst = (
        db.query(MealInstance)
        .join(SubscriptionItem, MealInstance.subscription_item_id == SubscriptionItem.id)
        .filter(SubscriptionItem.subscription_id == other.id, MealInstance.status == "scheduled")
        .first()
    )
    response = client.post(f"/api/meal-instances/{inst.id}/skip", headers=headers)
    assert response.status_code == 404


def test_pause_seven_days_ok_then_cumulative_limit_rejects(client, aarav, db):
    _token, headers, student = aarav
    sub_id = db.query(Subscription).filter(Subscription.student_id == student["id"]).one().id
    first = client.post(
        f"/api/subscriptions/{sub_id}/pause",
        json={"start_date": MONDAY, "days": 7},
        headers=headers,
    )
    assert first.status_code == 200, first.text
    body = first.json()
    assert body["days_used_this_month"] == 7
    assert body["meals_paused"] == 10  # Mon-Fri x 2 meals scheduled that week
    expected_credit = 5 * 8100 + 5 * 8550  # lunch 9000-10%, dinner 9500-10%
    assert body["credit_paise"] == expected_credit == 83250
    assert body["wallet_credit_paise"] == 8100 + expected_credit
    db.expire_all()
    paused = (
        db.query(MealInstance)
        .join(SubscriptionItem, MealInstance.subscription_item_id == SubscriptionItem.id)
        .filter(SubscriptionItem.subscription_id == sub_id, MealInstance.status == "paused")
        .all()
    )
    assert len(paused) == 10

    second = client.post(
        f"/api/subscriptions/{sub_id}/pause",
        json={"start_date": "2026-12-28", "days": 1},
        headers=headers,
    )
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "PAUSE_LIMIT_EXCEEDED"


def test_pause_more_than_limit_rejected_without_changes(client, aarav, db):
    _token, headers, student = aarav
    sub_id = db.query(Subscription).filter(Subscription.student_id == student["id"]).one().id
    response = client.post(
        f"/api/subscriptions/{sub_id}/pause",
        json={"start_date": MONDAY, "days": 8},
        headers=headers,
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "PAUSE_LIMIT_EXCEEDED"
    db.expire_all()
    assert (
        db.query(MealInstance)
        .join(SubscriptionItem, MealInstance.subscription_item_id == SubscriptionItem.id)
        .filter(SubscriptionItem.subscription_id == sub_id, MealInstance.status == "paused")
        .count()
        == 0
    )
    assert db.get(Subscription, sub_id).wallet_credit_paise == 8100


def test_pause_other_students_subscription_is_404(client, aarav, db):
    _token, headers, _student = aarav
    other = db.query(Subscription).filter(Subscription.student_id != 1).first()
    response = client.post(
        f"/api/subscriptions/{other.id}/pause",
        json={"start_date": MONDAY, "days": 2},
        headers=headers,
    )
    assert response.status_code == 404


def _aarav_eligible_and_old_order_items(db, student_id: int) -> tuple[int, int]:
    """(eligible order_item_id within 72h, ineligible old order_item_id) from seeded deliveries."""
    now = datetime(2026, 12, 16, 6, 30)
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
    eligible = next(oid for delivered, oid in rows if now - delivered <= timedelta(hours=72))
    old = next(oid for delivered, oid in rows if now - delivered > timedelta(hours=72))
    return eligible, old


def test_review_helper_sanity(db, aarav):
    # keeps the helper honest: the seeded Aarav has both kinds of delivered meals
    _token, _headers, student = aarav
    eligible, old = _aarav_eligible_and_old_order_items(db, student["id"])
    item = db.get(OrderItem, eligible)
    assert item is not None
    assert db.query(Review).filter(Review.order_item_id == eligible).count() == 0
    assert db.get(OrderItem, old) is not None
