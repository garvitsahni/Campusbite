import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Chip } from "../components/Chip";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { ArrowLeftIcon, MapPinIcon } from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { McpActivityDrawer } from "../components/McpActivityDrawer";
import {
  McpModeBadge,
  McpModeNotice,
  McpSourceBadge,
} from "../components/McpModeBadge";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import { TextField } from "../components/TextField";
import {
  api,
  type Drop,
  type DropCreateRequest,
  type McpAddressesResult,
  type McpMenuResult,
  type McpSearchResult,
} from "../lib/api";
import { cx } from "../lib/cx";
import { describeError, errorCode } from "../lib/errors";
import { formatPaise } from "../lib/format";
import { useSession } from "../lib/session";

const SEARCH_SUGGESTIONS = ["tiffin", "dosa", "veg", "lunch", "kitchen"];

function toLocalInputValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function defaultWindowInputs() {
  const now = new Date();
  const plus = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
  return {
    window_start: toLocalInputValue(plus(3)),
    window_end: toLocalInputValue(plus(4)),
    cutoff_at: toLocalInputValue(plus(2)),
  };
}

/** Convert a datetime-local input value to the API's naive UTC timestamp. */
function toApiUtc(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toISOString().slice(0, 19);
}

function errorText(error: unknown): string {
  const code = errorCode(error);
  const message = describeError(error);
  return code && !message.includes(code) ? `${code}: ${message}` : message;
}

function SignedOutGate() {
  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Campus Drops
        </p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          Start a drop
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          Pick a campus to search campus kitchens through the MCP adapter and start a
          group drop.
        </p>
      </header>
      <EmptyState
        title="Pick a campus to start a drop"
        description="Drops and pickup points are tied to your campus student profile."
        action={<LinkButton to="/onboarding">Open the demo</LinkButton>}
      />
    </section>
  );
}

