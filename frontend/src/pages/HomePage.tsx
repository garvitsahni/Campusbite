import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";

import { AiModeBadge } from "../components/AiModeBadge";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { DietDot } from "../components/DietDot";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { FoodImage } from "../components/FoodImage";
import {
  ArrowRightIcon,
  ChevronRightIcon,
  SparkIcon,
} from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { PriceTag } from "../components/PriceTag";
import { ProviderCard } from "../components/ProviderCard";
import { Skeleton } from "../components/Skeleton";
import { SourceBadge } from "../components/SourceBadge";
import {
  api,
  type Diet,
  type Provider,
  type RecommendationItem,
  type Student,
} from "../lib/api";
import { SLOT_LABEL, SLOT_ORDER } from "../lib/calendar";
import { DIET_LABEL } from "../lib/catalog";
import { describeError, errorCode } from "../lib/errors";
import { formatIstDate, formatPaise, pluralize } from "../lib/format";
import { useSession } from "../lib/session";

const HOME_PROVIDER_LIMIT = 4;

function todayIsoIst(): string {
  // en-CA formats as YYYY-MM-DD, matching the API's date-only strings.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function ShortcutCard({
  to,
  title,
  note,
  cta,
}: {
  to: string;
  title: string;
  note: string;
  cta: string;
}) {
  return (
    <Link
      to={to}
      className="group flex h-full flex-col justify-between gap-3 rounded-card border border-border bg-surface p-4 shadow-soft transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-lg active:translate-y-0"
    >
      <span>
        <span className="block font-display text-lg font-semibold text-text">{title}</span>
        <span className="mt-1 block text-sm leading-relaxed text-muted">{note}</span>
      </span>
      <span className="inline-flex items-center gap-1 text-sm font-medium text-text">
        {cta}
        <ArrowRightIcon className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** Rated kitchens first (highest Bayesian score), then "New" ones, then nearest. */
function compareForHome(a: Provider, b: Provider): number {
  const aNew = a.rating.is_new || a.rating.score === null;
  const bNew = b.rating.is_new || b.rating.score === null;
  if (aNew !== bNew) return aNew ? 1 : -1;
  if (!aNew && !bNew) {
    const byScore = (b.rating.score ?? 0) - (a.rating.score ?? 0);
    if (byScore !== 0) return byScore;
  }
  const byDistance = a.distance_m - b.distance_m;
  if (byDistance !== 0) return byDistance;
  return a.id - b.id;
}

function ProfilePill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-border bg-surface/90 px-3 text-xs font-medium text-text">
      {children}
    </span>
  );
}

