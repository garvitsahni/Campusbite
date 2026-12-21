import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { AiModeBadge } from "../components/AiModeBadge";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Chip } from "../components/Chip";
import { ConfirmSheet } from "../components/ConfirmSheet";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { ArrowLeftIcon, CartIcon, MapPinIcon, SparkIcon } from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { MealCard } from "../components/MealCard";
import { RatingBadge } from "../components/RatingBadge";
import { Skeleton } from "../components/Skeleton";
import {
  api,
  type Meal,
  type MealSlot,
  type ProviderDetail,
  type Rating,
  type Review,
} from "../lib/api";
import { SLOT_LABEL } from "../lib/calendar";
import { useCart } from "../lib/cart";
import { DIET_LABEL, providerKindLabel } from "../lib/catalog";
import { cx } from "../lib/cx";
import { describeError, errorCode } from "../lib/errors";
import {
  formatDistance,
  formatIstDate,
  formatPaise,
  pluralize,
} from "../lib/format";

const SLOT_SEQUENCE: MealSlot[] = ["breakfast", "lunch", "snack", "dinner"];

function groupMealsBySlot(meals: Meal[]): Array<{ slot: MealSlot; meals: Meal[] }> {
  return SLOT_SEQUENCE.map((slot) => ({
    slot,
    meals: meals.filter((meal) => meal.slot === slot),
  })).filter((group) => group.meals.length > 0);
}

function HeroSkeleton() {
  return (
    <div className="rounded-card border border-border bg-surface p-5" role="status" aria-label="Loading kitchen" aria-busy="true">
      <div className="flex items-start gap-4">
        <Skeleton className="h-14 w-14" rounded="card" />
        <div className="flex-1 space-y-2.5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-2/3" />
          <div className="flex gap-2">
            <Skeleton className="h-6 w-24" rounded="full" />
            <Skeleton className="h-6 w-28" rounded="full" />
          </div>
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
      <div className="mt-4 flex gap-2">
        <Skeleton className="h-7 w-16" rounded="full" />
        <Skeleton className="h-7 w-16" rounded="full" />
      </div>
    </div>
  );
}

function MenuSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading menu" aria-busy="true">
      {[0, 1, 2, 3].map((key) => (
        <div key={key} className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-5 w-14" />
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((cell) => (
              <Skeleton key={cell} className="h-12" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ProviderHero({
  provider,
  campusNames,
  campusesPending,
  campusesError,
}: {
  provider: ProviderDetail;
  campusNames: string[];
  campusesPending: boolean;
  campusesError: boolean;
}) {
  const monogram = provider.name.trim().charAt(0).toUpperCase() || "?";
  const serves = campusesPending
    ? "…"
    : campusNames.length > 0
      ? campusNames.join(", ")
      : campusesError
        ? "Campus info unavailable"
        : "—";

  return (
    <Card raised padded={false} className="overflow-hidden">
      {provider.image_url && (
        <div className="relative h-44 w-full overflow-hidden bg-surface-2 sm:h-56">
          <img
            src={provider.image_url}
            alt={provider.name}
            className="h-full w-full object-cover"
          />
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-surface/95 px-3 py-1 text-xs font-semibold text-text shadow-soft backdrop-blur">
            {providerKindLabel(provider.kind)}
          </span>
        </div>
      )}
      <div className={cx(
        "px-5 py-5",
        !provider.image_url && "bg-gradient-to-br from-primary/12 via-surface to-surface",
      )}>
        <div className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-card bg-primary/15 font-display text-2xl font-semibold text-text"
          >
            {monogram}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              {providerKindLabel(provider.kind)}
            </p>
            <h1 className="mt-0.5 font-display text-[28px] font-semibold leading-tight text-text md:text-[32px]">
              {provider.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <RatingBadge rating={provider.rating} />
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text">
                <MapPinIcon className="h-3.5 w-3.5 text-muted" />
                {formatDistance(provider.distance_m)} from campus
              </span>
            </div>
          </div>
        </div>

        {provider.seed_note && (
          <p className="mt-4 text-sm leading-relaxed text-muted">{provider.seed_note}</p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {provider.diet_tags.map((diet) => (
            <Chip key={diet} tone={diet}>
              {DIET_LABEL[diet]}
            </Chip>
          ))}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-3">
        <div className="bg-surface px-4 py-3">
          <dt className="text-xs font-medium text-muted">Price range</dt>
          <dd className="num mt-1 text-base font-semibold text-text">
            {formatPaise(provider.price_min_paise)} – {formatPaise(provider.price_max_paise)}
          </dd>
        </div>
        <div className="bg-surface px-4 py-3">
          <dt className="text-xs font-medium text-muted">Meals on menu</dt>
          <dd className="num mt-1 text-base font-semibold text-text">
            {provider.meal_count}
          </dd>
        </div>
        <div className="col-span-2 bg-surface px-4 py-3 sm:col-span-1">
          <dt className="text-xs font-medium text-muted">Serves</dt>
          <dd className="mt-1 text-sm font-medium text-text">{serves}</dd>
        </div>
      </dl>
    </Card>
  );
}

const VISIBLE_REVIEWS = 5;

function ReviewStarIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5 shrink-0 text-warning"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    >
      <path d="M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.6 6 20.9l1.3-6.7-5-4.7 6.8-.8L12 2.5z" />
    </svg>
  );
}

function ReviewCard({ review }: { review: Review }) {
  return (
    <Card className="space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-text">{review.student_name}</p>
          <p className="text-xs leading-relaxed text-muted">
            {review.meal_name} · {formatIstDate(review.created_at)}
          </p>
        </div>
        <span
          role="img"
          aria-label={`Overall ${review.overall.toFixed(1)} out of 5`}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5"
        >
          <ReviewStarIcon />
          <span className="num text-sm font-semibold text-text">
            {review.overall.toFixed(1)}
          </span>
          <span className="text-xs text-muted">/5</span>
        </span>
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <div className="flex items-baseline gap-1">
          <dt>Taste</dt>
          <dd className="num font-medium text-text">{review.taste}/5</dd>
        </div>
        <div className="flex items-baseline gap-1">
          <dt>Portion</dt>
          <dd className="num font-medium text-text">{review.portion}/5</dd>
        </div>
        <div className="flex items-baseline gap-1">
          <dt>Value</dt>
          <dd className="num font-medium text-text">{review.value}/5</dd>
        </div>
      </dl>
      {review.text && (
        <p className="text-sm leading-relaxed text-text">{review.text}</p>
      )}
    </Card>
  );
}

function ReviewsSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading reviews" aria-busy="true">
      {[0, 1, 2].map((key) => (
        <div key={key} className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-6 w-16" rounded="full" />
          </div>
          <Skeleton className="mt-3 h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-4/5" />
        </div>
      ))}
    </div>
  );
}

function ProviderReviews({
  providerId,
  providerName,
  fallbackRating,
}: {
  providerId: number;
  providerName: string;
  fallbackRating: Rating | null;
}) {
  const [showAll, setShowAll] = useState(false);
  const reviewsQuery = useQuery({
    queryKey: ["reviews", "provider", providerId],
    queryFn: ({ signal }) => api.getReviews({ provider_id: providerId }, signal),
  });
  const summaryQuery = useQuery({
    queryKey: ["ai-summary", providerId],
    queryFn: ({ signal }) => api.aiSummary(providerId, signal),
  });

  const reviews = reviewsQuery.data?.reviews ?? [];
  const visible = showAll ? reviews : reviews.slice(0, VISIBLE_REVIEWS);
  const rating = reviewsQuery.data?.provider_rating ?? fallbackRating;

  return (
    <section id="reviews" aria-labelledby="reviews-heading" className="scroll-mt-4 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Campus Food Pulse
          </p>
          <h2
            id="reviews-heading"
            className="mt-1 font-display text-2xl font-semibold leading-tight text-text"
          >
            Verified reviews
          </h2>
        </div>
        <LinkButton to={`/reviews/new?provider=${providerId}`} variant="secondary" size="sm">
          Write a review
        </LinkButton>
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <RatingBadge rating={rating} />
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            Bayesian campus score from published reviews only. Held food-safety
            reports are never shown here.
          </p>
        </div>
        {reviewsQuery.data && (
          <p className="num shrink-0 text-xs text-muted">
            {pluralize(reviews.length, "published review")}
          </p>
        )}
      </Card>

      <Card className="space-y-2.5" aria-labelledby="ai-summary-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            id="ai-summary-heading"
            className="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-text"
          >
            <SparkIcon className="h-4 w-4 text-primary" />
            Review summary
          </h3>
          {summaryQuery.data && <AiModeBadge mode={summaryQuery.data.mode} />}
        </div>
        {summaryQuery.isPending ? (
          <div className="space-y-2" role="status" aria-label="Loading review summary" aria-busy="true">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        ) : summaryQuery.isError ? (
          <ErrorState
            title="Couldn't load the review summary"
            message={describeError(summaryQuery.error)}
            code={errorCode(summaryQuery.error)}
            onRetry={() => void summaryQuery.refetch()}
            className="px-4 py-4"
          />
        ) : summaryQuery.data ? (
          <>
            <p className="text-sm leading-relaxed text-text">{summaryQuery.data.summary}</p>
            <p className="text-xs leading-relaxed text-muted">
              Written only from published reviews ({pluralize(summaryQuery.data.review_count, "review")}). Held food-safety reports are never included.
            </p>
          </>
        ) : null}
      </Card>

      {reviewsQuery.isPending ? (
        <ReviewsSkeleton />
      ) : reviewsQuery.isError ? (
        <ErrorState
          title="Couldn't load reviews"
          message={describeError(reviewsQuery.error)}
          code={errorCode(reviewsQuery.error)}
          onRetry={() => void reviewsQuery.refetch()}
        />
      ) : reviews.length === 0 ? (
        <EmptyState
          title="No published reviews yet"
          description={`${providerName} hasn't received a published student review yet.`}
          action={
            <LinkButton to={`/reviews/new?provider=${providerId}`} variant="secondary" size="sm">
              Write a review
            </LinkButton>
          }
        />
      ) : (
        <div className="space-y-3">
          <ul className="space-y-3">
            {visible.map((review) => (
              <li key={review.id}>
                <ReviewCard review={review} />
              </li>
            ))}
          </ul>
          {reviews.length > VISIBLE_REVIEWS && (
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              onClick={() => setShowAll((previous) => !previous)}
            >
              {showAll ? "Show fewer reviews" : `Show all ${reviews.length} reviews`}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/** Provider detail (PRD F2): seeded kitchen info + full menu with nutrition sources. */
export default function ProviderDetailPage() {
  const { providerId } = useParams();
  const numericId = Number(providerId);
  const isValidId =
    typeof providerId === "string" && /^\d+$/.test(providerId) && numericId > 0;

  const providerQuery = useQuery({
    queryKey: ["provider", numericId],
    queryFn: ({ signal }) => api.getProvider(numericId, signal),
    enabled: isValidId,
    retry: (failureCount, error) =>
      errorCode(error) !== "NOT_FOUND" && failureCount < 1,
  });

  const notFound =
    !isValidId || errorCode(providerQuery.error) === "NOT_FOUND";

  const mealsQuery = useQuery({
    queryKey: ["meals", numericId],
    queryFn: ({ signal }) => api.getMeals({ provider_id: numericId }, signal),
    enabled: isValidId && providerQuery.isSuccess,
  });

  const campusesQuery = useQuery({
    queryKey: ["campuses"],
    queryFn: ({ signal }) => api.getCampuses(signal),
    staleTime: 5 * 60_000,
    enabled: providerQuery.isSuccess,
  });

  const provider = providerQuery.data;
  const cart = useCart();
  const [pendingMeal, setPendingMeal] = useState<Meal | null>(null);
  const campusNames = (campusesQuery.data ?? [])
    .filter((campus) => provider?.campus_ids.includes(campus.id))
    .map((campus) => campus.name);

  const meals = mealsQuery.data ?? [];
  const mealGroups = groupMealsBySlot(meals);
  const providerCartItems =
    provider && cart.cart?.providerId === provider.id ? cart.cart.items : [];
  const providerCartCount = providerCartItems.reduce((total, item) => total + item.qty, 0);

  function handleAdd(meal: Meal) {
    if (!provider) return;
    const result = cart.addMeal({ id: provider.id, name: provider.name }, meal);
    if (result === "conflict") setPendingMeal(meal);
  }

  return (
    <div className="space-y-5 md:space-y-6">
      <Link
        to="/discover"
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full pr-3 text-sm font-medium text-muted transition-colors duration-150 hover:text-text"
      >
        <ArrowLeftIcon />
        Discover
      </Link>

      {!isValidId || notFound ? (
        <EmptyState
          title="Kitchen not found"
          description="This kitchen may have moved, or the link is mistyped."
          action={
            <LinkButton to="/discover" variant="secondary" size="sm">
              Back to Discover
            </LinkButton>
          }
        />
      ) : providerQuery.isPending ? (
        <div className="space-y-6">
          <HeroSkeleton />
          <MenuSkeleton />
        </div>
      ) : providerQuery.isError ? (
        <ErrorState
          title="Couldn't load this kitchen"
          message={describeError(providerQuery.error)}
          code={errorCode(providerQuery.error)}
          onRetry={() => void providerQuery.refetch()}
        />
      ) : provider ? (
        <>
          <ProviderHero
            provider={provider}
            campusNames={campusNames}
            campusesPending={campusesQuery.isPending && campusesQuery.fetchStatus !== "idle"}
            campusesError={campusesQuery.isError}
          />

          <section aria-labelledby="menu-heading" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Menu
                </p>
                <h2
                  id="menu-heading"
                  className="mt-1 font-display text-2xl font-semibold leading-tight text-text"
                >
                  What they serve
                </h2>
              </div>
              {mealsQuery.data && meals.length > 0 && (
                <p className="num text-xs text-muted">
                  {pluralize(meals.length, "meal")}
                </p>
              )}
            </div>

            {providerCartCount > 0 && (
              <Card className="flex flex-wrap items-center justify-between gap-3 border-primary/40">
                <p className="text-sm text-text">
                  <span className="num font-semibold">{providerCartCount}</span>{" "}
                  {providerCartCount === 1 ? "item" : "items"} in your cart from {provider.name}
                </p>
                <LinkButton to="/cart" size="sm">
                  <CartIcon />
                  View cart
                </LinkButton>
              </Card>
            )}

            {mealsQuery.isPending ? (
              <MenuSkeleton />
            ) : mealsQuery.isError ? (
              <ErrorState
                title="Couldn't load the menu"
                message={describeError(mealsQuery.error)}
                code={errorCode(mealsQuery.error)}
                onRetry={() => void mealsQuery.refetch()}
              />
            ) : meals.length === 0 ? (
              <EmptyState
                title="No meals listed yet"
                description="This kitchen hasn't added its menu in the prototype data yet."
              />
            ) : (
              <div className="space-y-6">
                {mealGroups.map((group) => (
                  <div key={group.slot} className="space-y-2.5">
                    <h3 className="flex items-center gap-2 font-sans text-sm font-semibold text-text">
                      {SLOT_LABEL[group.slot]}
                      <span className="num rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
                        {group.meals.length}
                      </span>
                    </h3>
                    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {group.meals.map((meal) => {
                        const inCart = providerCartItems.find((item) => item.mealId === meal.id);
                        const qty = inCart?.qty ?? 0;
                        return (
                          <MealCard
                            key={meal.id}
                            meal={meal}
                            showSlot={false}
                            onAdd={() => handleAdd(meal)}
                            cartQty={qty}
                            onIncrement={() => cart.setQty(meal.id, qty + 1)}
                            onDecrement={() => {
                              if (qty <= 1) cart.removeItem(meal.id);
                              else cart.setQty(meal.id, qty - 1);
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <ProviderReviews
            key={numericId}
            providerId={numericId}
            providerName={provider.name}
            fallbackRating={provider.rating}
          />

          <p className="border-t border-border pt-4 text-xs leading-relaxed text-muted">
            Ratings use a Bayesian campus average of verified student reviews; kitchens with
            fewer than 3 published reviews show &ldquo;New&rdquo;. Nutrition values come
            from the kitchen or are marked Estimated.
          </p>

          <ConfirmSheet
            open={pendingMeal !== null}
            title="Start a new cart?"
            description={`Your cart has items from ${cart.cart?.providerName ?? "another kitchen"}. Adding ${pendingMeal?.name ?? "this meal"} will clear it and start a cart with ${provider.name}.`}
            confirmLabel="Start new cart"
            cancelLabel="Keep current cart"
            onConfirm={() => {
              if (pendingMeal) {
                cart.replaceCart({ id: provider.id, name: provider.name }, pendingMeal);
              }
              setPendingMeal(null);
            }}
            onCancel={() => setPendingMeal(null)}
          />
        </>
      ) : null}
    </div>
  );
}