function MenuPreview({
  pickupId,
  restaurantId,
  restaurantName,
}: {
  pickupId: number;
  restaurantId: number;
  restaurantName: string;
}) {
  const menuQuery = useQuery({
    queryKey: ["mcp-menu", pickupId, restaurantId],
    queryFn: () =>
      api.callMcpTool<McpMenuResult>("get_restaurant_menu", {
        restaurantId,
        addressId: pickupId,
        pageSize: 8,
      }),
  });

  if (menuQuery.isPending) {
    return (
      <div className="space-y-2" role="status" aria-label="Loading menu" aria-busy="true">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-14 w-full" rounded="md" />
        <Skeleton className="h-14 w-full" rounded="md" />
      </div>
    );
  }
  if (menuQuery.isError) {
    return (
      <ErrorState
        title="Couldn't load this menu"
        message={describeError(menuQuery.error)}
        code={errorCode(menuQuery.error)}
        onRetry={() => void menuQuery.refetch()}
      />
    );
  }
  const menu = menuQuery.data.result;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-text">
          <span className="font-semibold">{restaurantName}</span>{" "}
          <span className="text-muted">
            · {menu.total_categories} categories from the adapter (preview only)
          </span>
        </p>
        <McpSourceBadge source={menuQuery.data.source} />
      </div>
      {menu.categories.length === 0 ? (
        <EmptyState
          title="No menu categories returned"
          description="The adapter returned an empty menu for this kitchen."
        />
      ) : (
        <div className="space-y-3">
          {menu.categories.slice(0, 2).map((category) => (
            <div key={category.category_id}>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                {category.title}
              </p>
              <ul className="mt-1.5 divide-y divide-border rounded-input border border-border">
                {category.items.slice(0, 3).map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                  >
                    <span className="min-w-0 text-text">
                      {item.name}
                      <span className="ml-2 text-xs text-muted">
                        {item.is_veg ? "Veg" : "Non-veg"}
                      </span>
                    </span>
                    <span className="num shrink-0 font-medium text-text">
                      {formatPaise(item.price_paise)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StartDropForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [pickupId, setPickupId] = useState<number | null>(null);
  const [queryText, setQueryText] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<number | null>(null);
  const [selectedRestaurantName, setSelectedRestaurantName] = useState("");
  const [windowStart, setWindowStart] = useState(() => defaultWindowInputs().window_start);
  const [windowEnd, setWindowEnd] = useState(() => defaultWindowInputs().window_end);
  const [cutoffAt, setCutoffAt] = useState(() => defaultWindowInputs().cutoff_at);
  const [actionError, setActionError] = useState<string | null>(null);

  const addressesQuery = useQuery({
    queryKey: ["mcp-addresses"],
    queryFn: () => api.callMcpTool<McpAddressesResult>("get_addresses", {}),
  });

  const addresses = addressesQuery.data?.result.addresses ?? [];
  const resolvedPickupId =
    pickupId ??
    addressesQuery.data?.result.resolution.default_address_id ??
    addresses[0]?.id ??
    null;

  const searchQuery = useQuery({
    queryKey: ["mcp-search", resolvedPickupId, submittedQuery],
    queryFn: () =>
      api.callMcpTool<McpSearchResult>("search_restaurants", {
        query: submittedQuery,
        addressId: resolvedPickupId,
      }),
    enabled: Boolean(resolvedPickupId && submittedQuery),
  });

  const createMutation = useMutation({
    mutationFn: (payload: DropCreateRequest) => api.createDrop(payload),
    onSuccess: (drop: Drop) => {
      queryClient.setQueryData(["drop", drop.id], drop);
      void queryClient.invalidateQueries({ queryKey: ["drops"] });
      navigate(`/drops/${drop.id}`);
    },
    onError: (error) => setActionError(errorText(error)),
  });

  function runSearch(term: string) {
    const trimmed = term.trim();
    setQueryText(trimmed);
    setSubmittedQuery(trimmed);
    setSelectedRestaurantId(null);
    setSelectedRestaurantName("");
    setActionError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resolvedPickupId || !selectedRestaurantId) return;
    if (!windowStart || !windowEnd || !cutoffAt) {
      setActionError("Pick a collection window start, end and join cutoff.");
      return;
    }
    if (windowEnd <= windowStart || cutoffAt > windowEnd) {
      setActionError("Window end must be after start, and cutoff must be at or before window end.");
      return;
    }
    setActionError(null);
    createMutation.mutate({
      provider_id: selectedRestaurantId,
      pickup_point_id: resolvedPickupId,
      window_start: toApiUtc(windowStart),
      window_end: toApiUtc(windowEnd),
      cutoff_at: toApiUtc(cutoffAt),
    });
  }

  const searchResult = searchQuery.data?.result;
  const selectedRestaurant = searchResult?.restaurants.find(
    (restaurant) => restaurant.id === selectedRestaurantId,
  );

  return (
    <form className="space-y-5" onSubmit={handleSubmit}>
      <Link
        to="/drops"
        className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-muted hover:text-text"
      >
        <ArrowLeftIcon /> All drops
      </Link>

      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Campus Drops
        </p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          Start a drop
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted">
          Search campus kitchens through the Swiggy Food MCP adapter, pick a
          restaurant and pickup point, then share the drop link or QR with friends.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-muted">
            Adapter source: <McpModeBadge />
          </span>
          <McpActivityDrawer />
        </div>
      </header>

      <McpModeNotice />

      {actionError && (
        <p
          role="alert"
          className="rounded-input border border-danger/40 bg-danger/5 px-3 py-2 text-sm leading-relaxed text-text"
        >
          {actionError}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="space-y-5">
          <Card raised className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-text">
                1. Pickup point
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Returned by the adapter&apos;s <span className="num">get_addresses</span>{" "}
                tool for your campus.
              </p>
            </div>
            {addressesQuery.isPending ? (
              <div className="space-y-2" role="status" aria-label="Loading pickup points" aria-busy="true">
                <Skeleton className="h-11 w-full" rounded="full" />
                <Skeleton className="h-11 w-3/4" rounded="full" />
              </div>
            ) : addressesQuery.isError ? (
              <ErrorState
                title="Couldn't load pickup points"
                message={describeError(addressesQuery.error)}
                code={errorCode(addressesQuery.error)}
                onRetry={() => void addressesQuery.refetch()}
              />
            ) : addresses.length === 0 ? (
              <EmptyState
                title="No pickup points returned"
                description="The adapter returned no pickup points for your campus."
              />
            ) : (
              <ul className="flex flex-wrap gap-2" aria-label="Pickup points">
                {addresses.map((address) => (
                  <li key={address.id}>
                    <Chip
                      selected={resolvedPickupId === address.id}
                      onClick={() => {
                        setPickupId(address.id);
                        setSelectedRestaurantId(null);
                      }}
                    >
                      <MapPinIcon className="h-3.5 w-3.5" />
                      {address.address_line}
                    </Chip>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card raised className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-text">
                2. Search kitchens
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Uses the adapter&apos;s <span className="num">search_restaurants</span>{" "}
                tool with your pickup address.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <TextField
                className="min-w-[200px] flex-1"
                label="Search kitchens or dishes"
                value={queryText}
                onChange={setQueryText}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    if (queryText.trim()) runSearch(queryText);
                  }
                }}
                hint="Try tiffin, dosa, veg, lunch or kitchen."
              />
              <Button
                type="button"
                disabled={!queryText.trim() || !resolvedPickupId}
                onClick={() => runSearch(queryText)}
              >
                Search
              </Button>
            </div>
            <div className="flex flex-wrap gap-2" aria-label="Search suggestions">
              {SEARCH_SUGGESTIONS.map((term) => (
                <Chip
                  key={term}
                  selected={submittedQuery === term}
                  disabled={!resolvedPickupId}
                  onClick={() => runSearch(term)}
                >
                  {term}
                </Chip>
              ))}
            </div>

            {!submittedQuery ? (
              <EmptyState
                title="Search campus kitchens"
                description="Pick a suggestion or type a kitchen, cuisine or dish to search through the adapter."
              />
            ) : searchQuery.isPending ? (
              <div className="space-y-2" role="status" aria-label="Searching kitchens" aria-busy="true">
                {[0, 1, 2].map((key) => (
                  <div key={key} className="rounded-card border border-border p-3">
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="mt-2 h-3 w-2/3" />
                  </div>
                ))}
              </div>
            ) : searchQuery.isError ? (
              <ErrorState
                title="Search failed"
                message={describeError(searchQuery.error)}
                code={errorCode(searchQuery.error)}
                onRetry={() => void searchQuery.refetch()}
              />
            ) : !searchResult || searchResult.restaurants.length === 0 ? (
              <EmptyState
                title={`No kitchens match "${submittedQuery}"`}
                description="Try another search term such as tiffin, dosa, veg or kitchen."
                action={
                  <Button variant="secondary" size="sm" onClick={() => runSearch("kitchen")}>
                    Search kitchen
                  </Button>
                }
              />
            ) : (
              <ul className="space-y-2" aria-label="Restaurant results">
                {searchResult.restaurants.map((restaurant) => {
                  const selected = restaurant.id === selectedRestaurantId;
                  return (
                    <li key={restaurant.id}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setSelectedRestaurantId(restaurant.id);
                          setSelectedRestaurantName(restaurant.name);
                          setActionError(null);
                        }}
                        className={cx(
                          "w-full rounded-card border p-3 text-left transition-colors duration-150",
                          selected
                            ? "border-primary bg-primary/5"
                            : "border-border bg-surface hover:bg-surface-2",
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-text">{restaurant.name}</p>
                            <p className="mt-0.5 text-xs text-muted">
                              {restaurant.cuisines.join(", ")} · {restaurant.distance_km} km ·{" "}
                              {restaurant.total_ratings} ratings
                              {restaurant.avg_rating !== null
                                ? ` · ${restaurant.avg_rating.toFixed(1)}`
                                : " · New"}
                            </p>
                          </div>
                          <span className="shrink-0 text-xs font-medium text-text">
                            {selected ? "Selected" : "Pick"}
                          </span>
                        </div>
                        {restaurant.cost_for_two_paise !== null && (
                          <p className="num mt-1.5 text-xs text-muted">
                            Cost for two {formatPaise(restaurant.cost_for_two_paise)}
                          </p>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {selectedRestaurantId && resolvedPickupId && (
            <Card raised className="space-y-3">
              <h2 className="font-display text-xl font-semibold text-text">
                3. Menu preview
              </h2>
              <MenuPreview
                pickupId={resolvedPickupId}
                restaurantId={selectedRestaurantId}
                restaurantName={selectedRestaurantName}
              />
            </Card>
          )}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-20">
          <Card raised className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-text">
                4. Window &amp; cutoff
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Times use your device timezone and are sent to the API as UTC.
              </p>
            </div>
            <TextField
              label="Collection window starts"
              type="datetime-local"
              value={windowStart}
              onChange={setWindowStart}
            />
            <TextField
              label="Collection window ends"
              type="datetime-local"
              value={windowEnd}
              onChange={setWindowEnd}
            />
            <TextField
              label="Join cutoff"
              type="datetime-local"
              value={cutoffAt}
              onChange={setCutoffAt}
              hint="Joins close at this time. Must be at or before the window end."
            />

            <dl className="space-y-1.5 rounded-input bg-surface-2 p-3 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Pickup</dt>
                <dd className="text-right font-medium text-text">
                  {addresses.find((a) => a.id === resolvedPickupId)?.address_line ?? "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Restaurant</dt>
                <dd className="text-right font-medium text-text">
                  {selectedRestaurant?.name ?? "Not picked yet"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Payments &amp; delivery</dt>
                <dd>
                  <SimulatedBadge />
                </dd>
              </div>
            </dl>

            <Button
              type="submit"
              fullWidth
              loading={createMutation.isPending}
              disabled={!resolvedPickupId || !selectedRestaurantId || !windowStart || !windowEnd}
            >
              Start drop
            </Button>
            <p className="text-xs leading-relaxed text-muted">
              Creating the drop adds you as host. Friends can then join with the share
              link or QR and the shared cart fills as they join.
            </p>
          </Card>
        </aside>
      </div>
    </form>
  );
}

/** Start a drop (PRD F11): adapter search/menu discovery, pickup and window, create as host. */
export default function StartDropPage() {
  const { student } = useSession();
  if (!student) return <SignedOutGate />;
  return <StartDropForm />;
}
