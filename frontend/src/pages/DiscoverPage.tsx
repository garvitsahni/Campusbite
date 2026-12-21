import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Chip } from "../components/Chip";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { SlidersIcon } from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { ProviderCard } from "../components/ProviderCard";
import { Skeleton } from "../components/Skeleton";
import { TextField } from "../components/TextField";
import { api, type Diet } from "../lib/api";
import { DIET_LABEL, DIET_OPTIONS } from "../lib/catalog";
import { describeError, errorCode } from "../lib/errors";
import { useSession } from "../lib/session";
import { useDebouncedValue } from "../lib/useDebouncedValue";

const FILTER_DEBOUNCE_MS = 350;

const DIET_FILTERS: Array<{ value: Diet | null; label: string }> = [
  { value: null, label: "All" },
  ...DIET_OPTIONS.map((diet) => ({ value: diet, label: DIET_LABEL[diet] })),
];

function validateMaxPrice(raw: string): string | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return "Enter rupees like 120.";
  if (Number(value) <= 0) return "Enter an amount above ₹0.";
  return undefined;
}

function validateMinProtein(raw: string): string | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  if (!/^\d+$/.test(value)) return "Enter whole grams like 25.";
  return undefined;
}

function DiscoverSkeleton() {
  return (
    <div
      className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3"
      role="status"
      aria-label="Loading kitchens"
      aria-busy="true"
    >
      {[0, 1, 2, 3].map((key) => (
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
            <Skeleton className="h-6 w-14" rounded="full" />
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

/** Discover (PRD F2): campus providers with diet, max-price and min-protein filters. */
export default function DiscoverPage() {
  const { student } = useSession();

  const [diet, setDiet] = useState<Diet | null>(null);
  const [maxPriceInput, setMaxPriceInput] = useState("");
  const [minProteinInput, setMinProteinInput] = useState("");

  const maxPriceError = validateMaxPrice(maxPriceInput);
  const minProteinError = validateMinProtein(minProteinInput);

  const debouncedMaxPrice = useDebouncedValue(maxPriceInput.trim(), FILTER_DEBOUNCE_MS);
  const debouncedMinProtein = useDebouncedValue(minProteinInput.trim(), FILTER_DEBOUNCE_MS);

  const appliedMaxPrice =
    debouncedMaxPrice && !validateMaxPrice(debouncedMaxPrice)
      ? Math.round(Number(debouncedMaxPrice) * 100)
      : undefined;
  const appliedMinProtein =
    debouncedMinProtein && !validateMinProtein(debouncedMinProtein)
      ? Number(debouncedMinProtein)
      : undefined;

  const campusId = student?.campus_id;

  const campusQuery = useQuery({
    queryKey: ["campuses"],
    queryFn: ({ signal }) => api.getCampuses(signal),
    staleTime: 5 * 60_000,
    enabled: Boolean(student),
  });

  const providersQuery = useQuery({
    queryKey: [
      "providers",
      "discover",
      campusId ?? null,
      diet,
      appliedMaxPrice ?? null,
      appliedMinProtein ?? null,
    ],
    queryFn: ({ signal }) =>
      api.getProviders(
        {
          campus_id: campusId as number,
          diet: diet ?? undefined,
          max_price: appliedMaxPrice,
          min_protein: appliedMinProtein,
        },
        signal,
      ),
    enabled: Boolean(student),
    placeholderData: keepPreviousData,
  });

  const campusName =
    campusQuery.data?.find((campus) => campus.id === campusId)?.name ?? null;

  const hasActiveFilters =
    diet !== null || maxPriceInput.trim() !== "" || minProteinInput.trim() !== "";
  const hasAppliedFilters =
    diet !== null || appliedMaxPrice !== undefined || appliedMinProtein !== undefined;

  function clearFilters() {
    setDiet(null);
    setMaxPriceInput("");
    setMinProteinInput("");
  }

  if (!student) {
    return (
      <section className="space-y-5">
        <header className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Campus-aware
          </p>
          <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
            Discover
          </h1>
          <p className="text-sm leading-relaxed text-muted">
            Kitchens and tiffins near your campus, with verified ratings and full menus.
          </p>
        </header>
        <EmptyState
          title="Verify your college email first"
          description="Discover only shows kitchens that serve your campus. Pick your campus and verify your college email to get started."
          action={<LinkButton to="/onboarding">Start onboarding</LinkButton>}
        />
      </section>
    );
  }

  const providers = providersQuery.data ?? [];
  const count = providers.length;
  const isInitialLoading = providersQuery.isPending && !providersQuery.isError;
  const countLabel =
    count === 1
      ? hasAppliedFilters
        ? "1 kitchen matches your filters"
        : "1 kitchen on your campus"
      : `${count} kitchens ${hasAppliedFilters ? "match your filters" : "on your campus"}`;

  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Campus-aware
        </p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          Discover
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted">
          {campusName
            ? `Kitchens and tiffins serving ${campusName}, with verified ratings and full menus.`
            : "Kitchens and tiffins serving your campus, with verified ratings and full menus."}
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <Card raised className="space-y-4 lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-text">
              <SlidersIcon className="h-4 w-4 text-muted" />
              Filters
            </div>
            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="px-3">
                Clear all
              </Button>
            )}
          </div>

          <div>
            <p id="diet-filter-label" className="text-xs font-medium text-muted">
              Diet
            </p>
            <div
              role="group"
              aria-labelledby="diet-filter-label"
              className="mt-1.5 flex flex-wrap gap-2"
            >
              {DIET_FILTERS.map((option) => (
                <Chip
                  key={option.value ?? "all"}
                  tone={option.value ?? "neutral"}
                  selected={diet === option.value}
                  onClick={() => setDiet(option.value)}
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
              onChange={setMaxPriceInput}
              error={maxPriceError}
            />
            <TextField
              label="Min protein (g)"
              inputMode="numeric"
              placeholder="e.g. 25"
              value={minProteinInput}
              onChange={setMinProteinInput}
              error={minProteinError}
            />
          </div>

          <p className="text-xs leading-relaxed text-muted">
            Limits apply per meal. Leave a field blank for no limit.
          </p>
        </Card>

        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-text" aria-live="polite">
              {isInitialLoading
                ? "Loading kitchens…"
                : providersQuery.isError
                  ? "Couldn't load kitchens"
                  : countLabel}
            </p>
            {providersQuery.isFetching && !providersQuery.isPending && (
              <span className="text-xs text-muted">Updating…</span>
            )}
          </div>

          {hasAppliedFilters && !isInitialLoading && !providersQuery.isError && count > 0 && (
            <p className="-mt-1 text-xs text-muted">
              Prices show the range of meals that match your filters.
            </p>
          )}

          {isInitialLoading ? (
            <DiscoverSkeleton />
          ) : providersQuery.isError ? (
            <ErrorState
              title="Couldn't load kitchens"
              message={describeError(providersQuery.error)}
              code={errorCode(providersQuery.error)}
              onRetry={() => void providersQuery.refetch()}
            />
          ) : count === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                title="No kitchens match these filters"
                description="Try another diet, a higher max price or a lower protein target."
                icon={<SlidersIcon className="h-5 w-5" />}
                action={
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                title="No kitchens on this campus yet"
                description="No providers serve this campus in the prototype data yet."
              />
            )
          ) : (
            <ul className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
              {providers.map((provider) => (
                <li key={provider.id} className="h-full">
                  <ProviderCard provider={provider} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
