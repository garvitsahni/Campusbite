"""Deterministic, idempotent seed for the CampusBite prototype (docs/SEED_DATA_SPEC.md).

`python -m app.seed` clears every table and re-inserts the same dataset
(random seed 42; time-relative anchors use "now" so the demo always works).
"""

from __future__ import annotations

import random
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import Base, SessionLocal, engine
from app.models import (
    Campus,
    DropItem,
    DropParticipant,
    GroupDrop,
    Meal,
    MealInstance,
    Order,
    OrderItem,
    PickupPoint,
    Plan,
    Provider,
    ProviderCampus,
    Review,
    ReviewReport,
    Student,
    Subscription,
    SubscriptionItem,
)

SETTINGS = get_settings()
IST = ZoneInfo(SETTINGS.campus_timezone)
RNG_SEED = 42

CAMPUSES = [
    ("Dronacharya College of Engineering", "dronacharya.edu.example", "Gurugram"),
    ("Demo Institute of Technology", "dit.edu.example", "Pune"),
    ("Sample University", "sampleuni.edu.example", "Delhi"),
]

# name, kind, distance_m, campuses served (1-based), seed note
PROVIDERS = [
    ("Maa Ka Tiffin Co.", "tiffin", 350, [1, 2, 3], "Home-style tiffin thalis; heavy weekday lunch crowd"),
    ("Annapurna Mess & Tiffin", "mess", 500, [1, 2, 3], "Bulk-cooked mess classics near the main gate"),
    ("Spice Route Cloud Kitchen", "cloud_kitchen", 900, [1], "North Indian bowls cooked to order"),
    ("Tandoor Tales Cloud Kitchen", "cloud_kitchen", 1200, [1], "Tandoor and curry combos"),
    ("Wok & Roll Express", "cloud_kitchen", 800, [1], "Indo-Chinese quick bowls"),
    ("Chaat Chowk Corner", "restaurant", 600, [1], "Evening snack counter"),
    ("South Star Dosa House", "restaurant", 1100, [1], "Dosa and South Indian plates"),
    ("ProteinPot Kitchen", "cloud_kitchen", 700, [1], "Healthy-bowl kitchen; newly listed"),
    ("Deccan Dabba Co.", "tiffin", 450, [2], "Pune-style dabba service"),
    ("Pune Platter Cloud Kitchen", "cloud_kitchen", 950, [2], "Mixed platters and rice bowls"),
    ("Delhi Diner Express", "restaurant", 700, [3], "North Indian diner classics"),
    ("Yamuna Bowl Kitchen", "cloud_kitchen", 600, [3], "Rice bowls and rolls"),
]

# name, slot, diet, price_paise, calories, protein_g, carbs_g, fat_g, nutrition_source
MEAL_POOL = [
    ("Aloo Paratha Plate", "breakfast", "veg", 6000, 420, 12, 55, 14, "provider"),
    ("Poha & Sprouts Bowl", "breakfast", "veg", 4500, 320, 11, 48, 8, "provider"),
    ("Upma with Chutney", "breakfast", "veg", 4000, 300, None, 45, 9, "estimate"),
    ("Soya Chunk Curry Bowl", "lunch", "veg", 8000, 520, 32, 60, 16, "provider"),
    ("Dal Tadka Thali", "lunch", "veg", 9000, 600, 22, 80, 18, "provider"),
    ("Rajma Chawal Bowl", "lunch", "veg", 8500, 560, 20, 82, 12, "estimate"),
    ("Paneer Makhani Feast", "dinner", "veg", 22000, 780, 12, 70, 38, "provider"),
    ("Mix Veg Roti Combo", "dinner", "veg", 9500, 480, 15, 62, 16, "provider"),
    ("Palak Paneer Rice Bowl", "dinner", "veg", 13000, 610, 26, 66, 22, "provider"),
    ("Sprout Chaat Cup", "snack", "veg", 4000, 210, 10, 30, 5, "provider"),
    ("Grilled Corn Cup", "snack", "veg", 5000, 180, None, 34, 4, "estimate"),
    ("Soya Keema Pav", "lunch", "veg", 7500, 450, 28, 52, 12, "provider"),
    ("Egg Bhurji Toast", "breakfast", "egg", 7000, 430, 20, 40, 18, "provider"),
    ("Egg Curry Rice Bowl", "dinner", "egg", 11000, 590, 24, 70, 20, "estimate"),
    ("Chicken Rice Bowl", "lunch", "nonveg", 14000, 640, 36, 68, 20, "provider"),
    ("Butter Chicken Thali", "lunch", "nonveg", 18000, 820, 38, 70, 36, "estimate"),
    ("Chicken Curry Roti Combo", "dinner", "nonveg", 16000, 700, 40, 66, 24, "provider"),
    ("Fish Fry Rice Plate", "dinner", "nonveg", 17000, 610, 34, 58, 22, "provider"),
    ("Chicken Seekh Roll", "snack", "nonveg", 12000, 440, 28, 38, 18, "provider"),
    ("Mystery Meat Combo", "lunch", "nonveg", 15000, 500, None, 55, 18, "estimate"),
]
BREAKFAST = [0, 1, 2, 12]
LUNCH = [3, 4, 5, 11, 14, 15, 19]
DINNER = [6, 7, 8, 13, 16, 17]
SNACK = [9, 10, 18]

