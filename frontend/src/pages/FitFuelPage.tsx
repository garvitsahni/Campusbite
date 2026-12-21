import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { AiModeBadge } from "../components/AiModeBadge";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Chip } from "../components/Chip";
import { DietDot } from "../components/DietDot";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import {
  ChevronRightIcon,
  SlidersIcon,
  SparkIcon,
} from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { NutritionRow } from "../components/NutritionRow";
import { PriceTag } from "../components/PriceTag";
import { Skeleton } from "../components/Skeleton";
import { TextField } from "../components/TextField";
import {
  api,
  type AiSearchResult,
  type Diet,
  type FitFuelItem,
  type SearchFilters,
  type Student,
} from "../lib/api";
import { SLOT_LABEL } from "../lib/calendar";
import { DIET_LABEL, DIET_OPTIONS } from "../lib/catalog";
import { cx } from "../lib/cx";
import { describeError, errorCode } from "../lib/errors";
import { formatPaise, formatProteinPerRupee } from "../lib/format";
import { useSession } from "../lib/session";
import { useDebouncedValue } from "../lib/useDebouncedValue";

const FILTER_DEBOUNCE_MS = 350;
const PAGE_SIZE = 12;

const DIET_FILTERS: Array<{ value: Diet | null; label: string }> = [
  { value: null, label: "All" },
  ...DIET_OPTIONS.map((diet) => ({ value: diet, label: DIET_LABEL[diet] })),
];

/** Quick picks bundle a price cap with the default protein-per-rupee ranking. */
const QUICK_PICKS = [
  { id: "under-100", label: "Best protein under ₹100", maxPriceRupees: 100 },
  { id: "under-80", label: "Best protein under ₹80", maxPriceRupees: 80 },
] as const;

type QuickPick = (typeof QUICK_PICKS)[number];

function validateMaxPrice(raw: string): string | undefined {
  if (!raw) return undefined;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return "Enter rupees like 120.";
  if (Number(raw) <= 0) return "Enter an amount above ₹0.";
  return undefined;
}

function validateWholeNumber(raw: string, message: string): string | undefined {
  if (!raw) return undefined;
  if (!/^\d+$/.test(raw)) return message;
  return undefined;
}

function FitFuelSkeleton() {
  return (
    <div
      className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3"
      role="status"
      aria-label="Loading FitFuel meals"
      aria-busy="true"
    >
      {[0, 1, 2, 3].map((key) => (
        <div key={key} className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex gap-2">
              <Skeleton className="h-6 w-16" rounded="full" />
              <Skeleton className="h-6 w-24" rounded="full" />
            </div>
            <Skeleton className="h-5 w-12" />
          </div>
          <Skeleton className="mt-3 h-6 w-2/3" />
          <Skeleton className="mt-2 h-4 w-1/3" />
          <Skeleton className="mt-3 h-16 w-full" rounded="md" />
          <div className="mt-3 grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((cell) => (
              <Skeleton key={cell} className="h-12" />
            ))}
          </div>
          <Skeleton className="mt-2 h-5 w-28" rounded="full" />
        </div>
      ))}
    </div>
  );
}

