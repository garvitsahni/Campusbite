"""Ops dashboard tests: every metric equals an independent SQL aggregate.

The expected values below are computed with raw SQLite SQL and the business
formulas re-implemented in the test, never by calling `services.ops`.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta

from sqlalchemy import text

from app.config import get_settings

NOW = datetime(2026, 12, 16, 6, 30)


def _raw_counts(conn, table: str) -> int:
    return int(conn.execute(text(f"SELECT COUNT(*) FROM {table}")).scalar_one())


def test_ops_metrics_equal_independent_sql_aggregates(client, engine):
    settings = get_settings()
    response = client.get("/api/ops/metrics")
    assert response.status_code == 200, response.text
    body = response.json()

    today = NOW.date()
    start = today - timedelta(days=settings.ops_window_days - 1)
    days = [start + timedelta(days=offset) for offset in range(settings.ops_window_days)]

    with engine.connect() as conn:
        # --- orders per day ---
        order_rows = conn.execute(
            text(
                """
                SELECT date(placed_at) AS day,
                       COUNT(*) AS orders,
                       SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered
                FROM orders
                WHERE date(placed_at) BETWEEN :start AND :today
                GROUP BY date(placed_at)
                """
            ),
            {"start": start.isoformat(), "today": today.isoformat()},
        ).all()
        orders_by_day = {
            day: (int(orders), int(delivered)) for day, orders, delivered in order_rows
        }
        instance_rows = conn.execute(
            text(
                """
                SELECT date, status, COUNT(*)
                FROM meal_instances
                WHERE date BETWEEN :start AND :today
                  AND status IN ('skipped', 'missed')
                GROUP BY date, status
                """
            ),
            {"start": start.isoformat(), "today": today.isoformat()},
        ).all()
        instance_counts = {
            (day, status): int(count) for day, status, count in instance_rows
        }

        expected_orders_per_day = []
        for day in days:
            orders, delivered = orders_by_day.get(day.isoformat(), (0, 0))
            expected_orders_per_day.append(
                {
                    "date": day.isoformat(),
                    "orders": orders,
                    "delivered": delivered,
                    "skipped": instance_counts.get((day.isoformat(), "skipped"), 0),
                    "missed": instance_counts.get((day.isoformat(), "missed"), 0),
                }
            )
        assert body["orders_per_day"] == expected_orders_per_day
        assert len(body["orders_per_day"]) == settings.ops_window_days
        assert body["orders_per_day"][0]["date"] == start.isoformat()
        assert body["orders_per_day"][-1]["date"] == today.isoformat()
        assert sum(point["orders"] for point in body["orders_per_day"]) > 0
        assert any(point["skipped"] > 0 for point in body["orders_per_day"])
        assert any(point["missed"] > 0 for point in body["orders_per_day"])

        # --- subscription utilization % and skip rate % ---
        status_rows = conn.execute(
            text(
                """
                SELECT status, COUNT(*)
                FROM meal_instances
                WHERE status IN ('delivered', 'skipped', 'missed', 'paused')
                GROUP BY status
                """
            )
        ).all()
        status_counts = {status: int(count) for status, count in status_rows}
        completed = sum(status_counts.values())
        expected_utilization = round(
            100.0 * status_counts.get("delivered", 0) / completed, 1
        )
        expected_skip_rate = round(
            100.0 * status_counts.get("skipped", 0) / completed, 1
        )
        assert body["subscription_utilization_pct"] == expected_utilization
        assert body["skip_rate_pct"] == expected_skip_rate
        assert 0.0 <= body["skip_rate_pct"] < body["subscription_utilization_pct"] <= 100.0

        # --- drop fill rate % ---
        first_tier = min(threshold for threshold, _discount in settings.drop_tiers)
        drop_rows = conn.execute(
            text(
                """
                SELECT d.id, COUNT(p.id)
                FROM group_drops d
                LEFT JOIN drop_participants p ON p.drop_id = d.id
                GROUP BY d.id
                """
            )
        ).all()
        expected_fill = round(
            100.0
            * sum(1 for _drop_id, participants in drop_rows if participants >= first_tier)
            / len(drop_rows),
            1,
        )
        assert body["drop_fill_rate_pct"] == expected_fill

        # --- average Bayesian rating per provider (published reviews only) ---
        provider_rows = conn.execute(
            text(
                """
                SELECT p.id, p.name
                FROM providers p
                ORDER BY p.id
                """
            )
        ).all()
        provider_campus_rows = conn.execute(
            text("SELECT provider_id, campus_id FROM provider_campuses")
        ).all()
        campuses_by_provider: dict[int, set[int]] = defaultdict(set)
        providers_by_campus: dict[int, set[int]] = defaultdict(set)
        for provider_id, campus_id in provider_campus_rows:
            campuses_by_provider[provider_id].add(campus_id)
            providers_by_campus[campus_id].add(provider_id)
        published_rows = conn.execute(
            text(
                """
                SELECT m.provider_id, r.taste, r.portion, r.value
                FROM reviews r
                JOIN meals m ON m.id = r.meal_id
                WHERE r.status = 'published'
                """
            )
        ).all()
        published_by_provider: dict[int, list[float]] = defaultdict(list)
        for provider_id, taste, portion, value in published_rows:
            published_by_provider[provider_id].append((taste + portion + value) / 3.0)

        expected_ratings = []
        for provider_id, provider_name in provider_rows:
            peer_ids: set[int] = set()
            for campus_id in campuses_by_provider[provider_id]:
                peer_ids |= providers_by_campus[campus_id]
            peer_ids.add(provider_id)
            peer_ratings = [
                score
                for peer_id in peer_ids
                for score in published_by_provider.get(peer_id, [])
            ]
            campus_mean = (
                sum(peer_ratings) / len(peer_ratings) if peer_ratings else 0.0
            )
            ratings = published_by_provider.get(provider_id, [])
            count = len(ratings)
            if count < settings.min_reviews_for_score:
                rating = None
            else:
                score = (
                    settings.bayes_prior_count * campus_mean + sum(ratings)
                ) / (settings.bayes_prior_count + count)
                rating = round(score, 2)
            expected_ratings.append(
                {
                    "provider_id": provider_id,
                    "provider_name": provider_name,
                    "rating": rating,
                    "review_count": count,
                }
            )
        assert body["average_rating_by_provider"] == expected_ratings
        by_id = {item["provider_id"]: item for item in body["average_rating_by_provider"]}
        assert by_id[8]["rating"] is None
        assert by_id[8]["review_count"] == 2
        assert by_id[1]["rating"] is not None

        # --- held-for-safety review count ---
        expected_held = int(
            conn.execute(
                text("SELECT COUNT(*) FROM reviews WHERE status = 'held_for_safety'")
            ).scalar_one()
        )
        assert body["held_reviews_count"] == expected_held == 3

        # --- totals ---
        assert body["totals"] == {
            "students": _raw_counts(conn, "students"),
            "providers": _raw_counts(conn, "providers"),
            "subscriptions": _raw_counts(conn, "subscriptions"),
            "orders": _raw_counts(conn, "orders"),
            "meal_instances": _raw_counts(conn, "meal_instances"),
        }


def test_ops_moderation_lists_only_held_reviews(client, engine):
    response = client.get("/api/ops/moderation")
    assert response.status_code == 200, response.text
    held = response.json()
    assert len(held) == 3

    with engine.connect() as conn:
        held_ids = {
            review_id
            for (review_id,) in conn.execute(
                text("SELECT id FROM reviews WHERE status = 'held_for_safety'")
            ).all()
        }
    assert {item["review_id"] for item in held} == held_ids
    for item in held:
        assert item["meal_name"]
        assert item["provider_name"]
        assert item["student_name"]
        assert item["text"]
        assert item["report_reason"] and "Safety keyword" in item["report_reason"]
        assert item["reported_at"] is not None
        assert 1 <= item["taste"] <= 5 and 1 <= item["portion"] <= 5 and 1 <= item["value"] <= 5

    created = [item["created_at"] for item in held]
    assert created == sorted(created, reverse=True)

    public = client.get("/api/reviews").json()["reviews"]
    public_ids = {review["id"] for review in public}
    assert public_ids.isdisjoint(held_ids)
    assert all(
        review["text"] is None
        or not any(
            keyword in review["text"].lower()
            for keyword in ("insect", "hair in", "food poisoning")
        )
        for review in public
    )


def test_new_safety_review_joins_moderation_queue_and_increments_count(client, aarav):
    _token, headers, _student = aarav
    before_metrics = client.get("/api/ops/metrics").json()
    assert before_metrics["held_reviews_count"] == 3
    assert len(client.get("/api/ops/moderation").json()) == 3

    candidates = client.get("/api/reviews/candidates", headers=headers).json()["candidates"]
    eligible = next(candidate for candidate in candidates if candidate["eligible"])
    created = client.post(
        "/api/reviews",
        json={
            "order_item_id": eligible["order_item_id"],
            "taste": 1,
            "portion": 1,
            "value": 1,
            "text": "Found an insect in the box",
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    new_review_id = created.json()["review_id"]

    after_metrics = client.get("/api/ops/metrics").json()
    assert after_metrics["held_reviews_count"] == before_metrics["held_reviews_count"] + 1
    queue = client.get("/api/ops/moderation").json()
    assert len(queue) == 4
    assert any(item["review_id"] == new_review_id for item in queue)
    # Metrics do not change provider ratings or public reviews when a review is held.
    assert after_metrics["average_rating_by_provider"] == before_metrics["average_rating_by_provider"]