# Food photo path per MEAL_POOL entry (same order), served from
# frontend/public/food so the demo works offline.
MEAL_IMAGES = [
    "/food/meal-00.jpg",  # Aloo Paratha Plate
    "/food/meal-01.jpg",  # Poha & Sprouts Bowl
    "/food/meal-02.jpg",  # Upma with Chutney
    "/food/meal-03.jpg",  # Soya Chunk Curry Bowl
    "/food/meal-04.jpg",  # Dal Tadka Thali
    "/food/meal-05.jpg",  # Rajma Chawal Bowl
    "/food/meal-06.jpg",  # Paneer Makhani Feast
    "/food/meal-07.jpg",  # Mix Veg Roti Combo
    "/food/meal-08.jpg",  # Palak Paneer Rice Bowl
    "/food/meal-09.jpg",  # Sprout Chaat Cup
    "/food/meal-10.jpg",  # Grilled Corn Cup
    "/food/meal-11.jpg",  # Soya Keema Pav
    "/food/meal-12.jpg",  # Egg Bhurji Toast
    "/food/meal-13.jpg",  # Egg Curry Rice Bowl
    "/food/meal-14.jpg",  # Chicken Rice Bowl
    "/food/meal-15.jpg",  # Butter Chicken Thali
    "/food/meal-16.jpg",  # Chicken Curry Roti Combo
    "/food/meal-17.jpg",  # Fish Fry Rice Plate
    "/food/meal-18.jpg",  # Chicken Seekh Roll
    "/food/meal-19.jpg",  # Mystery Meat Combo
]
STUDENTS = [
    # campus(1-based), name, diet, monthly_budget_paise, protein_goal_g
    (1, "Aarav Sharma", "veg", 450000, 90),
    (1, "Diya Patel", "veg", 380000, 70),
    (1, "Rohan Mehta", "nonveg", 520000, 100),
    (1, "Sneha Iyer", "egg", 420000, 80),
    (1, "Kabir Singh", "nonveg", 600000, 110),
    (1, "Ananya Rao", "veg", 350000, 60),
    (2, "Meera Nair", "veg", 400000, 75),
    (2, "Arjun Deshmukh", "nonveg", 480000, 95),
    (3, "Isha Kapoor", "egg", 450000, 85),
    (3, "Vivaan Gupta", "nonveg", 500000, None),
]

PICKUP_POINTS = [
    (1, "Main Gate Pickup Desk"),
    (1, "Hostel Block C Porch"),
    (2, "Deccan Gate Kiosk"),
    (3, "North Campus Gate"),
]

# published review count per provider index (ProteinPot deliberately < 3 -> "New")
PUBLISHED_REVIEWS = [14, 12, 13, 11, 12, 10, 12, 2, 10, 10, 8, 8]
HELD_REVIEWS = {4: 1, 7: 1, 10: 1}
SAFETY_TEXTS = [
    "Found an insect in the curry today",
    "Hair in the dal, could not eat it",
    "Got food poisoning after eating dinner here",
]

