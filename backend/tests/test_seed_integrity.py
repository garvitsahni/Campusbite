"""Seed integrity tests — docs/SEED_DATA_SPEC.md "Integrity test" section."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import Base, make_engine
from app.models import (
    Campus,
    DropParticipant,
    GroupDrop,
    Meal,
    MealInstance,
    Order,
    OrderItem,
    Plan,
    Provider,
    ProviderCampus,
    Review,
    ReviewReport,
    Student,
    Subscription,
    SubscriptionItem,
)
from app.seed import IST, seed, table_counts

# Fixed "now": Wednesday 2026-12-16 12:00 IST (06:30 UTC).
NOW = datetime(2026, 12, 16, 6, 30)
SETTINGS = get_settings()


def _count(session: Session, model, *where) -> int:
    return session.scalar(select(func.count()).select_from(model).where(*where)) or 0


def _ist_day(dt: datetime) -> date:
    return dt.replace(tzinfo=timezone.utc).astimezone(IST).date()


@pytest.fixture(scope="module")
def db(tmp_path_factory):
    path = tmp_path_factory.mktemp("seed") / "test.db"
    engine = make_engine(f"sqlite:///{path}")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        seed(session, NOW)
        yield session


def test_every_meal_has_provider_and_provider_serves_a_campus(db):
    orphans = db.scalar(
        select(func.count())
        .select_from(Meal)
        .outerjoin(Provider, Meal.provider_id == Provider.id)
        .where(Provider.id.is_(None))
    )
    assert orphans == 0
    with_meal = db.scalar(
        select(func.count(func.distinct(Meal.provider_id)))
    )
    assert with_meal == _count(db, Provider)
    for provider in db.scalars(select(Provider)).all():
        assert _count(db, ProviderCampus, ProviderCampus.provider_id == provider.id) >= 1


def test_no_negative_prices_or_credits(db):
    assert db.scalar(select(func.min(Meal.price_paise))) >= 0
    assert db.scalar(select(func.min(OrderItem.price_paise))) >= 0
    assert db.scalar(select(func.min(MealInstance.credit_paise))) >= 0
    assert db.scalar(select(func.min(Subscription.wallet_credit_paise))) >= 0
    assert db.scalar(select(func.min(Student.monthly_budget_paise))) >= 0


def test_nutrition_values_within_sane_ranges(db):
    rows = db.execute(
        select(Meal.calories, Meal.protein_g, Meal.carbs_g, Meal.fat_g)
    ).all()
    assert rows
    for calories, protein_g, carbs_g, fat_g in rows:
        assert 50 <= calories <= 1500
        assert 0 <= carbs_g <= 150
        assert 0 <= fat_g <= 80
        if protein_g is not None:
            assert 0 <= protein_g <= 80
    assert any(protein_g is None for _c, protein_g, _cb, _f in rows)


def test_catalog_matches_seed_spec(db):
    assert _count(db, Campus) == 3
    campuses = {c.name: c.id for c in db.scalars(select(Campus)).all()}
    c1 = campuses["Dronacharya College of Engineering"]
    assert _count(db, ProviderCampus, ProviderCampus.campus_id == c1) == 8
    assert _count(db, ProviderCampus, ProviderCampus.campus_id == campuses["Demo Institute of Technology"]) == 4
    assert _count(db, ProviderCampus, ProviderCampus.campus_id == campuses["Sample University"]) == 4
    shared = db.scalar(
        select(func.count())
        .select_from(
            select(ProviderCampus.provider_id)
            .group_by(ProviderCampus.provider_id)
            .having(func.count() > 1)
            .subquery()
        )
    )
    assert shared == 2
    # 10-14 meals per provider, all priced 40-220 rupees
    counts = db.execute(select(Meal.provider_id, func.count()).group_by(Meal.provider_id)).all()
    assert len(counts) == 12
    assert all(10 <= n <= 14 for _pid, n in counts)
    assert 4000 <= db.scalar(select(func.min(Meal.price_paise))) <= 22000
    assert db.scalar(select(func.max(Meal.price_paise))) <= 22000
    # >= 12 meals <= Rs 100 with >= 20 g protein
    cheap_high = _count(
        db, Meal, Meal.price_paise <= 10000, Meal.protein_g >= 20
    )
    assert cheap_high >= 12
    # diet mix roughly 60/10/30
    total = _count(db, Meal)
    veg = _count(db, Meal, Meal.diet == "veg") / total
    egg = _count(db, Meal, Meal.diet == "egg") / total
    nonveg = _count(db, Meal, Meal.diet == "nonveg") / total
    assert 0.55 <= veg <= 0.65
    assert 0.05 <= egg <= 0.15
    assert 0.25 <= nonveg <= 0.35
    # nutrition source mix roughly 70/30
    estimate = _count(db, Meal, Meal.nutrition_source == "estimate") / total
    assert 0.25 <= estimate <= 0.35
    # winner and trap for protein-per-rupee
    def ratio(m: Meal) -> float:
        return m.protein_g / (m.price_paise / 100)
    ratios = [ratio(m) for m in db.scalars(select(Meal).where(Meal.protein_g.is_not(None))).all()]
    # grams of protein per rupee
    assert max(ratios) >= 0.35
    assert min(ratios) <= 0.06


def test_plans_match_config(db):
    plans = {p.term_days: p.discount_bps for p in db.scalars(select(Plan)).all()}
    assert plans == {7: 500, 28: 1000}


def test_demo_student_scenarios(db):
    aarav = db.scalar(select(Student).where(Student.name == "Aarav Sharma"))
    assert aarav is not None
    campus = db.get(Campus, aarav.campus_id)
    assert campus is not None and campus.name == "Dronacharya College of Engineering"
    assert aarav.diet == "veg"
    assert aarav.monthly_budget_paise == 450000
    assert aarav.protein_goal_g == 90
    assert _count(db, Student, Student.campus_id == campus.id) == 6

    # active 28-day subscription
    sub = db.scalar(
        select(Subscription).where(
            Subscription.student_id == aarav.id, Subscription.status == "active"
        )
    )
    assert sub is not None
    assert db.get(Plan, sub.plan_id).term_days == 28

    # one skipped meal with credit, wallet equals that credit
    skipped = db.scalars(
        select(MealInstance)
        .join(SubscriptionItem, MealInstance.subscription_item_id == SubscriptionItem.id)
        .where(SubscriptionItem.subscription_id == sub.id, MealInstance.status == "skipped")
    ).all()
    assert len(skipped) >= 1
    assert any(i.credit_paise > 0 and i.skipped_at is not None for i in skipped)
    assert sub.wallet_credit_paise == sum(i.credit_paise for i in skipped)
    from app.seed import _meal_dt_utc

    for inst in skipped:
        slot = db.execute(
            select(Meal.slot)
            .join(SubscriptionItem, SubscriptionItem.meal_id == Meal.id)
            .where(SubscriptionItem.id == inst.subscription_item_id)
        ).scalar_one()
        cutoff = _meal_dt_utc(inst.date, slot) - timedelta(hours=SETTINGS.skip_cutoff_hours)
        assert inst.skipped_at <= cutoff

    # delivered meals minted for review: one within 72h, one older than 72h
    delivered_orders = db.scalars(
        select(Order)
        .join(OrderItem, OrderItem.order_id == Order.id)
        .where(
            Order.student_id == aarav.id,
            Order.source == "subscription",
            Order.delivered_at.is_not(None),
        )
    ).all()
    assert delivered_orders
    eligible = [o for o in delivered_orders if NOW - timedelta(hours=72) <= o.delivered_at <= NOW]
    ineligible = [o for o in delivered_orders if o.delivered_at < NOW - timedelta(hours=72)]
    assert eligible, "expected a delivered meal within the review window"
    assert ineligible, "expected a delivered meal older than the review window"
    assert _count(db, Review, Review.student_id == aarav.id) == 0

    # joined exactly one open drop
    joined_open = _count(
        db,
        DropParticipant,
        DropParticipant.student_id == aarav.id,
    )
    open_join = db.execute(
        select(DropParticipant.id)
        .join(GroupDrop, DropParticipant.drop_id == GroupDrop.id)
        .where(DropParticipant.student_id == aarav.id, GroupDrop.status == "open")
    ).all()
    assert joined_open >= 1 and len(open_join) == 1


def test_group_drops(db):
    drops = db.scalars(select(GroupDrop).order_by(GroupDrop.id)).all()
    by_status = [(d.status, _count(db, DropParticipant, DropParticipant.drop_id == d.id)) for d in drops]
    assert by_status == [("open", 2), ("open", 5), ("locked", 4), ("collected", 4)]
    for drop in drops:
        assert drop.window_start < drop.window_end
        if drop.status == "open":
            assert drop.cutoff_at > NOW


def test_reviews_and_safety_routing(db):
    published = _count(db, Review, Review.status == "published")
    held = _count(db, Review, Review.status == "held_for_safety")
    assert 110 <= published <= 130
    assert held == 3
    assert _count(db, ReviewReport) == 3
    held_rows = db.scalars(select(Review).where(Review.status == "held_for_safety")).all()
    for review in held_rows:
        text = (review.text or "").lower()
        assert any(k in text for k in SETTINGS.safety_keywords)
        assert _count(db, ReviewReport, ReviewReport.review_id == review.id) == 1
        assert _count(db, Review, Review.id == review.id, Review.status == "published") == 0
    # every review has a distinct order item on a delivered order
    assert db.scalar(select(func.count(func.distinct(Review.order_item_id)))) == _count(db, Review)
    undelivered = db.scalar(
        select(func.count())
        .select_from(Review)
        .join(OrderItem, Review.order_item_id == OrderItem.id)
        .join(Order, OrderItem.order_id == Order.id)
        .where(Order.delivered_at.is_(None))
    )
    assert undelivered == 0
    # at least one provider has < 3 published reviews ("New" badge)
    per_provider = db.execute(
        select(Meal.provider_id, func.count(Review.id))
        .join(Review, Review.meal_id == Meal.id)
        .where(Review.status == "published")
        .group_by(Meal.provider_id)
    ).all()
    assert any(n < 3 for _pid, n in per_provider)


def test_orders_cover_last_30_days(db):
    days = {
        _ist_day(placed_at)
        for placed_at in db.scalars(select(Order.placed_at)).all()
    }
    expected = {_ist_day(NOW) - timedelta(days=d) for d in range(30)}
    assert expected <= days


def test_seed_twice_yields_identical_row_counts(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'idempotent.db'}")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        seed(session, NOW)
        first = table_counts(session)
        seed(session, NOW)
        second = table_counts(session)
    assert first == second
    assert first["meals"] == 156
    assert first["reviews"] == 125
