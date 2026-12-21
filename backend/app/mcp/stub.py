"""Local Stub implementation of the Swiggy Food MCP adapter.

Every response is deterministic and built from seeded CampusBite rows (plus
marketing-free config values such as the stub coupon). No network call is made
and no real Swiggy order is ever placed. All money is integer paise.
"""

from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from pydantic import ValidationError
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.engines import mcp_cart
from app.errors import INVALID_MEAL, NOT_FOUND, VALIDATION_ERROR, AppError
from app.mcp.base import McpAdapter
from app.models import (
    Campus,
    GroupDrop,
    Meal,
    McpCart,
    Order,
    OrderItem,
    PickupPoint,
    Provider,
    ProviderCampus,
    Student,
)
from app.schemas.mcp import (
    ApplyFoodCouponArgs,
    ApplyFoodCouponOut,
    CartItemArg,
    FetchFoodCouponsArgs,
    FetchFoodCouponsOut,
    GetAddressesArgs,
    GetAddressesOut,
    GetFoodCartArgs,
    GetRestaurantMenuArgs,
    GetRestaurantMenuOut,
    McpAddressOut,
    McpCartCapOut,
    McpCartItemOut,
    McpCartOut,
    McpCartPricingOut,
    McpCartRestaurantOut,
    McpCouponOut,
    McpCouponSectionOut,
    McpCouponSummaryOut,
    McpDishOut,
    McpMenuCategoryOut,
    McpMenuItemOut,
    McpMenuRestaurantOut,
    McpPaginationOut,
    McpResolutionOut,
    McpRestaurantOut,
    McpTrackedOrderOut,
    SearchRestaurantsArgs,
    SearchRestaurantsOut,
    TrackFoodOrderArgs,
    TrackFoodOrderOut,
    UpdateFoodCartArgs,
)
from app.services.catalog import provider_rating_for

SLOT_ORDER = ("breakfast", "lunch", "snack", "dinner")
SLOT_TITLES = {
    "breakfast": "Breakfast",
    "lunch": "Lunch",
    "snack": "Snacks",
    "dinner": "Dinner",
}
CAP_WARNING = "Cart total exceeds the Builders Club order cap. Reduce items before checkout."


def _page_count(total: int, page_size: int) -> int:
    if total <= 0:
        return 0
    return (total + page_size - 1) // page_size


