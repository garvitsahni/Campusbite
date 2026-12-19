"""Subscriptions: quote, create, calendar, skip and pause (decisions from engines)."""

from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import clock
from app.config import get_settings
from app.engines import pricing as pricing_engine
from app.engines import subscription as subscription_engine
from app.errors import NOT_FOUND, PAUSE_LIMIT_EXCEEDED, SKIP_PAST_MEAL, AppError
from app.models import (
    Meal,
    MealInstance,
    PauseGrant,
    Plan,
    Provider,
    Student,
    Subscription,
    SubscriptionItem,
)
from app.schemas.subscriptions import (
    MealInstanceOut,
    PauseOut,
    PausePreviewOut,
    PauseRequest,
    QuoteItemIn,
    QuoteLineOut,
    QuoteOut,
    QuoteRequest,
    SkipOut,
    SkipPreviewOut,
    SubscriptionCreateOut,
    SubscriptionItemOut,
    SubscriptionMeItem,
    SubscriptionOut,
    SubscriptionsMeOut,
)

SLOT_ORDER = {"breakfast": 0, "lunch": 1, "snack": 2, "dinner": 3}


def _occurrence_counts(start_date: date, term_days: int, weekdays: list[int]) -> dict[int, int]:
    counts = pricing_engine.weekday_occurrences(start_date, term_days)
    return {wd: counts[wd] for wd in sorted(set(weekdays))}


def _plan_terms(term_days: int) -> pricing_engine.PlanTerms:
    try:
        return pricing_engine.plan_for_term(term_days)
    except ValueError as exc:
        raise AppError("VALIDATION_ERROR", str(exc), 422) from exc


def build_quote(db: Session, payload: QuoteRequest) -> QuoteOut:
    plan = _plan_terms(payload.term_days)
    meal_ids = [item.meal_id for item in payload.items]
    meals = {
        meal.id: meal
        for meal in db.scalars(select(Meal).where(Meal.id.in_(meal_ids)))
    }
    for item in payload.items:
        if item.meal_id not in meals:
            raise AppError(NOT_FOUND, f"Meal {item.meal_id} not found.", 404)
    priced = []
    for item in payload.items:
        counts = _occurrence_counts(payload.start_date, payload.term_days, item.weekdays)
        occurrences = sum(counts.values())
        if occurrences:
            priced.append(
                pricing_engine.PricedMeal(
                    meal_id=item.meal_id,
                    price_paise=meals[item.meal_id].price_paise,
                    occurrences=occurrences,
                )
            )
    quote = pricing_engine.quote(priced, plan)
    return QuoteOut(
        term_days=payload.term_days,
        start_date=payload.start_date,
        end_date=payload.start_date + timedelta(days=payload.term_days - 1),
        discount_bps=quote.discount_bps,
        gross_paise=quote.gross_paise,
        discount_paise=quote.discount_paise,
        net_paise=quote.net_paise,
        lines=[
            QuoteLineOut(
                meal_id=line.meal_id,
                name=meals[line.meal_id].name,
                price_paise=line.price_paise,
                occurrences=line.occurrences,
                gross_paise=line.gross_paise,
            )
            for line in quote.lines
        ],
    )


def apply_wallet_credit(
    db: Session, student_id: int, amount_paise: int, exclude_subscription_id: int | None = None
) -> int:
    """Spend up to `amount_paise` from the student's subscription wallets, earliest first."""
    if amount_paise <= 0:
        return 0
    stmt = (
        select(Subscription)
        .where(Subscription.student_id == student_id, Subscription.wallet_credit_paise > 0)
        .order_by(Subscription.id)
    )
    if exclude_subscription_id is not None:
        stmt = stmt.where(Subscription.id != exclude_subscription_id)
    remaining = amount_paise
    applied = 0
    for sub in db.scalars(stmt).all():
        if remaining <= 0:
            break
        take = min(sub.wallet_credit_paise, remaining)
        sub.wallet_credit_paise -= take
        applied += take
        remaining -= take
    return applied