function FitFuelCard({ item, rank }: { item: FitFuelItem; rank: number }) {
  const ratio = item.protein_per_rupee;
  const isTop = rank === 1;

  return (
    <Card
      padded={false}
      className={cx(
        "group flex h-full flex-col overflow-hidden transition-all duration-200 hover:border-primary/60 hover:shadow-soft",
        isTop && "border-primary/50 shadow-soft",
      )}
    >
      <div className="relative h-32 w-full overflow-hidden bg-surface-2">
        {item.image_url ? (
          <img
            src={item.image_url}
            alt={item.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-primary/10 font-display text-2xl font-semibold text-text">
            {item.name.trim().charAt(0).toUpperCase() || "?"}
          </div>
        )}
        <span
          className={cx(
            "num absolute left-2 top-2 inline-flex min-h-[28px] items-center rounded-full border bg-surface/95 px-2.5 text-xs font-semibold text-text shadow-soft backdrop-blur",
            isTop ? "border-primary/50" : "border-border",
          )}
        >
          Rank {rank}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted">
            <DietDot diet={item.diet} size="sm" />
            <span className="text-text">{DIET_LABEL[item.diet]}</span>
          </span>
          <span aria-hidden="true" className="text-xs text-muted">
            ·
          </span>
          <span className="text-xs text-muted">{SLOT_LABEL[item.slot]}</span>
        </div>
        <PriceTag paise={item.price_paise} className="shrink-0" />
      </div>

      <Link
        to={`/providers/${item.provider_id}`}
        className="group block rounded-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
      >
        <h3 className="font-display text-xl font-semibold leading-snug text-text transition-colors duration-150 group-hover:text-primary">
          {item.name}
        </h3>
        <p className="mt-0.5 inline-flex items-center gap-1 text-sm text-muted">
          {item.provider_name}
          <ChevronRightIcon className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
        </p>
      </Link>

      <div
        className={cx(
          "rounded-input border p-3",
          ratio !== null
            ? "border-primary/25 bg-primary/5"
            : "border-border bg-bg",
        )}
      >
        {ratio !== null ? (
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                Protein per rupee
              </p>
              <p className="num mt-1 text-2xl font-semibold leading-none text-text">
                {formatProteinPerRupee(ratio)}
              </p>
            </div>
            <p className="shrink-0 text-right text-[11px] leading-relaxed text-muted">
              {item.protein_g} g protein
              <br />
              {formatPaise(item.price_paise)} per meal
            </p>
          </div>
        ) : (
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Protein per rupee
            </p>
            <p className="mt-1 text-sm font-semibold text-text">
              No ratio for this meal
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              Protein isn&apos;t listed, so no protein-per-rupee ratio is shown.
            </p>
          </div>
        )}
      </div>

      <NutritionRow
        calories={item.calories}
        proteinG={item.protein_g}
        carbsG={item.carbs_g}
        fatG={item.fat_g}
        source={item.nutrition_source}
        className="mt-auto"
      />
      </div>
    </Card>
  );
}

function SignedOutGate() {
  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Protein per rupee
        </p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          FitFuel
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          Find meals that give you the most protein for your money, ranked by
          protein per rupee.
        </p>
      </header>
      <EmptyState
        title="Verify your college email first"
        description="FitFuel ranks meals on your campus and starts with your profile diet. Pick your campus and verify your college email to see your matches."
        action={<LinkButton to="/onboarding">Start onboarding</LinkButton>}
      />
    </section>
  );
}