class StubSwiggyMcpAdapter(McpAdapter):
    source = "stub"
    simulated = True

    def __init__(
        self, db: Session, settings: Settings, student: Student, now: datetime
    ) -> None:
        self.db = db
        self.settings = settings
        self.student = student
        self.now = now

    # --- lookup helpers -------------------------------------------------------

    def _meta(self) -> dict:
        return {"source": self.source, "simulated": self.simulated}

    def _campus(self, campus_id: int) -> Campus:
        campus = self.db.get(Campus, campus_id)
        if campus is None:
            raise AppError(NOT_FOUND, "Campus not found.", 404)
        return campus

    def _own_pickup_points(self) -> list[PickupPoint]:
        return list(
            self.db.scalars(
                select(PickupPoint)
                .where(PickupPoint.campus_id == self.student.campus_id)
                .order_by(PickupPoint.id)
            )
        )

    def _address_or_404(self, address_id: int) -> PickupPoint:
        pickup = self.db.get(PickupPoint, address_id)
        if pickup is None or pickup.campus_id != self.student.campus_id:
            raise AppError(NOT_FOUND, "Pickup address not found.", 404)
        return pickup

    def _restaurant_or_404(self, restaurant_id: int) -> Provider:
        provider = self.db.get(Provider, restaurant_id)
        if provider is None:
            raise AppError(NOT_FOUND, "Restaurant not found.", 404)
        return provider

    def _ensure_provider_on_campus(self, provider_id: int, campus_id: int) -> None:
        link = self.db.scalar(
            select(ProviderCampus).where(
                ProviderCampus.provider_id == provider_id,
                ProviderCampus.campus_id == campus_id,
            )
        )
        if link is None:
            raise AppError(
                NOT_FOUND, "Restaurant is not available at this pickup address.", 404
            )

    def _campus_for_address(
        self, address_id: int | None
    ) -> tuple[int, PickupPoint | None]:
        if address_id is None:
            return self.student.campus_id, None
        pickup = self._address_or_404(address_id)
        return pickup.campus_id, pickup

    def _provider_meals(self, provider_id: int) -> list[Meal]:
        meals = list(
            self.db.scalars(
                select(Meal).where(Meal.provider_id == provider_id).order_by(Meal.id)
            )
        )
        return sorted(
            meals,
            key=lambda m: (
                SLOT_ORDER.index(m.slot) if m.slot in SLOT_ORDER else len(SLOT_ORDER),
                m.id,
            ),
        )

    def _cuisines(self, provider: Provider) -> list[str]:
        return [provider.kind.replace("_", " ").title()]

    def _cost_for_two(self, meals: list[Meal]) -> int | None:
        if not meals:
            return None
        return min(meal.price_paise for meal in meals) * 2

    def _rating(self, provider_id: int) -> tuple[float | None, int]:
        rating = provider_rating_for(self.db, provider_id)
        return rating.score, rating.review_count

    # --- discover -------------------------------------------------------------

    def get_addresses(self, args: GetAddressesArgs) -> GetAddressesOut:
        campus = self._campus(self.student.campus_id)
        pickups = self._own_pickup_points()
        all_ids = [pickup.id for pickup in pickups]

        default_id: int | None = None
        clarification = False
        if args.explicitAddressId is not None:
            if args.explicitAddressId in all_ids:
                default_id = args.explicitAddressId
                resolution_source = "explicit_user_address"
            else:
                resolution_source = "requested_address_not_found"
                clarification = True
        elif args.selectedAddressId is not None:
            if args.selectedAddressId in all_ids:
                default_id = args.selectedAddressId
                resolution_source = "user_selected_address"
            else:
                resolution_source = "requested_address_not_found"
                clarification = True
        elif not all_ids:
            resolution_source = "no_saved_address"
            clarification = True
        elif len(all_ids) == 1:
            default_id = all_ids[0]
            resolution_source = "ranked_saved_address"
            clarification = False
        else:
            default_id = all_ids[0]
            resolution_source = "ranked_saved_address"
            clarification = True

        start = (args.page - 1) * args.pageSize
        page_rows = pickups[start : start + args.pageSize]
        addresses = [
            McpAddressOut(
                id=pickup.id,
                address_line=f"{pickup.name}, {campus.name}",
                phone_number=None,
                address_category="Campus Pickup",
                address_tag=campus.city,
            )
            for pickup in page_rows
        ]
        total = len(pickups)
        total_pages = _page_count(total, args.pageSize)
        return GetAddressesOut(
            addresses=addresses,
            pagination=McpPaginationOut(
                page=args.page,
                page_size=args.pageSize,
                total=total,
                total_pages=total_pages,
                has_more=start + len(addresses) < total,
            ),
            resolution=McpResolutionOut(
                default_address_id=default_id,
                resolution_source=resolution_source,
                needs_user_clarification=clarification,
                candidate_address_ids=all_ids,
            ),
            **self._meta(),
        )

    def search_restaurants(self, args: SearchRestaurantsArgs) -> SearchRestaurantsOut:
        campus_id, _pickup = self._campus_for_address(args.addressId)
        campus = self._campus(campus_id)
        term = args.query.strip().casefold()

        provider_ids = list(
            self.db.scalars(
                select(ProviderCampus.provider_id).where(
                    ProviderCampus.campus_id == campus_id
                )
            )
        )
        providers = list(
            self.db.scalars(
                select(Provider)
                .where(Provider.id.in_(provider_ids))
                .order_by(Provider.distance_m, Provider.id)
            )
        )
        meals_by_provider: dict[int, list[Meal]] = defaultdict(list)
        for meal in self.db.scalars(select(Meal).order_by(Meal.id)):
            meals_by_provider[meal.provider_id].append(meal)

        def provider_matches(provider: Provider) -> bool:
            haystacks = (
                provider.name.casefold(),
                provider.kind.casefold(),
                provider.kind.replace("_", " ").casefold(),
            )
            return any(term in value for value in haystacks)

        def meal_matches(meal: Meal) -> bool:
            if term in meal.name.casefold():
                return True
            slot = meal.slot.casefold()
            if term in slot or slot in term:
                return True
            if term in {"veg", "vegetarian"}:
                return meal.diet == "veg"
            if term in {"nonveg", "non-veg"}:
                return meal.diet == "nonveg"
            return term == meal.diet.casefold()

        matches: list[tuple[Provider, list[Meal], bool]] = []
        for provider in providers:
            its_meals = meals_by_provider.get(provider.id, [])
            p_match = provider_matches(provider)
            m_matches = [meal for meal in its_meals if meal_matches(meal)]
            if not (p_match or m_matches):
                continue
            included = its_meals if p_match else m_matches
            matches.append((provider, included, p_match))

        total = len(matches)
        page_size = max(1, self.settings.mcp_search_page_size)
        page_matches = matches[args.offset : args.offset + page_size]

        restaurants: list[McpRestaurantOut] = []
        dishes: list[McpDishOut] = []
        dish_limit = max(0, self.settings.mcp_dish_limit)
        for provider, included_meals, _p_match in page_matches:
            its_meals = meals_by_provider.get(provider.id, [])
            rating, review_count = self._rating(provider.id)
            restaurants.append(
                McpRestaurantOut(
                    id=provider.id,
                    name=provider.name,
                    cuisines=self._cuisines(provider),
                    avg_rating=rating,
                    total_ratings=review_count,
                    cost_for_two_paise=self._cost_for_two(its_meals),
                    area_name=campus.city,
                    distance_km=round(provider.distance_m / 1000, 2),
                    delivery_time_minutes=None,
                    veg=bool(its_meals) and all(m.diet == "veg" for m in its_meals),
                    offer=None,
                    image_url=None,
                    availability_status="OPEN",
                )
            )
            for meal in included_meals:
                if len(dishes) >= dish_limit:
                    break
                dishes.append(
                    McpDishOut(
                        id=meal.id,
                        name=meal.name,
                        price_paise=meal.price_paise,
                        is_veg=meal.diet == "veg",
                        description=None,
                        image_url=meal.image_url,
                        category=meal.slot,
                        in_stock=True,
                        restaurant_id=provider.id,
                        restaurant_name=provider.name,
                        restaurant_rating=rating,
                        restaurant_area_name=campus.city,
                        delivery_time_minutes=None,
                    )
                )

        has_more = bool(page_matches) and (args.offset + len(page_matches) < total)
        next_offset = args.offset + len(page_matches) if has_more else None
        return SearchRestaurantsOut(
            restaurants=restaurants,
            dishes=dishes,
            next_offset=next_offset,
            query=args.query.strip(),
            total_restaurants=total,
            has_more=has_more,
            **self._meta(),
        )

    def get_restaurant_menu(self, args: GetRestaurantMenuArgs) -> GetRestaurantMenuOut:
        provider = self._restaurant_or_404(args.restaurantId)
        campus_id, _pickup = self._campus_for_address(args.addressId)
        self._ensure_provider_on_campus(provider.id, campus_id)
        campus = self._campus(campus_id)
        meals = self._provider_meals(provider.id)
        rating, review_count = self._rating(provider.id)

        grouped: dict[str, list[Meal]] = defaultdict(list)
        for meal in meals:
            grouped[meal.slot].append(meal)
        ordered_slots = [slot for slot in SLOT_ORDER if grouped.get(slot)]
        all_categories = [
            McpMenuCategoryOut(
                title=SLOT_TITLES.get(slot, slot.title()),
                category_id=f"{provider.id}-{slot}",
                image_url=next(
                    (m.image_url for m in grouped[slot] if m.image_url), None
                ),
                total_items=len(grouped[slot]),
                has_more_items=False,
                items=[
                    McpMenuItemOut(
                        id=meal.id,
                        name=meal.name,
                        description=None,
                        price_paise=meal.price_paise,
                        in_stock=True,
                        is_veg=meal.diet == "veg",
                        is_bestseller=None,
                        image_url=meal.image_url,
                        has_variants=False,
                        has_addons=False,
                    )
                    for meal in grouped[slot]
                ],
            )
            for slot in ordered_slots
        ]
        total_categories = len(all_categories)
        start = (args.page - 1) * args.pageSize
        page_categories = all_categories[start : start + args.pageSize]
        has_more = start + len(page_categories) < total_categories
        return GetRestaurantMenuOut(
            restaurant=McpMenuRestaurantOut(
                id=provider.id,
                name=provider.name,
                city=campus.city,
                area_name=campus.name,
                cuisines=self._cuisines(provider),
                avg_rating=rating,
                total_ratings=review_count,
                cost_for_two_paise=self._cost_for_two(meals),
                is_open=True,
                address=campus.name,
                image_url=None,
            ),
            categories=page_categories,
            total_categories=total_categories,
            page=args.page,
            page_size=args.pageSize,
            has_more=has_more,
            **self._meta(),
        )

    # --- cart -----------------------------------------------------------------

    def _load_cart(self) -> McpCart | None:
        return self.db.get(McpCart, self.student.id)

    def _cart_id(self) -> str:
        return f"campusbite-cart-{self.student.id}"

    def _stored_items(self, cart: McpCart) -> list[CartItemArg]:
        try:
            raw = json.loads(cart.items_json or "[]")
        except (TypeError, ValueError):
            return []
        if not isinstance(raw, list):
            return []
        items: list[CartItemArg] = []
        for entry in raw:
            try:
                items.append(CartItemArg.model_validate(entry))
            except ValidationError:
                continue
        return items

    def _item_meals(self, items: list[CartItemArg]) -> dict[int, Meal]:
        ids = [item.menu_item_id for item in items]
        if not ids:
            return {}
        return {meal.id: meal for meal in self.db.scalars(select(Meal).where(Meal.id.in_(ids)))}

    def _compute_pricing(
        self, items: list[CartItemArg], coupon_code: str | None
    ) -> tuple[McpCartPricingOut, mcp_cart.CartPricing, dict[int, Meal]]:
        meals = self._item_meals(items)
        lines = [
            mcp_cart.CartLine(
                meal_id=item.menu_item_id,
                name=meals[item.menu_item_id].name,
                price_paise=meals[item.menu_item_id].price_paise,
                qty=item.quantity,
            )
            for item in items
            if item.menu_item_id in meals and item.quantity > 0
        ]
        delivery = self.settings.single_delivery_fee_paise if lines else 0
        pricing = mcp_cart.compute_cart_pricing(
            lines, delivery, coupon_code, self.settings
        )
        out = McpCartPricingOut(
            item_total_paise=pricing.item_total_paise,
            delivery_charge_paise=pricing.delivery_charge_paise,
            taxes_and_charges_paise=0,
            coupon_discount_paise=pricing.coupon_discount_paise,
            to_pay_paise=pricing.to_pay_paise,
        )
        return out, pricing, meals

    def _cap_out(self, to_pay_paise: int) -> McpCartCapOut:
        cap = mcp_cart.check_cart_cap(to_pay_paise, settings=self.settings)
        return McpCartCapOut(
            cap_paise=cap.cap_paise,
            exceeded=cap.exceeded,
            over_by_paise=cap.over_by_paise,
            warning=CAP_WARNING if cap.exceeded else None,
        )

    def _empty_cart_out(self) -> McpCartOut:
        pricing = McpCartPricingOut(
            item_total_paise=0,
            delivery_charge_paise=0,
            taxes_and_charges_paise=0,
            coupon_discount_paise=0,
            to_pay_paise=0,
        )
        return McpCartOut(
            cart_id=None,
            restaurant=None,
            items=[],
            item_count=0,
            pricing=pricing,
            coupon_code=None,
            coupon_discount_paise=0,
            cap=self._cap_out(0),
            **self._meta(),
        )

    def _cart_out(self, cart: McpCart | None) -> McpCartOut:
        if cart is None:
            return self._empty_cart_out()
        items = self._stored_items(cart)
        pricing_out, pricing, meals = self._compute_pricing(items, cart.coupon_code)
        if not items:
            return self._empty_cart_out()
        cart_items = [
            McpCartItemOut(
                menu_item_id=item.menu_item_id,
                name=meals[item.menu_item_id].name,
                image_url=meals[item.menu_item_id].image_url,
                quantity=item.quantity,
                is_veg=meals[item.menu_item_id].diet == "veg",
                unit_price_paise=meals[item.menu_item_id].price_paise,
                subtotal_paise=meals[item.menu_item_id].price_paise * item.quantity,
                final_price_paise=meals[item.menu_item_id].price_paise * item.quantity,
                in_stock=True,
            )
            for item in items
            if item.menu_item_id in meals
        ]
        provider = self.db.get(Provider, cart.restaurant_id)
        restaurant = McpCartRestaurantOut(
            id=cart.restaurant_id,
            name=cart.restaurant_name or (provider.name if provider else ""),
            area=None,
        )
        return McpCartOut(
            cart_id=self._cart_id(),
            restaurant=restaurant,
            items=cart_items,
            item_count=sum(item.quantity for item in cart_items),
            pricing=pricing_out,
            coupon_code=pricing.coupon_code,
            coupon_discount_paise=pricing.coupon_discount_paise,
            cap=self._cap_out(pricing.to_pay_paise),
            **self._meta(),
        )

    def update_food_cart(self, args: UpdateFoodCartArgs) -> McpCartOut:
        provider = self._restaurant_or_404(args.restaurantId)
        if args.addressId is not None:
            pickup = self._address_or_404(args.addressId)
            self._ensure_provider_on_campus(provider.id, pickup.campus_id)

        requested_ids = {item.menu_item_id for item in args.cartItems}
        meals: dict[int, Meal] = {}
        if requested_ids:
            meals = {
                meal.id: meal
                for meal in self.db.scalars(
                    select(Meal).where(Meal.id.in_(requested_ids))
                )
            }
        for item in args.cartItems:
            meal = meals.get(item.menu_item_id)
            if meal is None or meal.provider_id != provider.id:
                raise AppError(
                    INVALID_MEAL,
                    f"Meal {item.menu_item_id} is not on this restaurant's menu.",
                    400,
                )

        quantities: dict[int, int] = {}
        for item in args.cartItems:
            if item.quantity == 0:
                quantities.pop(item.menu_item_id, None)
                continue
            new_qty = quantities.get(item.menu_item_id, 0) + item.quantity
            if new_qty > 99:
                raise AppError(
                    VALIDATION_ERROR,
                    "Quantity for a meal cannot exceed 99.",
                    422,
                )
            quantities[item.menu_item_id] = new_qty

        existing = self._load_cart()
        if not quantities:
            if existing is not None:
                self.db.delete(existing)
                self.db.flush()
            return self._empty_cart_out()

        items = [
            CartItemArg(menu_item_id=meal_id, quantity=qty)
            for meal_id, qty in quantities.items()
        ]
        if existing is None:
            cart = McpCart(
                student_id=self.student.id,
                restaurant_id=provider.id,
                restaurant_name=args.restaurantName or provider.name,
                items_json="[]",
                coupon_code=None,
                updated_at=self.now,
            )
            self.db.add(cart)
            self.db.flush()
        else:
            cart = existing
            if cart.restaurant_id != provider.id:
                cart.coupon_code = None
                cart.restaurant_name = args.restaurantName or provider.name
            elif args.restaurantName:
                cart.restaurant_name = args.restaurantName
            cart.updated_at = self.now
        cart.restaurant_id = provider.id
        cart.items_json = json.dumps(
            [item.model_dump() for item in items], separators=(",", ":")
        )
        self.db.flush()
        return self._cart_out(cart)

    def get_food_cart(self, args: GetFoodCartArgs) -> McpCartOut:
        self._address_or_404(args.addressId)
        return self._cart_out(self._load_cart())

    def fetch_food_coupons(self, args: FetchFoodCouponsArgs) -> FetchFoodCouponsOut:
        provider = self._restaurant_or_404(args.restaurantId)
        pickup = self._address_or_404(args.addressId)
        self._ensure_provider_on_campus(provider.id, pickup.campus_id)

        configured = self.settings.mcp_coupon_code.strip()
        wanted = args.couponCode.strip() if args.couponCode else None
        coupons: list[McpCouponOut] = []
        if configured and (wanted is None or wanted.casefold() == configured.casefold()):
            cart = self._load_cart()
            item_total = 0
            if cart is not None and cart.restaurant_id == provider.id:
                items = self._stored_items(cart)
                lines = [
                    mcp_cart.CartLine(
                        meal_id=item.menu_item_id,
                        name="",
                        price_paise=meal.price_paise,
                        qty=item.quantity,
                    )
                    for item in items
                    if item.quantity > 0
                    for meal in [self.db.get(Meal, item.menu_item_id)]
                    if meal is not None
                ]
                item_total = mcp_cart.item_total_paise(lines)
            applicable = (
                cart is not None
                and cart.restaurant_id == provider.id
                and item_total >= self.settings.mcp_coupon_min_subtotal_paise
            )
            coupons.append(
                McpCouponOut(
                    id=configured,
                    applicable=applicable,
                    title=f"{configured} campus coupon",
                    subtitle="Stub coupon from local configuration.",
                    description="Flat cart discount when the item total meets the configured minimum.",
                    ribbon_text=None,
                    min_subtotal_paise=self.settings.mcp_coupon_min_subtotal_paise,
                    discount_paise=self.settings.mcp_coupon_discount_paise,
                )
            )
        sections = (
            [
                McpCouponSectionOut(
                    title="Coupons",
                    type="coupon",
                    coupons=coupons,
                )
            ]
            if coupons
            else []
        )
        applicable_count = sum(1 for coupon in coupons if coupon.applicable)
        return FetchFoodCouponsOut(
            status_message="Stub coupons from local configuration; not live Swiggy offers.",
            coupon_sections=sections,
            summary=McpCouponSummaryOut(
                total_coupons=len(coupons),
                applicable_coupons=applicable_count,
                sections_count=len(sections),
                filter_applied=None,
            ),
            **self._meta(),
        )

    def apply_food_coupon(self, args: ApplyFoodCouponArgs) -> ApplyFoodCouponOut:
        self._address_or_404(args.addressId)
        cart = self._load_cart()
        if cart is None or not self._stored_items(cart):
            raise AppError(
                "MCP_CART_EMPTY", "Cart is empty. Add items before applying a coupon.", 409
            )
        if args.cartId is not None and args.cartId != self._cart_id():
            raise AppError(
                "MCP_CART_MISMATCH",
                "Cart ID does not match the current cart.",
                409,
            )

        code = args.couponCode.strip()
        normalized = code.upper()
        items = self._stored_items(cart)
        _pricing, pricing, _meals = self._compute_pricing(items, None)
        discount = mcp_cart.coupon_discount_paise(
            pricing.item_total_paise, code, self.settings
        )
        configured = self.settings.mcp_coupon_code.strip().upper()
        if discount > 0:
            cart.coupon_code = normalized
            cart.updated_at = self.now
            self.db.flush()
            out = self._cart_out(cart)
            return ApplyFoodCouponOut(
                **out.model_dump(),
                applied=True,
                message=f"Coupon {normalized} applied.",
            )

        cart.coupon_code = None
        cart.updated_at = self.now
        self.db.flush()
        if normalized != configured:
            message = "Coupon code is not valid."
        else:
            message = "Cart item total is below this coupon's minimum."
        out = self._cart_out(cart)
        return ApplyFoodCouponOut(
            **out.model_dump(),
            applied=False,
            message=message,
        )

    # --- track ----------------------------------------------------------------

    def _format_window(self, drop: GroupDrop) -> str:
        try:
            zone = ZoneInfo(self.settings.campus_timezone)
        except Exception:  # pragma: no cover - invalid config falls back to UTC
            zone = timezone.utc

        def _fmt(value: datetime) -> str:
            return (
                value.replace(tzinfo=timezone.utc)
                .astimezone(zone)
                .strftime("%d %b, %I:%M %p")
            )

        return f"Pickup window {_fmt(drop.window_start)} - {_fmt(drop.window_end)}"

    def _tracked_order(self, order: Order) -> McpTrackedOrderOut:
        rows = self.db.execute(
            select(OrderItem, Meal)
            .join(Meal, OrderItem.meal_id == Meal.id)
            .where(OrderItem.order_id == order.id)
            .order_by(OrderItem.id)
        ).all()
        drop = (
            self.db.get(GroupDrop, order.group_drop_id)
            if order.group_drop_id is not None
            else None
        )
        provider: Provider | None = None
        if drop is not None:
            provider = self.db.get(Provider, drop.provider_id)
        elif rows:
            provider = self.db.get(Provider, rows[0][1].provider_id)
        title = provider.name if provider is not None else f"Order #{order.id}"
        parts = [f"{item.qty}x {meal.name}" for item, meal in rows]
        subtitle = ", ".join(parts) if parts else "No items"
        if len(subtitle) > 160:
            subtitle = subtitle[:157] + "..."

        drop_status = drop.status if drop is not None else None
        if order.status == "delivered" or drop_status == "collected":
            status = "DELIVERED"
            progress = "100"
        elif drop_status == "ready":
            status = "READY_FOR_PICKUP"
            progress = "80"
        elif drop_status == "locked":
            status = "PREPARING"
            progress = "50"
        elif drop_status == "open":
            status = "CONFIRMED"
            progress = "25"
        elif order.status == "placed":
            status = "CONFIRMED"
            progress = "25"
        else:
            status = order.status.upper()
            progress = None

        return McpTrackedOrderOut(
            order_id=order.id,
            drop_id=order.group_drop_id,
            title=title,
            subtitle=subtitle,
            eta_text=self._format_window(drop) if drop is not None else None,
            order_status=status,
            progress_percentage=progress,
            pickup_window_start=drop.window_start if drop is not None else None,
            pickup_window_end=drop.window_end if drop is not None else None,
        )

    def track_food_order(self, args: TrackFoodOrderArgs) -> TrackFoodOrderOut:
        hosted_drop_ids = list(
            self.db.scalars(
                select(GroupDrop.id).where(
                    GroupDrop.host_student_id == self.student.id
                )
            )
        )
        if args.orderId is not None:
            order = self.db.get(Order, args.orderId)
            if order is None:
                raise AppError(NOT_FOUND, "Order not found.", 404)
            hosted = order.group_drop_id in hosted_drop_ids
            if order.student_id != self.student.id and not hosted:
                raise AppError(NOT_FOUND, "Order not found.", 404)
            orders = [order]
        else:
            stmt = select(Order).where(
                Order.student_id == self.student.id,
                Order.status != "delivered",
            )
            if hosted_drop_ids:
                stmt = select(Order).where(
                    or_(
                        and_(
                            Order.student_id == self.student.id,
                            Order.status != "delivered",
                        ),
                        Order.group_drop_id.in_(hosted_drop_ids),
                    )
                )
            orders = list(
                self.db.scalars(
                    stmt.order_by(Order.placed_at.desc(), Order.id.desc())
                )
            )
        tracked = [self._tracked_order(order) for order in orders]
        status_message = (
            "Stub tracking from seeded drop/order rows; no live Swiggy order is queried."
            if tracked
            else "No active orders."
        )
        return TrackFoodOrderOut(
            orders=tracked,
            status_message=status_message,
            **self._meta(),
        )