def create_subscription(
    db: Session, student: Student, payload: QuoteRequest, now: datetime
) -> SubscriptionCreateOut:
    quote_out = build_quote(db, payload)
    plan = db.scalar(select(Plan).where(Plan.term_days == payload.term_days))
    if plan is None:
        raise AppError(NOT_FOUND, "Plan not found.", 404)
    end_date = quote_out.end_date
    subscription = Subscription(
        student_id=student.id,
        plan_id=plan.id,
        start_date=payload.start_date,
        status="active",
        wallet_credit_paise=0,
    )
    db.add(subscription)
    db.flush()

    for item in payload.items:
        counts = _occurrence_counts(payload.start_date, payload.term_days, item.weekdays)
        for weekday in counts:
            sub_item = SubscriptionItem(
                subscription_id=subscription.id,
                meal_id=item.meal_id,
                weekday=weekday,
            )
            db.add(sub_item)
            db.flush()
            day = payload.start_date
            while day <= end_date:
                if day.weekday() == weekday:
                    db.add(
                        MealInstance(
                            subscription_item_id=sub_item.id,
                            date=day,
                            status="scheduled",
                            skipped_at=None,
                            credit_paise=0,
                        )
                    )
                day += timedelta(days=1)
    db.flush()

    wallet_applied = apply_wallet_credit(
        db, student.id, quote_out.net_paise, exclude_subscription_id=subscription.id
    )
    db.commit()
    return SubscriptionCreateOut(
        id=subscription.id,
        status=subscription.status,
        term_days=plan.term_days,
        discount_bps=plan.discount_bps,
        start_date=subscription.start_date,
        end_date=end_date,
        wallet_credit_paise=subscription.wallet_credit_paise,
        gross_paise=quote_out.gross_paise,
        discount_paise=quote_out.discount_paise,
        net_paise=quote_out.net_paise,
        wallet_applied_paise=wallet_applied,
        payable_paise=quote_out.net_paise - wallet_applied,
    )


def _subscription_out(
    db: Session, sub: Subscription, plan: Plan
) -> tuple[SubscriptionOut, list[SubscriptionItem], list[MealInstance]]:
    items = list(
        db.scalars(
            select(SubscriptionItem)
            .where(SubscriptionItem.subscription_id == sub.id)
            .order_by(SubscriptionItem.id)
        )
    )
    instances = list(
        db.scalars(
            select(MealInstance)
            .join(SubscriptionItem, MealInstance.subscription_item_id == SubscriptionItem.id)
            .where(SubscriptionItem.subscription_id == sub.id)
            .order_by(MealInstance.date, MealInstance.id)
        )
    )
    plan_terms = pricing_engine.PlanTerms(term_days=plan.term_days, discount_bps=plan.discount_bps)
    priced = [
        pricing_engine.PricedMeal(
            meal_id=item.meal_id,
            price_paise=db.get(Meal, item.meal_id).price_paise,  # type: ignore[union-attr]
            occurrences=1,
        )
        for item in items
    ]
    quote = pricing_engine.quote(priced, plan_terms)
    out = SubscriptionOut(
        id=sub.id,
        status=sub.status,
        term_days=plan.term_days,
        discount_bps=plan.discount_bps,
        start_date=sub.start_date,
        end_date=sub.start_date + timedelta(days=plan.term_days - 1),
        wallet_credit_paise=sub.wallet_credit_paise,
        gross_paise=quote.gross_paise,
        discount_paise=quote.discount_paise,
        net_paise=quote.net_paise,
    )
    return out, items, instances


def get_my_subscriptions(db: Session, student: Student) -> SubscriptionsMeOut:
    subs = list(
        db.scalars(
            select(Subscription)
            .where(Subscription.student_id == student.id)
            .order_by(Subscription.id)
        )
    )
    out: list[SubscriptionMeItem] = []
    for sub in subs:
        plan = db.get(Plan, sub.plan_id)
        assert plan is not None
        base, items, instances = _subscription_out(db, sub, plan)
        item_out = []
        for item in items:
            meal = db.get(Meal, item.meal_id)
            assert meal is not None
            item_out.append(
                SubscriptionItemOut(
                    id=item.id,
                    meal_id=meal.id,
                    meal_name=meal.name,
                    slot=meal.slot,
                    weekday=item.weekday,
                    price_paise=meal.price_paise,
                )
            )
        item_by_id = {item.id: item for item in items}
        instance_out = []
        for inst in instances:
            item = item_by_id[inst.subscription_item_id]
            meal = db.get(Meal, item.meal_id)
            provider = db.get(Provider, meal.provider_id)  # type: ignore[union-attr]
            instance_out.append(
                MealInstanceOut(
                    id=inst.id,
                    subscription_item_id=inst.subscription_item_id,
                    date=inst.date,
                    slot=meal.slot,  # type: ignore[union-attr]
                    meal_id=meal.id,  # type: ignore[union-attr]
                    meal_name=meal.name,  # type: ignore[union-attr]
                    provider_name=provider.name,  # type: ignore[union-attr]
                    status=inst.status,
                    skipped_at=inst.skipped_at,
                    credit_paise=inst.credit_paise,
                )
            )
        instance_out.sort(key=lambda i: (i.date, SLOT_ORDER.get(i.slot, 9), i.id))
        out.append(
            SubscriptionMeItem(
                **base.model_dump(),
                items=item_out,
                instances=instance_out,
            )
        )
    return SubscriptionsMeOut(
        student_id=student.id,
        wallet_credit_paise=sum(s.wallet_credit_paise for s in subs),
        subscriptions=out,
    )