function FeaturedRecommendation({
  item,
  campusId,
  diet,
}: {
  item: RecommendationItem;
  campusId: number;
  diet: Diet;
}) {
  const { meal } = item;
  const [showReason, setShowReason] = useState(false);
  const explainQuery = useQuery({
    queryKey: ["ai-explain", meal.id, campusId, diet],
    queryFn: ({ signal }) =>
      api.aiExplain(meal.id, { campus_id: campusId, diet }, signal),
    enabled: showReason,
  });

  return (
    <Card
      raised
      padded={false}
      className="overflow-hidden border-primary/35 transition-colors duration-150 hover:border-primary/60 lg:grid lg:grid-cols-[380px_minmax(0,1fr)]"
    >
      {meal.image_url && (
        <div className="h-44 w-full overflow-hidden bg-surface-2 lg:h-full lg:min-h-[300px]">
          <FoodImage
            src={meal.image_url}
            alt={meal.name}
            monogram={meal.name.trim().charAt(0) || "?"}
            priority
            sizes="(min-width: 1024px) 380px, 100vw"
            className="h-full w-full"
            imgClassName="hover:scale-105"
          />
        </div>
      )}
      <div className="p-5">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/12 px-2.5 py-1 text-xs font-semibold text-text">
            <SparkIcon className="h-3.5 w-3.5 text-primary" />
            Top pick for you
          </span>
          <span className="num rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-muted">
            Rank 1
          </span>
        </div>

        <div className="mt-3 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <Link
              to={`/providers/${meal.provider_id}`}
              className="group block rounded-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
            >
              <h3 className="font-display text-2xl font-semibold leading-snug text-text transition-colors duration-150 group-hover:text-primary">
                {meal.name}
              </h3>
            </Link>
            <p className="mt-1 text-sm text-muted">
              {item.provider_name} <span aria-hidden="true">·</span> {SLOT_LABEL[meal.slot]}
            </p>
          </div>
          <PriceTag paise={meal.price_paise} size="lg" className="shrink-0" />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium text-text">
            <DietDot diet={meal.diet} size="sm" />
            {DIET_LABEL[meal.diet]}
          </span>
          {meal.protein_g !== null && (
            <span className="num inline-flex min-h-[32px] items-center rounded-full border border-border bg-surface px-3 text-xs font-medium text-text">
              {meal.protein_g} g protein
            </span>
          )}
          <span className="num inline-flex min-h-[32px] items-center rounded-full border border-border bg-surface px-3 text-xs font-medium text-text">
            {meal.calories} kcal
          </span>
          <SourceBadge source={meal.nutrition_source} />
        </div>
      </div>

      <div className="border-t border-border bg-surface-2/30 px-5 py-3 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to={`/providers/${meal.provider_id}`}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-full pr-3 text-sm font-medium text-text hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
          >
            Open kitchen <ArrowRightIcon className="h-4 w-4" />
          </Link>
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={showReason}
            onClick={() => setShowReason((value) => !value)}
          >
            <SparkIcon className="h-4 w-4" />
            {showReason ? "Hide why" : "Why this meal?"}
          </Button>
        </div>

        {showReason && (
          <div className="mt-3 rounded-input border border-primary/25 bg-surface p-3" aria-live="polite">
            {explainQuery.isPending ? (
              <div className="space-y-2" role="status" aria-label="Loading explanation" aria-busy="true">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-4/5" />
              </div>
            ) : explainQuery.isError ? (
              <ErrorState
                title="Couldn't explain this pick"
                message={describeError(explainQuery.error)}
                code={errorCode(explainQuery.error)}
                onRetry={() => void explainQuery.refetch()}
                className="px-4 py-4"
              />
            ) : explainQuery.data ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Why this meal?
                  </p>
                  <AiModeBadge mode={explainQuery.data.mode} />
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-text">
                  {explainQuery.data.reason}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  Explains the deterministic ranking above; it cannot change the order.
                </p>
              </>
            ) : null}
          </div>
        )}
      </div>
    </Card>
  );
}

function RecommendationRow({
  item,
  rank,
}: {
  item: RecommendationItem;
  rank: number;
}) {
  const { meal } = item;
  return (
    <Link
      to={`/providers/${meal.provider_id}`}
      className="group flex h-full items-start gap-3 rounded-card border border-border bg-surface p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-soft active:translate-y-0"
    >
      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-input bg-surface-2">
        <FoodImage
          src={meal.image_url}
          alt={meal.name}
          monogram={meal.name.trim().charAt(0) || "?"}
          className="h-full w-full"
          imgClassName="group-hover:scale-105"
        />
        <span
          aria-hidden="true"
          className="num absolute left-1 top-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-surface/95 px-1 text-[10px] font-semibold text-text shadow-soft"
        >
          {rank}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium leading-snug text-text">{meal.name}</p>
            <p className="mt-0.5 text-xs text-muted">
              {item.provider_name} <span aria-hidden="true">·</span> {SLOT_LABEL[meal.slot]}
            </p>
          </div>
          <PriceTag paise={meal.price_paise} size="sm" className="shrink-0" />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <DietDot diet={meal.diet} size="sm" />
            <span className="text-text">{DIET_LABEL[meal.diet]}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="num">
            {meal.protein_g === null ? "Protein not listed" : `${meal.protein_g} g protein`}
          </span>
          <span aria-hidden="true">·</span>
          <span className="num">{meal.calories} kcal</span>
          <SourceBadge source={meal.nutrition_source} />
        </div>
      </div>
    </Link>
  );
}

function RecommendationsSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading recommendations" aria-busy="true">
      <div className="rounded-card border border-border bg-surface p-5">
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-32" rounded="full" />
          <Skeleton className="h-6 w-16" rounded="full" />
        </div>
        <div className="mt-4 flex items-start justify-between gap-4">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <Skeleton className="h-7 w-16" />
        </div>
        <div className="mt-4 flex gap-2">
          <Skeleton className="h-7 w-20" rounded="full" />
          <Skeleton className="h-7 w-24" rounded="full" />
          <Skeleton className="h-7 w-20" rounded="full" />
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="rounded-card border border-border bg-surface p-4">
            <div className="flex items-start gap-3">
              <Skeleton className="h-8 w-8" rounded="full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-3/5" />
                <Skeleton className="h-3 w-2/5" />
                <Skeleton className="h-3 w-4/5" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProvidersSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3" role="status" aria-label="Loading kitchens" aria-busy="true">
      {[0, 1].map((key) => (
        <div key={key} className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-start gap-3">
            <Skeleton className="h-11 w-11" rounded="card" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Skeleton className="h-6 w-24" rounded="full" />
            <Skeleton className="h-6 w-16" rounded="full" />
          </div>
          <div className="mt-4 space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SignedInHome({ student }: { student: Student }) {
  const campusId = student.campus_id;

  const campusQuery = useQuery({
    queryKey: ["campuses"],
    queryFn: ({ signal }) => api.getCampuses(signal),
    staleTime: 5 * 60_000,
  });
  const recommendationsQuery = useQuery({
    queryKey: ["recommendations", campusId, student.diet],
    queryFn: ({ signal }) =>
      api.getRecommendations(
        { campus_id: campusId, diet: student.diet, limit: 6 },
        signal,
      ),
  });
  const providersQuery = useQuery({
    queryKey: ["providers", "home", campusId],
    queryFn: ({ signal }) => api.getProviders({ campus_id: campusId }, signal),
  });
  const subscriptionsQuery = useQuery({
    queryKey: ["subscriptions", "me"],
    queryFn: ({ signal }) => api.getMySubscriptions(signal),
  });

  const campus = campusQuery.data?.find((item) => item.id === campusId) ?? null;
  const recommendations = recommendationsQuery.data ?? [];
  const providers = providersQuery.data ?? [];
  const homeProviders = [...providers]
    .sort(compareForHome)
    .slice(0, HOME_PROVIDER_LIMIT);
  const campusName = campus?.name ?? "your campus";

  const mess = subscriptionsQuery.data;
  const activePlans = (mess?.subscriptions ?? []).filter(
    (subscription) => subscription.status === "active",
  ).length;
  const today = todayIsoIst();
  const nextMeal =
    (mess?.subscriptions ?? [])
      .flatMap((subscription) => subscription.instances)
      .filter((instance) => instance.status === "scheduled" && instance.date >= today)
      .sort((a, b) =>
        a.date === b.date
          ? SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot]
          : a.date.localeCompare(b.date),
      )[0] ?? null;
  const walletPaise = mess?.wallet_credit_paise ?? 0;

  return (
    <div className="space-y-7 md:space-y-9">
      <section className="relative overflow-hidden rounded-card border border-border bg-gradient-to-br from-primary/15 via-surface to-surface p-5 shadow-soft md:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              CampusBite
              {campus && (
                <>
                  {" "}
                  <span aria-hidden="true">·</span> {campus.city}
                </>
              )}
            </p>
            <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight text-text md:text-[36px]">
              Hi, {firstNameOf(student.name)}
            </h1>
            {campusQuery.isPending ? (
              <Skeleton className="mt-2 h-4 w-64" />
            ) : campus ? (
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted">
                Here&apos;s what fits your diet and budget at{" "}
                <span className="font-medium text-text">{campus.name}</span>.
              </p>
            ) : (
              <p className="mt-2 text-sm text-muted">
                Here&apos;s what fits your diet and budget on your campus.{" "}
                <button
                  type="button"
                  onClick={() => void campusQuery.refetch()}
                  className="font-medium text-text underline decoration-border underline-offset-4"
                >
                  Couldn&apos;t load campus name — retry
                </button>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ProfilePill>
              <DietDot diet={student.diet} size="sm" />
              {DIET_LABEL[student.diet]}
            </ProfilePill>
            <ProfilePill>
              <span className="text-muted">Budget</span>
              <span className="num font-semibold">
                {formatPaise(student.monthly_budget_paise)}/mo
              </span>
            </ProfilePill>
            {student.protein_goal_g !== null && (
              <ProfilePill>
                <span className="text-muted">Protein goal</span>
                <span className="num font-semibold">{student.protein_goal_g} g/day</span>
              </ProfilePill>
            )}
            <Link
              to="/more"
              className="inline-flex min-h-[32px] items-center rounded-full px-2.5 text-xs font-medium text-text underline decoration-border underline-offset-4 transition-colors duration-150 hover:bg-surface-2"
            >
              Edit preferences
            </Link>
          </div>
        </div>
      </section>

      <section
        aria-label="Your mess plan"
        className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 shadow-soft sm:flex-row sm:items-center sm:justify-between md:p-5"
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Your mess plan
          </p>
          {subscriptionsQuery.isPending ? (
            <div className="mt-2 space-y-2" role="status" aria-label="Loading mess plan" aria-busy="true">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-64" />
            </div>
          ) : subscriptionsQuery.isError ? (
            <p className="mt-1.5 text-sm text-muted">
              Couldn&apos;t load your mess plan.{" "}
              <button
                type="button"
                onClick={() => void subscriptionsQuery.refetch()}
                className="font-medium text-text underline decoration-border underline-offset-4"
              >
                Retry
              </button>
            </p>
          ) : mess && mess.subscriptions.length > 0 ? (
            <>
              <h2
                className="mt-1 font-display text-xl font-semibold leading-snug text-text"
              >
                {nextMeal
                  ? `Next: ${nextMeal.meal_name}`
                  : "No upcoming scheduled meals"}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {nextMeal && (
                  <>
                    {SLOT_LABEL[nextMeal.slot]} · {formatIstDate(nextMeal.date)} ·{" "}
                    {nextMeal.provider_name}
                    {" · "}
                  </>
                )}
                <span className="num">{pluralize(activePlans, "active plan")}</span>
                {walletPaise > 0 && (
                  <>
                    {" · "}Wallet <span className="num font-medium text-text">{formatPaise(walletPaise)}</span>
                  </>
                )}
              </p>
            </>
          ) : (
            <>
              <h2
                className="mt-1 font-display text-xl font-semibold leading-snug text-text"
              >
                No mess plan yet
              </h2>
              <p className="mt-1 text-sm text-muted">
                Subscribe to regular meals from a campus kitchen and skip any meal
                before its cutoff for wallet credit.
              </p>
            </>
          )}
        </div>
        <div className="shrink-0">
          <LinkButton
            to={mess && mess.subscriptions.length > 0 ? "/mess" : "/mess/plan"}
            size="sm"
          >
            {mess && mess.subscriptions.length > 0 ? "Open My Mess" : "Build a plan"}
            <ArrowRightIcon />
          </LinkButton>
        </div>
      </section>

      <section
        aria-labelledby="start-drop-heading"
        className="flex flex-col gap-4 rounded-card border border-primary/35 bg-gradient-to-br from-primary/10 via-surface to-surface p-5 shadow-soft sm:flex-row sm:items-center sm:justify-between md:p-6"
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Campus Drops
          </p>
          <h2
            id="start-drop-heading"
            className="mt-1 font-display text-2xl font-semibold leading-tight text-text"
          >
            Order together, unlock group prices
          </h2>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
            Start a drop with your friends from one campus kitchen. Everyone joins
            by link or QR, the shared cart fills up, and each discount tier lowers
            every participant&apos;s bill.
          </p>
        </div>
        <LinkButton
          to="/drops/new"
          size="md"
          className="w-full shrink-0 sm:w-auto"
        >
          Start a Drop
          <ArrowRightIcon />
        </LinkButton>
      </section>

      <section aria-label="Shortcuts" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ShortcutCard
          to="/orders"
          title="Your orders"
          note="Single-meal orders, simulated delivery and verified review hand-off."
          cta="View orders"
        />
        <ShortcutCard
          to="/fitfuel"
          title="FitFuel"
          note="Rank campus meals by protein per rupee and ask in plain words."
          cta="Find high-protein meals"
        />
        <ShortcutCard
          to="/reviews/new"
          title="Food Pulse"
          note="Rate a delivered meal. Food-safety flags go to moderation, not public."
          cta="Write a review"
        />
        <ShortcutCard
          to="/ops"
          title="Ops dashboard"
          note="Orders, skip rate, utilization and drop fill from seeded history."
          cta="View pilot metrics"
        />
      </section>

      <section aria-labelledby="recommended-heading" className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              For your diet
            </p>
            <h2
              id="recommended-heading"
              className="mt-1 font-display text-2xl font-semibold leading-tight text-text"
            >
              Recommended for you
            </h2>
            <p className="mt-1 max-w-xl text-sm text-muted">
              Ranked by value, campus rating, protein and budget fit on a deterministic
              score — the same order every time.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-muted">
            Deterministic ranking
          </span>
        </div>

        {recommendationsQuery.isPending ? (
          <RecommendationsSkeleton />
        ) : recommendationsQuery.isError ? (
          <ErrorState
            title="Couldn't load recommendations"
            message={describeError(recommendationsQuery.error)}
            code={errorCode(recommendationsQuery.error)}
            onRetry={() => void recommendationsQuery.refetch()}
          />
        ) : recommendations.length === 0 ? (
          <EmptyState
            title="No recommendations yet"
            description={`No meals match your ${DIET_LABEL[student.diet].toLowerCase()} diet on this campus yet. Browse every kitchen in Discover.`}
            action={
              <LinkButton to="/discover" variant="secondary" size="sm">
                Open Discover
              </LinkButton>
            }
          />
        ) : (
          <div className="space-y-3">
            <FeaturedRecommendation
              item={recommendations[0]}
              campusId={campusId}
              diet={student.diet}
            />
            {recommendations.length > 1 && (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {recommendations.slice(1).map((item, index) => (
                  <RecommendationRow
                    key={item.meal.id}
                    item={item}
                    rank={index + 2}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="campus-kitchens-heading" className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              On your campus
            </p>
            <h2
              id="campus-kitchens-heading"
              className="mt-1 font-display text-2xl font-semibold leading-tight text-text"
            >
              Kitchens on your campus
            </h2>
            <p className="mt-1 text-sm text-muted">
              {providersQuery.data
                ? `${pluralize(providers.length, "kitchen")} serve${providers.length === 1 ? "s" : ""} ${campusName}.`
                : `Kitchens and tiffins that serve ${campusName}.`}
            </p>
          </div>
          <Link
            to="/discover"
            className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 text-sm font-medium text-text hover:bg-surface-2"
          >
            Browse Discover <ChevronRightIcon className="h-4 w-4" />
          </Link>
        </div>

        {providersQuery.isPending ? (
          <ProvidersSkeleton />
        ) : providersQuery.isError ? (
          <ErrorState
            title="Couldn't load campus kitchens"
            message={describeError(providersQuery.error)}
            code={errorCode(providersQuery.error)}
            onRetry={() => void providersQuery.refetch()}
          />
        ) : providers.length === 0 ? (
          <EmptyState
            title="No kitchens on this campus yet"
            description="No providers serve this campus in the prototype data yet."
          />
        ) : (
          <div className="space-y-3">
            <ul className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
              {homeProviders.map((provider) => (
                <li key={provider.id} className="h-full">
                  <ProviderCard provider={provider} />
                </li>
              ))}
            </ul>
            {providers.length > HOME_PROVIDER_LIMIT && (
              <LinkButton to="/discover" variant="secondary" size="sm" fullWidth>
                See all {providers.length} kitchens
                <ArrowRightIcon />
              </LinkButton>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/** Home: campus-specific recommendations (rank engine) and campus kitchens. */
export default function HomePage() {
  const { student } = useSession();
  if (!student) return <Navigate to="/onboarding" replace />;
  return <SignedInHome student={student} />;
}