function FitFuelContent({ student }: { student: Student }) {
  const campusId = student.campus_id;
  const [diet, setDiet] = useState<Diet | null>(student.diet);
  const [maxPriceInput, setMaxPriceInput] = useState("");
  const [minProteinInput, setMinProteinInput] = useState("");
  const [maxCaloriesInput, setMaxCaloriesInput] = useState("");
  const [excludeEstimates, setExcludeEstimates] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [nlQuery, setNlQuery] = useState("");
  const [nlError, setNlError] = useState<string | undefined>(undefined);
  const [nlResult, setNlResult] = useState<AiSearchResult | null>(null);
  const [nlResultQuery, setNlResultQuery] = useState("");

  const maxPriceError = validateMaxPrice(maxPriceInput.trim());
  const minProteinError = validateWholeNumber(
    minProteinInput.trim(),
    "Enter whole grams like 25.",
  );
  const maxCaloriesError = validateWholeNumber(
    maxCaloriesInput.trim(),
    "Enter whole calories like 450.",
  );

  const debouncedMaxPrice = useDebouncedValue(
    maxPriceInput.trim(),
    FILTER_DEBOUNCE_MS,
  );
  const debouncedMinProtein = useDebouncedValue(
    minProteinInput.trim(),
    FILTER_DEBOUNCE_MS,
  );
  const debouncedMaxCalories = useDebouncedValue(
    maxCaloriesInput.trim(),
    FILTER_DEBOUNCE_MS,
  );

  const appliedMaxPricePaise =
    debouncedMaxPrice && !validateMaxPrice(debouncedMaxPrice)
      ? Math.round(Number(debouncedMaxPrice) * 100)
      : undefined;
  const appliedMinProtein =
    debouncedMinProtein &&
    !validateWholeNumber(debouncedMinProtein, "Enter whole grams like 25.")
      ? Number(debouncedMinProtein)
      : undefined;
  const appliedMaxCalories =
    debouncedMaxCalories &&
    !validateWholeNumber(debouncedMaxCalories, "Enter whole calories like 450.")
      ? Number(debouncedMaxCalories)
      : undefined;

  const campusQuery = useQuery({
    queryKey: ["campuses"],
    queryFn: ({ signal }) => api.getCampuses(signal),
    staleTime: 5 * 60_000,
  });

  const fitfuelQuery = useQuery({
    queryKey: [
      "fitfuel",
      campusId,
      diet,
      appliedMinProtein ?? null,
      appliedMaxCalories ?? null,
      appliedMaxPricePaise ?? null,
      excludeEstimates,
    ],
    queryFn: ({ signal }) =>
      api.getFitFuel(
        {
          campus_id: campusId,
          diet: diet ?? undefined,
          min_protein: appliedMinProtein,
          max_cal: appliedMaxCalories,
          max_price: appliedMaxPricePaise,
          exclude_estimates: excludeEstimates ? true : undefined,
          sort: "protein_per_rupee",
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });

  const nlSearchMutation = useMutation({
    mutationFn: (query: string) =>
      api.aiSearch({ query, campus_id: campusId }),
    onSuccess: (data, query) => {
      setNlResult(data);
      setNlResultQuery(query);
      setNlError(undefined);
      applySearchFilters(data.filters);
      setVisibleCount(PAGE_SIZE);
    },
    onError: (error) => {
      setNlResult(null);
      setNlResultQuery("");
      setNlError(describeError(error));
    },
  });

  const campusName =
    campusQuery.data?.find((campus) => campus.id === campusId)?.name ?? null;

  const hasActiveFilters =
    diet !== student.diet ||
    maxPriceInput.trim() !== "" ||
    minProteinInput.trim() !== "" ||
    maxCaloriesInput.trim() !== "" ||
    excludeEstimates;
  const hasAppliedFilters =
    diet !== student.diet ||
    appliedMaxPricePaise !== undefined ||
    appliedMinProtein !== undefined ||
    appliedMaxCalories !== undefined ||
    excludeEstimates;

  function clearNlOutcome() {
    setNlResult(null);
    setNlResultQuery("");
    setNlError(undefined);
    setNlQuery("");
  }

  function applySearchFilters(filters: SearchFilters) {
    setDiet(filters.diet);
    setMaxPriceInput(
      filters.max_price_paise !== null ? String(filters.max_price_paise / 100) : "",
    );
    setMinProteinInput(
      filters.min_protein_g !== null ? String(filters.min_protein_g) : "",
    );
    setMaxCaloriesInput(
      filters.max_calories !== null ? String(filters.max_calories) : "",
    );
    setExcludeEstimates(false);
  }

  function handleNlSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = nlQuery.trim();
    if (!trimmed) {
      setNlError("Describe what you are looking for, like high protein veg under ₹120.");
      return;
    }
    setNlError(undefined);
    nlSearchMutation.mutate(trimmed);
  }

  function resetFilters() {
    setDiet(student.diet);
    setMaxPriceInput("");
    setMinProteinInput("");
    setMaxCaloriesInput("");
    setExcludeEstimates(false);
    setVisibleCount(PAGE_SIZE);
    clearNlOutcome();
  }

  function changeDiet(nextDiet: Diet | null) {
    setDiet(nextDiet);
    setVisibleCount(PAGE_SIZE);
    clearNlOutcome();
  }

  function changeMaxPrice(value: string) {
    setMaxPriceInput(value);
    setVisibleCount(PAGE_SIZE);
    clearNlOutcome();
  }

  function changeMinProtein(value: string) {
    setMinProteinInput(value);
    setVisibleCount(PAGE_SIZE);
    clearNlOutcome();
  }

  function changeMaxCalories(value: string) {
    setMaxCaloriesInput(value);
    setVisibleCount(PAGE_SIZE);
    clearNlOutcome();
  }

  function toggleExcludeEstimates() {
    setExcludeEstimates((value) => !value);
    setVisibleCount(PAGE_SIZE);
    clearNlOutcome();
  }

  function quickPickMatches(pick: QuickPick): boolean {
    const rawPrice = maxPriceInput.trim();
    if (
      !rawPrice ||
      maxPriceError ||
      Math.round(Number(rawPrice) * 100) !== pick.maxPriceRupees * 100
    ) {
      return false;
    }
    return (
      minProteinInput.trim() === "" &&
      maxCaloriesInput.trim() === "" &&
      !excludeEstimates
    );
  }

  function applyQuickPick(pick: QuickPick) {
    setVisibleCount(PAGE_SIZE);
    clearNlOutcome();
    if (quickPickMatches(pick)) {
      setMaxPriceInput("");
      return;
    }
    setMaxPriceInput(String(pick.maxPriceRupees));
    setMinProteinInput("");
    setMaxCaloriesInput("");
    setExcludeEstimates(false);
  }

  const nlActive = nlResult !== null;
  const meals = nlResult ? nlResult.results : (fitfuelQuery.data ?? []);
  const count = meals.length;
  const visibleMeals = meals.slice(0, visibleCount);
  const remaining = count - visibleMeals.length;
  const isInitialLoading =
    !nlActive && fitfuelQuery.isPending && !fitfuelQuery.isError;
  const countLabel = nlActive
    ? count === 1
      ? `1 meal matches “${nlResultQuery}”`
      : `${count} meals match “${nlResultQuery}”`
    : hasAppliedFilters
      ? count === 1
        ? "1 meal matches your filters"
        : `${count} meals match your filters`
      : count === 1
        ? "1 meal ranked by protein per rupee"
        : `${count} meals ranked by protein per rupee`;

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Protein per rupee
          </p>
          <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
            FitFuel
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            {campusName
              ? `Meals at ${campusName} ranked by protein per rupee. Every nutrition number shows whether it's provider data or an estimate.`
              : "Meals on your campus ranked by protein per rupee. Every nutrition number shows whether it's provider data or an estimate."}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-muted lg:mt-1">
          <SparkIcon className="h-3.5 w-3.5" />
          Deterministic ranking
        </span>
      </header>

      <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <Card raised className="space-y-4 lg:sticky lg:top-20">
          <form
            onSubmit={handleNlSubmit}
            className="space-y-2.5 border-b border-border pb-4"
          >
            <TextField
              label="Natural-language search"
              value={nlQuery}
              onChange={(value) => {
                setNlQuery(value);
                if (nlError) setNlError(undefined);
              }}
              placeholder="e.g. high protein veg under ₹120"
              hint="Parses plain words into filters. Ranking stays deterministic."
              error={nlError}
              suffix={<SparkIcon />}
              maxLength={200}
            />
            <Button
              type="submit"
              size="sm"
              fullWidth
              loading={nlSearchMutation.isPending}
            >
              <SparkIcon className="h-4 w-4" />
              {nlSearchMutation.isPending ? "Parsing…" : "Search meals"}
            </Button>
          </form>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-text">
              <SlidersIcon className="h-4 w-4 text-muted" />
              Filters
            </div>
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="px-3"
              >
                Reset
              </Button>
            )}
          </div>

          <div>
            <p id="fitfuel-diet-label" className="text-xs font-medium text-muted">
              Diet
            </p>
            <div
              role="group"
              aria-labelledby="fitfuel-diet-label"
              className="mt-1.5 flex flex-wrap gap-2"
            >
              {DIET_FILTERS.map((option) => (
                <Chip
                  key={option.value ?? "all"}
                  tone={option.value ?? "neutral"}
                  selected={diet === option.value}
                  onClick={() => changeDiet(option.value)}
                >
                  {option.label}
                </Chip>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Max price (₹)"
              inputMode="decimal"
              placeholder="e.g. 120"
              value={maxPriceInput}
              onChange={changeMaxPrice}
              error={maxPriceError}
            />
            <TextField
              label="Min protein (g)"
              inputMode="numeric"
              placeholder="e.g. 25"
              value={minProteinInput}
              onChange={changeMinProtein}
              error={minProteinError}
            />
            <TextField
              label="Max calories (kcal)"
              inputMode="numeric"
              placeholder="e.g. 500"
              value={maxCaloriesInput}
              onChange={changeMaxCalories}
              error={maxCaloriesError}
              className="col-span-2"
            />
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={excludeEstimates}
            onClick={toggleExcludeEstimates}
            className="flex min-h-[44px] w-full items-start justify-between gap-3 rounded-input border border-border bg-bg p-3 text-left transition-colors duration-150 hover:bg-surface-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium text-text">
                Exclude estimates
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                Only show meals with provider-supplied nutrition.
              </span>
            </span>
            <span
              aria-hidden="true"
              className={cx(
                "mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors duration-150",
                excludeEstimates
                  ? "border-primary bg-primary"
                  : "border-border bg-surface-2",
              )}
            >
              <span
                className={cx(
                  "block h-[18px] w-[18px] rounded-full border transition-transform duration-150",
                  excludeEstimates
                    ? "translate-x-[20px] border-primary-ink/20 bg-primary-ink"
                    : "translate-x-0 border-border bg-surface",
                )}
              />
            </span>
          </button>

          <p className="text-xs leading-relaxed text-muted">
            Limits apply per meal and combine with diet. Leave a field blank for
            no limit.
            {diet === student.diet &&
              ` Diet starts with your profile (${DIET_LABEL[student.diet]}).`}
          </p>
        </Card>

        <div className="min-w-0 space-y-4">
          {nlResult && (
            <Card
              className="space-y-2.5 border-primary/30 bg-primary/5"
              aria-labelledby="nl-search-result-heading"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Natural-language search
                  </p>
                  <p
                    id="nl-search-result-heading"
                    className="mt-0.5 break-words text-sm font-medium text-text"
                  >
                    “{nlResultQuery}”
                  </p>
                </div>
                <AiModeBadge mode={nlResult.mode} />
              </div>
              {nlResult.explanation && (
                <p className="text-sm leading-relaxed text-text">
                  {nlResult.explanation}
                </p>
              )}
              <div
                role="group"
                aria-label="Parsed filters"
                className="flex flex-wrap items-center gap-1.5"
              >
                {nlResult.filters.diet !== null && (
                  <Chip tone={nlResult.filters.diet}>
                    {DIET_LABEL[nlResult.filters.diet]}
                  </Chip>
                )}
                {nlResult.filters.max_price_paise !== null && (
                  <Chip>Max {formatPaise(nlResult.filters.max_price_paise)}</Chip>
                )}
                {nlResult.filters.min_protein_g !== null && (
                  <Chip>At least {nlResult.filters.min_protein_g} g protein</Chip>
                )}
                {nlResult.filters.max_calories !== null && (
                  <Chip>At most {nlResult.filters.max_calories} kcal</Chip>
                )}
                {nlResult.filters.diet === null &&
                  nlResult.filters.max_price_paise === null &&
                  nlResult.filters.min_protein_g === null &&
                  nlResult.filters.max_calories === null && <Chip>No filters</Chip>}
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="-ml-2"
                onClick={resetFilters}
              >
                Clear search
              </Button>
            </Card>
          )}

          <div>
            <p id="fitfuel-quick-label" className="text-xs font-medium text-muted">
              Quick picks
            </p>
            <div
              role="group"
              aria-labelledby="fitfuel-quick-label"
              className="mt-1.5 flex flex-wrap gap-2"
            >
              {QUICK_PICKS.map((pick) => (
                <Chip
                  key={pick.id}
                  selected={quickPickMatches(pick)}
                  onClick={() => applyQuickPick(pick)}
                >
                  {pick.label}
                </Chip>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-text" aria-live="polite">
                {isInitialLoading
                  ? "Loading meals…"
                  : !nlActive && fitfuelQuery.isError
                    ? "Couldn't load FitFuel meals"
                    : countLabel}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                {nlActive
                  ? "Filters parsed from your words; matching and ranking still run in the deterministic FitFuel engine."
                  : "Highest protein per rupee first. Ties go to the lower price, then more protein."}
              </p>
            </div>
            {!nlActive && fitfuelQuery.isFetching && !fitfuelQuery.isPending && (
              <span className="text-xs text-muted">Updating…</span>
            )}
          </div>

          {isInitialLoading ? (
            <FitFuelSkeleton />
          ) : !nlActive && fitfuelQuery.isError ? (
            <ErrorState
              title="Couldn't load FitFuel meals"
              message={describeError(fitfuelQuery.error)}
              code={errorCode(fitfuelQuery.error)}
              onRetry={() => void fitfuelQuery.refetch()}
            />
          ) : count === 0 ? (
            nlActive ? (
              <EmptyState
                title="No meals match this search"
                description="Try a higher price or calorie cap, a lower protein target, another diet, or clear the search."
                icon={<SparkIcon className="h-5 w-5" />}
                action={
                  <Button variant="secondary" size="sm" onClick={resetFilters}>
                    Clear search
                  </Button>
                }
              />
            ) : hasActiveFilters ? (
              <EmptyState
                title="No meals match these filters"
                description="Try a higher price or calorie cap, a lower protein target, another diet, or include estimates."
                icon={<SlidersIcon className="h-5 w-5" />}
                action={
                  <Button variant="secondary" size="sm" onClick={resetFilters}>
                    Reset filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                title="No meals for your diet on this campus yet"
                description={`No ${DIET_LABEL[student.diet].toLowerCase()} meals are listed at your campus yet. You can still browse every diet.`}
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => changeDiet(null)}
                  >
                    Show all diets
                  </Button>
                }
              />
            )
          ) : (
            <>
              <ul
                aria-label="FitFuel ranked meals"
                className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3"
              >
                {visibleMeals.map((meal, index) => (
                  <li key={meal.id} className="h-full">
                    <FitFuelCard item={meal} rank={index + 1} />
                  </li>
                ))}
              </ul>
              {remaining > 0 && (
                <div className="flex flex-col items-stretch gap-2 pt-1 sm:flex-row sm:items-center sm:justify-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setVisibleCount((current) => current + PAGE_SIZE)
                    }
                  >
                    Show {Math.min(PAGE_SIZE, remaining)} more
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setVisibleCount(count)}
                  >
                    Show all {count} meals
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** FitFuel (PRD F6): filter meals and rank them by protein per rupee (engines/fitfuel.py). */
export default function FitFuelPage() {
  const { student } = useSession();
  if (!student) return <SignedOutGate />;
  return <FitFuelContent key={student.id} student={student} />;
}