def _owned_subscription(db: Session, student: Student, subscription_id: int) -> Subscription:
    sub = db.get(Subscription, subscription_id)
    if sub is None or sub.student_id != student.id:
        raise AppError(NOT_FOUND, "Subscription not found.", 404)
    return sub


def _student_wallet_total(db: Session, student_id: int) -> int:
    """Total wallet credit across all of a student's subscriptions."""
    total = db.scalar(
        select(func.coalesce(func.sum(Subscription.wallet_credit_paise), 0)).where(
            Subscription.student_id == student_id
        )
    )
    return int(total or 0)


def _load_owned_instance(
    db: Session, student: Student, instance_id: int
) -> tuple[MealInstance, Subscription, Meal, Plan]:
    inst = db.get(MealInstance, instance_id)
    if inst is None:
        raise AppError(NOT_FOUND, "Meal not found.", 404)
    item = db.get(SubscriptionItem, inst.subscription_item_id)
    sub = db.get(Subscription, item.subscription_id) if item is not None else None
    if item is None or sub is None or sub.student_id != student.id:
        raise AppError(NOT_FOUND, "Meal not found.", 404)
    meal = db.get(Meal, item.meal_id)
    plan = db.get(Plan, sub.plan_id)
    assert meal is not None and plan is not None
    return inst, sub, meal, plan


def _skip_decision(
    inst: MealInstance, meal: Meal, plan: Plan, now: datetime
) -> subscription_engine.SkipDecision:
    return subscription_engine.decide_skip(
        subscription_engine.SkipRequest(
            status=inst.status,
            meal_datetime=clock.meal_datetime_utc(inst.date, meal.slot),
            skipped_at=now,
            price_paise=meal.price_paise,
            discount_bps=plan.discount_bps,
            now=now,
        )
    )


def preview_skip(
    db: Session, student: Student, instance_id: int, now: datetime
) -> SkipPreviewOut:
    """Read-only preview of the skip verdict for the confirm sheet."""
    inst, _sub, meal, plan = _load_owned_instance(db, student, instance_id)
    decision = _skip_decision(inst, meal, plan, now)
    provider = db.get(Provider, meal.provider_id)
    credit = decision.credit_paise if decision.allowed else 0
    wallet_before = _student_wallet_total(db, student.id)
    return SkipPreviewOut(
        instance_id=inst.id,
        allowed=decision.allowed,
        reason=decision.reason,
        meal_name=meal.name,
        meal_date=inst.date,
        slot=meal.slot,
        provider_name=provider.name if provider is not None else "",
        credit_paise=credit,
        wallet_total_before_paise=wallet_before,
        wallet_total_after_paise=wallet_before + credit,
    )


def skip_instance(db: Session, student: Student, instance_id: int, now: datetime) -> SkipOut:
    inst, sub, meal, plan = _load_owned_instance(db, student, instance_id)
    decision = _skip_decision(inst, meal, plan, now)
    if not decision.allowed:
        raise AppError(
            SKIP_PAST_MEAL,
            "This meal has already been delivered or its time has passed, so it cannot be skipped.",
            409,
        )
    inst.status = "skipped"
    inst.skipped_at = now
    inst.credit_paise = decision.credit_paise
    sub.wallet_credit_paise += decision.credit_paise
    db.commit()
    return SkipOut(
        instance_id=inst.id,
        status=inst.status,
        credit_paise=decision.credit_paise,
        wallet_credit_paise=sub.wallet_credit_paise,
    )


def _paused_days_in_month(db: Session, student_id: int, year: int, month: int) -> int:
    first = date(year, month, 1)
    last = date(year + (1 if month == 12 else 0), 1 if month == 12 else month + 1, 1) - timedelta(days=1)
    grants = db.scalars(
        select(PauseGrant)
        .join(Subscription, PauseGrant.subscription_id == Subscription.id)
        .where(Subscription.student_id == student_id)
    ).all()
    used = 0
    for grant in grants:
        grant_end = grant.start_date + timedelta(days=grant.days - 1)
        lo = max(grant.start_date, first)
        hi = min(grant_end, last)
        if lo <= hi:
            used += (hi - lo).days + 1
    return used