TEXTS = {
    5: ["Loved the {dish}, ordering again", "Fresh, hot and filling", "Great taste for the price", "Generous portion, packed neatly"],
    4: ["Good food, arrived on time", "Tasty and filling", "Solid portion for the price", "Reliable weekday meal"],
    3: ["Decent, nothing special", "Okay for the price", "Fine, but a bit cold", "Average portion size"],
    2: ["Too salty today", "Portion felt small", "Not as fresh as usual"],
}


def _meal_dt_utc(meal_date: date, slot: str) -> datetime:
    hh, mm = (int(x) for x in SETTINGS.slot_times[slot].split(":"))
    local = datetime.combine(meal_date, time(hh, mm), tzinfo=IST)
    return local.astimezone(timezone.utc).replace(tzinfo=None)


def _ist_date(now_utc: datetime) -> date:
    return now_utc.replace(tzinfo=timezone.utc).astimezone(IST).date()


def _clear(session: Session) -> None:
    for table in reversed(Base.metadata.sorted_tables):
        session.execute(table.delete())
    session.flush()


def _net_price(price_paise: int, discount_bps: int) -> int:
    return price_paise - (price_paise * discount_bps) // 10_000


def _pick(indices: list[int], count: int, offset: int) -> list[int]:
    return [indices[(offset + k) % len(indices)] for k in range(count)]


def seed(session: Session, now: datetime | None = None) -> None:
    rng = random.Random(RNG_SEED)
    if now is None:
        now = datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)
    today = _ist_date(now)

    _clear(session)

    # --- campuses ---
    campuses = [
        Campus(name=name, email_domain=domain, city=city)
        for name, domain, city in CAMPUSES
    ]
    session.add_all(campuses)
    session.flush()

    # --- providers + campus links ---
    providers: list[Provider] = []
    for name, kind, distance_m, _served, note in PROVIDERS:
        providers.append(Provider(name=name, kind=kind, distance_m=distance_m, rating_seed_note=note))
    session.add_all(providers)
    session.flush()
    for p_idx, (_n, _k, _d, served, _note) in enumerate(PROVIDERS):
        for campus_no in served:
            session.add(ProviderCampus(provider_id=providers[p_idx].id, campus_id=campuses[campus_no - 1].id))
    session.flush()

    # --- meals: 13 per provider (2 breakfast, 4 lunch, 4 dinner, 3 snack) ---
    provider_meals: dict[int, list[Meal]] = {}
    for p_idx in range(len(providers)):
        chosen = (
            _pick(BREAKFAST, 2, p_idx)
            + _pick(LUNCH, 4, p_idx)
            + _pick(DINNER, 4, p_idx * 2)
            + _pick(SNACK, 3, 0)
        )
        meals: list[Meal] = []
        for m_idx in chosen:
            name, slot, diet, price, cal, protein, carbs, fat, source = MEAL_POOL[m_idx]
            meal = Meal(
                provider_id=providers[p_idx].id,
                name=name,
                slot=slot,
                diet=diet,
                price_paise=price,
                calories=cal,
                protein_g=protein,
                carbs_g=carbs,
                fat_g=fat,
                nutrition_source=source,
                image_url=MEAL_IMAGES[m_idx],
            )
            meals.append(meal)
        provider_meals[p_idx] = meals
        session.add_all(meals)
    session.flush()

    # --- plans ---
    plans = [
        Plan(name="7-day plan", term_days=7, discount_bps=SETTINGS.plan_discounts_bps[7]),
        Plan(name="28-day plan", term_days=28, discount_bps=SETTINGS.plan_discounts_bps[28]),
    ]
    session.add_all(plans)
    session.flush()
    plan_by_term = {p.term_days: p for p in plans}

    # --- students ---
    students: list[Student] = []
    campus_students: dict[int, list[Student]] = {c.id: [] for c in campuses}
    for campus_no, name, diet, budget, protein_goal in STUDENTS:
        campus = campuses[campus_no - 1]
        local = f"{name.split()[0].lower()}@{campus.email_domain}"
        student = Student(
            campus_id=campus.id,
            name=name,
            email=local,
            diet=diet,
            monthly_budget_paise=budget,
            protein_goal_g=protein_goal,
            verified_at=now - timedelta(days=20),
        )
        students.append(student)
        session.add(student)
    session.flush()
    for s in students:
        campus_students[s.campus_id].append(s)
    by_name = {s.name: s for s in students}
    aarav = by_name["Aarav Sharma"]

    # --- subscriptions + meal instances + minted orders ---
    def meal_for(provider_idx: int, slot: str, diet: str) -> Meal:
        options = [m for m in provider_meals[provider_idx] if m.slot == slot]
        exact = [m for m in options if m.diet == diet]
        veg = [m for m in options if m.diet == "veg"]
        return (exact or veg or options)[0]

    def add_order(student: Student, source: str, placed: datetime, delivered: datetime | None, items: list[tuple[Meal, int, int]], group_drop_id: int | None = None) -> Order:
        order = Order(student_id=student.id, source=source, status="delivered" if delivered else "placed", placed_at=placed, delivered_at=delivered, group_drop_id=group_drop_id)
        session.add(order)
        session.flush()
        for meal, qty, price in items:
            session.add(OrderItem(order_id=order.id, meal_id=meal.id, qty=qty, price_paise=price))
        session.flush()
        return order

    def build_subscription(student: Student, plan: Plan, start: date, provider_idx: int) -> Subscription:
        sub = Subscription(student_id=student.id, plan_id=plan.id, start_date=start, status="active", wallet_credit_paise=0)
        session.add(sub)
        session.flush()
        lunch_meal = meal_for(provider_idx, "lunch", student.diet)
        dinner_meal = meal_for(provider_idx, "dinner", student.diet)
        is_demo = student.id == aarav.id
        if is_demo:
            lunch_meal = provider_meals[0][3]  # Dal Tadka Thali (veg lunch)
            dinner_meal = provider_meals[0][7]  # Mix Veg Roti Combo (veg dinner)
        items: list[SubscriptionItem] = []
        for weekday in range(5):
            for meal in (lunch_meal, dinner_meal):
                items.append(SubscriptionItem(subscription_id=sub.id, meal_id=meal.id, weekday=weekday))
        session.add_all(items)
        session.flush()

        meal_by_id = {m.id: m for m in provider_meals[provider_idx] + [lunch_meal, dinner_meal]}
        past: list[tuple[MealInstance, datetime, int]] = []
        wallet = 0
        for day_offset in range(plan.term_days):
            d = start + timedelta(days=day_offset)
            for item in items:
                if d.weekday() != item.weekday:
                    continue
                meal = meal_by_id[item.meal_id]
                dt = _meal_dt_utc(d, meal.slot)
                disc = plan.discount_bps
                inst = MealInstance(subscription_item_id=item.id, date=d, status="scheduled", skipped_at=None, credit_paise=0)
                session.add(inst)
                if dt <= now:
                    if is_demo:
                        inst.status = "delivered"
                    else:
                        roll = rng.random()
                        if roll < 0.08:
                            inst.status = "skipped"
                            inst.skipped_at = dt - timedelta(hours=SETTINGS.skip_cutoff_hours + 2)
                            inst.credit_paise = _net_price(meal.price_paise, disc)
                            wallet += inst.credit_paise
                        elif roll < 0.11:
                            inst.status = "missed"
                        else:
                            inst.status = "delivered"
                    past.append((inst, dt, meal.price_paise))
        session.flush()

        if is_demo:
            # one skipped meal with credit: a lunch 3rd from the most recent past lunch
            past_lunches = [
                (inst, dt, price) for inst, dt, price in past if _slot_of(inst, items, meal_by_id) == "lunch"
            ]
            skip_entry = past_lunches[-3]
            inst, dt, price = skip_entry
            inst.status = "skipped"
            inst.skipped_at = dt - timedelta(hours=SETTINGS.skip_cutoff_hours + 2)
            inst.credit_paise = _net_price(price, plan.discount_bps)
            wallet = inst.credit_paise

        for inst, dt, price in past:
            if inst.status != "delivered":
                continue
            meal_id = next(i.meal_id for i in items if i.id == inst.subscription_item_id)
            pos = {m.id: m for m in provider_meals[provider_idx] + [lunch_meal, dinner_meal]}
            meal = pos[meal_id]
            net = _net_price(price, plan.discount_bps)
            add_order(student, "subscription", dt - timedelta(hours=2), dt, [(meal, 1, net)])

        sub.wallet_credit_paise = wallet
        return sub

    def _slot_of(inst: MealInstance, items: list[SubscriptionItem], meal_by_id: dict[int, Meal]) -> str:
        meal_id = next(i.meal_id for i in items if i.id == inst.subscription_item_id)
        return meal_by_id[meal_id].slot

    # Aarav: active 28-day subscription starting 7 days ago
    aarav_sub = build_subscription(aarav, plan_by_term[28], today - timedelta(days=7), 0)
    # Other campus-1 students: longer history for the ops dashboard
    for s in campus_students[campuses[0].id]:
        if s.id != aarav.id:
            build_subscription(s, plan_by_term[28], today - timedelta(days=24), 1)
    # Other campuses: shorter history
    for s in campus_students[campuses[1].id]:
        build_subscription(s, plan_by_term[28], today - timedelta(days=10), 8)
    for s in campus_students[campuses[2].id]:
        build_subscription(s, plan_by_term[28], today - timedelta(days=10), 10)

    # --- individual orders + reviews ---
    def provider_campus_students(p_idx: int) -> list[Student]:
        campus_no = PROVIDERS[p_idx][3][0]
        # the demo student keeps a clean review history so the demo can post reviews
        return [s for s in campus_students[campuses[campus_no - 1].id] if s.id != aarav.id]

    def review_ratings(base: int) -> tuple[int, int, int]:
        clamp = lambda v: max(1, min(5, v))  # noqa: E731
        taste = clamp(base + rng.choice([-1, 0, 0, 0, 1]))
        portion = clamp(base + rng.choice([-1, 0, 0, 1]))
        value = clamp(base + rng.choice([-1, 0, 0, 0, 1]))
        return taste, portion, value

    held_review_index = 0
    for p_idx, pub_count in enumerate(PUBLISHED_REVIEWS):
        pool_students = provider_campus_students(p_idx)
        held_count = HELD_REVIEWS.get(p_idx, 0)
        total = pub_count + held_count + 2
        for k in range(total):
            student = pool_students[k % len(pool_students)]
            meal = provider_meals[p_idx][k % len(provider_meals[p_idx])]
            placed = now - timedelta(days=rng.randrange(0, 29), hours=rng.randrange(1, 8), minutes=rng.randrange(0, 60))
            delivered = placed + timedelta(minutes=45)
            order = add_order(student, "single", placed, delivered, [(meal, 1, meal.price_paise)])
            order_item = session.scalars(select(OrderItem).where(OrderItem.order_id == order.id)).first()
            assert order_item is not None
            if k < pub_count:
                base = rng.choices([5, 4, 3, 2], weights=[35, 40, 18, 7])[0]
                taste, portion, value = review_ratings(base)
                text: str | None = rng.choice(TEXTS[base]).format(dish=meal.name)
                if rng.random() < 0.15:
                    text = None
                session.add(
                    Review(
                        student_id=student.id,
                        order_item_id=order_item.id,
                        meal_id=meal.id,
                        taste=taste,
                        portion=portion,
                        value=value,
                        text=text,
                        status="published",
                        created_at=delivered + timedelta(hours=rng.randrange(1, 20)),
                    )
                )
            elif k < pub_count + held_count:
                report_text = SAFETY_TEXTS[held_review_index % len(SAFETY_TEXTS)]
                held_review_index += 1
                review = Review(
                    student_id=student.id,
                    order_item_id=order_item.id,
                    meal_id=meal.id,
                    taste=1,
                    portion=2,
                    value=1,
                    text=report_text,
                    status="held_for_safety",
                    created_at=delivered + timedelta(hours=2),
                )
                session.add(review)
                session.flush()
                session.add(ReviewReport(review_id=review.id, reason=f"Safety keyword matched: {report_text}", created_at=delivered + timedelta(hours=2)))
    session.flush()

    # one filler single order on every one of the last 30 days so charts are never empty
    all_campus1_students = campus_students[campuses[0].id]
    for day_ago in range(30):
        student = all_campus1_students[day_ago % len(all_campus1_students)]
        p_idx = day_ago % 8
        meal = provider_meals[p_idx][day_ago % len(provider_meals[p_idx])]
        placed = now - timedelta(days=day_ago, hours=1 + (day_ago % 5))
        add_order(student, "single", placed, placed + timedelta(minutes=40), [(meal, 1, meal.price_paise)])
    session.flush()

    # --- group drops ---
    pps = []
    for campus_no, name in PICKUP_POINTS:
        pp = PickupPoint(campus_id=campuses[campus_no - 1].id, name=name)
        session.add(pp)
        pps.append(pp)
    session.flush()
    c1_pp = [pps[0], pps[1]]
    others = [s for s in all_campus1_students if s.id != aarav.id]
    drop_meals = provider_meals[0]

    def make_drop(p_idx: int, status: str, cutoff: datetime, window_start: datetime, window_end: datetime, participants: list[Student], meal_picker) -> GroupDrop:
        drop = GroupDrop(
            provider_id=providers[p_idx].id,
            pickup_point_id=c1_pp[0].id,
            host_student_id=participants[0].id if participants else None,
            window_start=window_start,
            window_end=window_end,
            cutoff_at=cutoff,
            status=status,
        )
        session.add(drop)
        session.flush()
        for j, student in enumerate(participants):
            joined = cutoff - timedelta(hours=3, minutes=10 * j)
            if joined > now - timedelta(minutes=15):
                joined = now - timedelta(minutes=15)
            part = DropParticipant(drop_id=drop.id, student_id=student.id, joined_at=joined)
            session.add(part)
            session.flush()
            meal = meal_picker(j, student)
            session.add(DropItem(participant_id=part.id, meal_id=meal.id, qty=1 + (j % 2)))
        return drop

    # Drop A: OPEN, 2 participants (Aarav + Diya) -> 1 more joiner unlocks tier 1
    make_drop(
        0, "open", now + timedelta(hours=2), now + timedelta(hours=3), now + timedelta(hours=4),
        [aarav, by_name["Diya Patel"]],
        lambda j, s: drop_meals[2 + j],
    )
    # Drop B: OPEN, 5 participants -> 1 more joiner (Aarav) unlocks tier 2
    make_drop(
        2, "open", now + timedelta(hours=4), now + timedelta(hours=5), now + timedelta(hours=6),
        [by_name[n] for n in ("Diya Patel", "Rohan Mehta", "Sneha Iyer", "Kabir Singh", "Ananya Rao")],
        lambda j, s: provider_meals[2][j % len(provider_meals[2])],
    )
    # Drop C: LOCKED, 4 participants
    make_drop(
        3, "locked", now - timedelta(hours=1), now + timedelta(hours=1), now + timedelta(hours=2),
        [by_name[n] for n in ("Rohan Mehta", "Sneha Iyer", "Kabir Singh", "Ananya Rao")],
        lambda j, s: provider_meals[3][j % len(provider_meals[3])],
    )
    # Drop D: COLLECTED history, 4 participants, with minted drop orders
    d_participants = [by_name[n] for n in ("Diya Patel", "Rohan Mehta", "Sneha Iyer", "Kabir Singh")]
    collected_end = now - timedelta(days=2, hours=3)
    drop_d = make_drop(
        5, "collected", collected_end - timedelta(hours=2), collected_end - timedelta(hours=1), collected_end,
        d_participants,
        lambda j, s: provider_meals[5][j % len(provider_meals[5])],
    )
    session.flush()
    parts = session.scalars(select(DropParticipant).where(DropParticipant.drop_id == drop_d.id)).all()
    for part in parts:
        items = session.scalars(select(DropItem).where(DropItem.participant_id == part.id)).all()
        order_items = [(session.get(Meal, it.meal_id), it.qty, session.get(Meal, it.meal_id).price_paise) for it in items]
        add_order(session.get(Student, part.student_id), "drop", part.joined_at, collected_end, order_items, group_drop_id=drop_d.id)  # type: ignore[arg-type]

    session.commit()


def table_counts(session: Session) -> dict[str, int]:
    counts: dict[str, int] = {}
    for table in Base.metadata.sorted_tables:
        counts[table.name] = session.scalar(select(func.count()).select_from(table)) or 0
    return counts


def main() -> None:
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as session:
        seed(session)
        for name, count in table_counts(session).items():
            print(f"{name}: {count}")


if __name__ == "__main__":
    main()