def _pausable_instances(
    db: Session, subscription_id: int, plan: Plan, start: date, end: date
) -> list[tuple[MealInstance, int]]:
    """Scheduled instances in [start, end] with the exact credit each one earns."""
    instances = db.scalars(
        select(MealInstance)
        .join(SubscriptionItem, MealInstance.subscription_item_id == SubscriptionItem.id)
        .where(
            SubscriptionItem.subscription_id == subscription_id,
            MealInstance.date >= start,
            MealInstance.date <= end,
            MealInstance.status == "scheduled",
        )
        .order_by(MealInstance.date, MealInstance.id)
    ).all()
    out: list[tuple[MealInstance, int]] = []
    for inst in instances:
        item = db.get(SubscriptionItem, inst.subscription_item_id)
        meal = db.get(Meal, item.meal_id)  # type: ignore[union-attr]
        credit = subscription_engine.pause_meal_credit(
            meal.price_paise, plan.discount_bps  # type: ignore[union-attr]
        )
        out.append((inst, credit))
    return out


def preview_pause(
    db: Session, student: Student, subscription_id: int, payload: PauseRequest
) -> PausePreviewOut:
    """Read-only preview of the pause verdict, limit and credit for the confirm sheet."""
    sub = _owned_subscription(db, student, subscription_id)
    settings = get_settings()
    plan = db.get(Plan, sub.plan_id)
    assert plan is not None
    used = _paused_days_in_month(db, student.id, payload.start_date.year, payload.start_date.month)
    decision = subscription_engine.decide_pause(
        subscription_engine.PauseRequest(days_requested=payload.days, paused_days_used_this_month=used)
    )
    start = payload.start_date
    end = start + timedelta(days=payload.days - 1)
    meals_paused = 0
    credit_total = 0
    if decision.allowed:
        pausable = _pausable_instances(db, sub.id, plan, start, end)
        meals_paused = len(pausable)
        credit_total = sum(credit for _inst, credit in pausable)
    wallet_before = _student_wallet_total(db, student.id)
    return PausePreviewOut(
        subscription_id=sub.id,
        allowed=decision.allowed,
        reason=decision.reason,
        start_date=start,
        end_date=end,
        days_requested=payload.days,
        days_used_this_month=used,
        days_after_this_month=decision.new_days_used,
        days_remaining_this_month=max(0, settings.max_pause_days_per_month - used),
        max_pause_days_per_month=settings.max_pause_days_per_month,
        meals_paused=meals_paused,
        credit_paise=credit_total,
        wallet_total_before_paise=wallet_before,
        wallet_total_after_paise=wallet_before + credit_total,
    )


def pause_subscription(
    db: Session, student: Student, subscription_id: int, payload: PauseRequest, now: datetime
) -> PauseOut:
    sub = _owned_subscription(db, student, subscription_id)
    settings = get_settings()
    plan = db.get(Plan, sub.plan_id)
    assert plan is not None
    used = _paused_days_in_month(db, student.id, payload.start_date.year, payload.start_date.month)
    decision = subscription_engine.decide_pause(
        subscription_engine.PauseRequest(days_requested=payload.days, paused_days_used_this_month=used)
    )
    if not decision.allowed:
        raise AppError(
            PAUSE_LIMIT_EXCEEDED,
            f"You can pause at most {settings.max_pause_days_per_month} days per calendar month "
            f"({used} already used this month).",
            409,
        )
    start = payload.start_date
    end = start + timedelta(days=payload.days - 1)
    pausable = _pausable_instances(db, sub.id, plan, start, end)
    credit_total = 0
    for inst, credit in pausable:
        inst.status = "paused"
        inst.skipped_at = now
        inst.credit_paise = credit
        credit_total += credit
    sub.wallet_credit_paise += credit_total
    db.add(
        PauseGrant(
            subscription_id=sub.id,
            start_date=start,
            days=payload.days,
            granted_at=now,
        )
    )
    db.commit()
    return PauseOut(
        subscription_id=sub.id,
        days_requested=payload.days,
        days_used_this_month=decision.new_days_used,
        meals_paused=len(pausable),
        credit_paise=credit_total,
        wallet_credit_paise=sub.wallet_credit_paise,
    )
