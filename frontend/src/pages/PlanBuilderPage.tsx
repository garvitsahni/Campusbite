import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Chip } from "../components/Chip";
import { ConfirmSheet, type ConfirmSheetBreakdownRow } from "../components/ConfirmSheet";
import { DietDot } from "../components/DietDot";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { CheckIcon, ChevronRightIcon } from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import { TextField } from "../components/TextField";
import {
  api,
  type Meal,
  type MealSlot,
  type Provider,
  type Quote,
  type QuoteRequest,
  type Student,
} from "../lib/api";
import { SLOT_LABEL } from "../lib/calendar";
import { cx } from "../lib/cx";
import { DIET_LABEL } from "../lib/catalog";
import { describeError, errorCode } from "../lib/errors";
import {
  campusTodayIso,
  formatBps,
  formatIstDate,
  formatPaise,
  mondayFirstWeekday,
  weekdayName,
} from "../lib/format";
import { useSession } from "../lib/session";

const PLAN_SLOTS: MealSlot[] = ["breakfast", "lunch", "snack", "dinner"];
const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY_PRESETS: Array<{ label: string; days: number[] }> = [
  { label: "Mon–Fri", days: [0, 1, 2, 3, 4] },
  { label: "Every day", days: [0, 1, 2, 3, 4, 5, 6] },
];
const TERMS: Array<{ days: number; label: string; note: string }> = [
  { days: 7, label: "1 week", note: "7 days" },
  { days: 28, label: "4 weeks", note: "28 days" },
];
const WEEKDAY_BUTTON =
  "min-h-[44px] rounded-full border px-0 text-sm font-medium transition-colors duration-150";

interface SlotSelection {
  providerId: number | null;
  mealId: number | null;
}

type SlotSelections = Partial<Record<MealSlot, SlotSelection>>;

function sameDays(a: number[], b: number[]): boolean {
  return a.length === b.length && [...a].sort((x, y) => x - y).every((day, i) => day === b[i]);
}

function SlotCard({
  slot,
  selection,
  providers,
  diet,
  onAdd,
  onSetProvider,
  onSetMeal,
  onRemove,
}: {
  slot: MealSlot;
  selection: SlotSelection | undefined;
  providers: Provider[];
  diet: Student["diet"];
  onAdd: () => void;
  onSetProvider: (providerId: number | null) => void;
  onSetMeal: (mealId: number) => void;
  onRemove: () => void;
}) {
  const slotName = SLOT_LABEL[slot].toLowerCase();
  const providerId = selection?.providerId ?? null;
  const mealsQuery = useQuery({
    queryKey: ["meals", "plan", providerId ?? 0, slot, diet],
    queryFn: ({ signal }) =>
      api.getMeals(
        { provider_id: providerId as number, slot, diet },
        signal,
      ),
    enabled: providerId != null,
  });
  const meals: Meal[] = mealsQuery.data ?? [];
  const selectedMeal = meals.find((meal) => meal.id === selection?.mealId);

  if (!selection) {
    return (
      <Card className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-text">{SLOT_LABEL[slot]}</p>
          <p className="text-xs text-muted">Not in your plan</p>
        </div>
        <Button variant="secondary" size="sm" onClick={onAdd}>
          Add {slotName}
        </Button>
      </Card>
    );
  }

  const provider = providers.find((item) => item.id === providerId);

  return (
    <Card raised className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            {SLOT_LABEL[slot]}
          </p>
          <p className="mt-0.5 text-sm font-medium text-text">
            {selectedMeal
              ? selectedMeal.name
              : provider
                ? `Choose a meal from ${provider.name}`
                : `Choose a kitchen for ${slotName}`}
          </p>
          {selectedMeal && (
            <p className="num mt-0.5 text-xs text-muted">
              {formatPaise(selectedMeal.price_paise)} per meal
            </p>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={onRemove} className="shrink-0 px-3">
          Remove
        </Button>
      </div>

      <label className="block space-y-1.5">
        <span className="block text-sm font-medium text-text">
          Kitchen for {slotName}
        </span>
        <select
          aria-label={`Kitchen for ${slotName}`}
          value={providerId ?? ""}
          onChange={(event) =>
            onSetProvider(event.target.value ? Number(event.target.value) : null)
          }
          className="min-h-[48px] w-full rounded-input border border-border bg-surface px-3 text-base text-text focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <option value="">Choose a kitchen</option>
          {providers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>

      {providerId === null ? (
        <p className="text-xs leading-relaxed text-muted">
          Pick a kitchen to see its {DIET_LABEL[diet].toLowerCase()} {slotName} meals
          on your campus.
        </p>
      ) : mealsQuery.isPending ? (
        <div className="space-y-2" role="status" aria-label="Loading meals" aria-busy="true">
          <Skeleton className="h-14 w-full" rounded="md" />
          <Skeleton className="h-14 w-full" rounded="md" />
        </div>
      ) : mealsQuery.isError ? (
        <ErrorState
          title="Couldn't load meals"
          message={describeError(mealsQuery.error)}
          code={errorCode(mealsQuery.error)}
          onRetry={() => void mealsQuery.refetch()}
        />
      ) : meals.length === 0 ? (
        <p className="rounded-input border border-dashed border-border bg-bg px-3 py-3 text-sm text-muted">
          No {DIET_LABEL[diet].toLowerCase()} {slotName} meals from this kitchen. Try
          another kitchen.
        </p>
      ) : (
        <div
          role="radiogroup"
          aria-label={`${SLOT_LABEL[slot]} meal`}
          className="grid gap-2 md:grid-cols-2"
        >
          {meals.map((meal) => {
            const selected = selection.mealId === meal.id;
            return (
              <label
                key={meal.id}
                className={cx(
                  "flex min-h-[56px] cursor-pointer items-center gap-3 rounded-input border p-3 transition-all duration-150",
                  selected
                    ? "border-primary bg-primary/10"
                    : "border-border bg-surface hover:border-primary/40 hover:bg-surface-2",
                )}
              >
                <input
                  type="radio"
                  name={`meal-${slot}`}
                  value={meal.id}
                  checked={selected}
                  onChange={() => onSetMeal(meal.id)}
                  className="h-4 w-4 shrink-0 accent-primary"
                />
                <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-input bg-surface-2">
                  {meal.image_url ? (
                    <img
                      src={meal.image_url}
                      alt={meal.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center font-display text-base font-semibold text-text">
                      {meal.name.trim().charAt(0).toUpperCase() || "?"}
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium text-text">{meal.name}</span>
                    <span className="num shrink-0 text-sm font-semibold text-text">
                      {formatPaise(meal.price_paise)}
                    </span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span className="inline-flex items-center gap-1">
                      <DietDot diet={meal.diet} size="sm" />
                      {DIET_LABEL[meal.diet]}
                    </span>
                    {meal.protein_g !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="num">{meal.protein_g} g protein</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="num">{meal.calories} kcal</span>
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function SlotsSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading meals" aria-busy="true">
      {[0, 1, 2, 3].map((key) => (
        <div
          key={key}
          className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-4"
        >
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-32" />
          </div>
          <Skeleton className="h-11 w-24" rounded="full" />
        </div>
      ))}
    </div>
  );
}

function QuoteSkeleton() {
  return (
    <Card raised className="space-y-3" aria-busy="true">
      <div role="status" aria-label="Loading quote">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="mt-2 h-6 w-40" />
        <div className="mt-4 space-y-2.5">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-3/4" />
        </div>
        <div className="mt-4 space-y-2 border-t border-border pt-4">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-6 w-1/2" />
        </div>
        <Skeleton className="mt-4 h-12 w-full" rounded="full" />
      </div>
    </Card>
  );
}

function QuoteBreakdown({
  quote,
  walletPaise,
}: {
  quote: Quote;
  walletPaise: number | null;
}) {
  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Live quote
        </p>
        <h2 className="mt-1 font-display text-xl font-semibold leading-snug text-text">
          {quote.term_days === 7 ? "1-week" : "4-week"} plan
        </h2>
        <p className="mt-0.5 text-xs text-muted">
          {formatIstDate(quote.start_date)} –{" "}
          {formatIstDate(quote.end_date, { year: true })}
        </p>
      </div>

      <ul className="space-y-2.5 border-t border-border pt-3">
        {quote.lines.map((line) => (
          <li key={line.meal_id} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-text">{line.name}</p>
              <p className="num text-xs text-muted">
                {formatPaise(line.price_paise)} × {line.occurrences} meals
              </p>
            </div>
            <span className="num shrink-0 text-sm font-semibold text-text">
              {formatPaise(line.gross_paise)}
            </span>
          </li>
        ))}
      </ul>

      <dl className="space-y-1.5 border-t border-border pt-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted">Gross total</dt>
          <dd className="num font-medium text-text">{formatPaise(quote.gross_paise)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted">
            Plan discount ({formatBps(quote.discount_bps)})
          </dt>
          <dd className="num font-medium text-text">
            −{formatPaise(quote.discount_paise)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2">
          <dt className="text-base font-semibold text-text">Net total</dt>
          <dd className="num text-lg font-semibold text-text">
            {formatPaise(quote.net_paise)}
          </dd>
        </div>
      </dl>

      <div className="space-y-2 rounded-input bg-surface-2 p-3 text-xs leading-relaxed text-muted">
        {walletPaise !== null && walletPaise > 0 ? (
          <p>
            Wallet credit available:{" "}
            <span className="num font-semibold text-text">{formatPaise(walletPaise)}</span>
            . It is applied automatically at checkout.
          </p>
        ) : (
          <p>
            Wallet credit from skipped or paused meals is applied automatically at
            checkout if you have any.
          </p>
        )}
        <p className="flex items-center gap-2">
          <SimulatedBadge />
          <span>Payment is simulated in this prototype.</span>
        </p>
      </div>
    </div>
  );
}

function SignedOutGate() {
  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Virtual Mess
        </p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          Plan builder
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          Build a weekly or four-week mess plan, priced by the rules engine with a
          transparent breakdown.
        </p>
      </header>
      <EmptyState
        title="Verify your college email first"
        description="Plans use kitchens and meals on your campus. Pick your campus and verify your college email to build one."
        action={<LinkButton to="/onboarding">Start onboarding</LinkButton>}
      />
    </section>
  );
}

function PlanBuilder({ student }: { student: Student }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const today = useState(() => campusTodayIso())[0];
  const [selections, setSelections] = useState<SlotSelections>({});
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [startDate, setStartDate] = useState(today);
  const [termDays, setTermDays] = useState(28);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const providersQuery = useQuery({
    queryKey: ["providers", "plan", student.campus_id, student.diet],
    queryFn: ({ signal }) =>
      api.getProviders({ campus_id: student.campus_id, diet: student.diet }, signal),
  });

  const meQuery = useQuery({
    queryKey: ["subscriptions", "me"],
    queryFn: ({ signal }) => api.getMySubscriptions(signal),
  });

  const providers = providersQuery.data ?? [];
  const walletPaise = meQuery.data?.wallet_credit_paise ?? null;

  const startDateError = !startDate
    ? "Pick a start date."
    : Number.isNaN(new Date(`${startDate}T00:00:00`).getTime())
      ? "Enter a valid date."
      : null;

  const selectedItems = PLAN_SLOTS.flatMap((slot) => {
    const selection = selections[slot];
    if (!selection || selection.mealId === null) return [];
    return [{ meal_id: selection.mealId, weekdays: [...weekdays].sort((a, b) => a - b) }];
  });

  const canQuote =
    selectedItems.length > 0 && weekdays.length > 0 && startDateError === null;
  const quotePayload: QuoteRequest = {
    term_days: termDays,
    start_date: startDate,
    items: selectedItems,
  };

  const quoteQuery = useQuery({
    queryKey: [
      "quote",
      termDays,
      startDate,
      JSON.stringify(quotePayload.items),
    ],
    queryFn: ({ signal }) => api.quoteSubscription(quotePayload, signal),
    enabled: canQuote,
    placeholderData: keepPreviousData,
  });

  const createMutation = useMutation({
    mutationFn: (payload: QuoteRequest) => api.createSubscription(payload),
    onSuccess: (result) => {
      setSheetOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["subscriptions", "me"] });
      navigate("/mess", { state: { created: result } });
    },
    onError: (error) => setCreateError(describeError(error)),
  });

  function updateSelection(slot: MealSlot, next: SlotSelection | undefined) {
    setSelections((prev) => {
      const copy = { ...prev };
      if (next === undefined) delete copy[slot];
      else copy[slot] = next;
      return copy;
    });
  }

  function toggleWeekday(day: number) {
    setWeekdays((prev) =>
      prev.includes(day)
        ? prev.filter((item) => item !== day)
        : [...prev, day].sort((a, b) => a - b),
    );
  }

  const quote = quoteQuery.data;
  const termLabel = termDays === 7 ? "1-week" : "4-week";
  const selectedCount = selectedItems.length;

  const subscribeBreakdown: ConfirmSheetBreakdownRow[] = quote
    ? [
        { label: "Gross total", value: formatPaise(quote.gross_paise) },
        {
          label: `Plan discount (${formatBps(quote.discount_bps)})`,
          value: `−${formatPaise(quote.discount_paise)}`,
          tone: "positive",
        },
        { label: "Net total", value: formatPaise(quote.net_paise) },
      ]
    : [];

  const subscribeDescription = quote
    ? `Starts ${formatIstDate(quote.start_date)} and runs until ${formatIstDate(
        quote.end_date,
        { year: true },
      )}. Payment is simulated; ${
        walletPaise !== null && walletPaise > 0
          ? `your ${formatPaise(walletPaise)} wallet credit is applied automatically at checkout.`
          : "any wallet credit is applied automatically at checkout."
      }${createError ? ` ${createError}` : ""}`
    : "";

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Virtual Mess
          </p>
          <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
            Plan builder
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            Pick a meal for the slots you want, choose your days and term, and the
            pricing engine prices it live. Plan discounts are applied automatically.
          </p>
        </div>
        <LinkButton to="/mess" variant="ghost" size="sm" className="shrink-0">
          My Mess <ChevronRightIcon />
        </LinkButton>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6">
        <div className="min-w-0 space-y-5">
          <section aria-labelledby="meals-heading" className="space-y-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Step 1
              </p>
              <h2
                id="meals-heading"
                className="mt-1 font-display text-2xl font-semibold leading-tight text-text"
              >
                Pick your meals
              </h2>
              <p className="mt-1 text-sm text-muted">
                Showing {DIET_LABEL[student.diet].toLowerCase()} meals on your campus.
                Add the slots you want — lunch and dinner is a common pick.
              </p>
            </div>

            {providersQuery.isPending ? (
              <SlotsSkeleton />
            ) : providersQuery.isError ? (
              <ErrorState
                title="Couldn't load campus kitchens"
                message={describeError(providersQuery.error)}
                code={errorCode(providersQuery.error)}
                onRetry={() => void providersQuery.refetch()}
              />
            ) : providers.length === 0 ? (
              <EmptyState
                title="No kitchens match your diet yet"
                description={`No kitchens on this campus serve ${DIET_LABEL[student.diet].toLowerCase()} meals in the prototype data yet.`}
              />
            ) : (
              <div className="space-y-3">
                {PLAN_SLOTS.map((slot) => (
                  <SlotCard
                    key={slot}
                    slot={slot}
                    selection={selections[slot]}
                    providers={providers}
                    diet={student.diet}
                    onAdd={() =>
                      updateSelection(slot, { providerId: null, mealId: null })
                    }
                    onSetProvider={(providerId) =>
                      updateSelection(slot, { providerId, mealId: null })
                    }
                    onSetMeal={(mealId) =>
                      updateSelection(slot, {
                        providerId: selections[slot]?.providerId ?? null,
                        mealId,
                      })
                    }
                    onRemove={() => updateSelection(slot, undefined)}
                  />
                ))}
              </div>
            )}
          </section>

          <section aria-labelledby="schedule-heading" className="space-y-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Step 2
              </p>
              <h2
                id="schedule-heading"
                className="mt-1 font-display text-2xl font-semibold leading-tight text-text"
              >
                Days &amp; start date
              </h2>
            </div>
            <Card raised className="space-y-4">
              <div>
                <p id="weekday-label" className="text-sm font-medium text-text">
                  Days of the week
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {WEEKDAY_PRESETS.map((preset) => (
                    <Chip
                      key={preset.label}
                      selected={sameDays(weekdays, preset.days)}
                      onClick={() => setWeekdays(preset.days)}
                    >
                      {preset.label}
                    </Chip>
                  ))}
                </div>
                <div
                  role="group"
                  aria-labelledby="weekday-label"
                  className="mt-3 grid grid-cols-7 gap-1.5"
                >
                  {WEEKDAY_SHORT.map((label, day) => {
                    const selected = weekdays.includes(day);
                    return (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={selected}
                        aria-label={weekdayName(day)}
                        onClick={() => toggleWeekday(day)}
                        className={cx(
                          WEEKDAY_BUTTON,
                          selected
                            ? "border-primary bg-primary text-primary-ink"
                            : "border-border bg-surface text-text hover:bg-surface-2",
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {weekdays.length === 0 && (
                  <p role="alert" className="mt-2 text-sm text-danger">
                    Pick at least one day of the week.
                  </p>
                )}
              </div>

              <TextField
                label="Start date"
                type="date"
                value={startDate}
                onChange={setStartDate}
                min={today}
                error={startDateError ?? undefined}
                hint={`Starts on a ${weekdayName(mondayFirstWeekday(startDate || today))}. Dates use campus time.`}
              />
            </Card>
          </section>

          <section aria-labelledby="term-heading" className="space-y-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Step 3
              </p>
              <h2
                id="term-heading"
                className="mt-1 font-display text-2xl font-semibold leading-tight text-text"
              >
                Choose your term
              </h2>
            </div>
            <Card raised className="space-y-3">
              <div
                role="group"
                aria-label="Plan term"
                className="grid grid-cols-2 gap-3"
              >
                {TERMS.map((term) => {
                  const selected = termDays === term.days;
                  return (
                    <button
                      key={term.days}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setTermDays(term.days)}
                      className={cx(
                        "flex min-h-[64px] flex-col items-start justify-center gap-0.5 rounded-input border px-4 py-2.5 text-left transition-colors duration-150",
                        selected
                          ? "border-primary bg-primary/10 text-text"
                          : "border-border bg-surface text-text hover:bg-surface-2",
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-sm font-semibold">
                        {selected && <CheckIcon className="h-4 w-4 text-primary" />}
                        {term.label}
                      </span>
                      <span className="num text-xs text-muted">{term.note}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs leading-relaxed text-muted">
                A longer term unlocks a bigger plan discount from the pricing engine —
                the exact rate is shown in the live quote.
              </p>
            </Card>
          </section>
        </div>

        <aside aria-label="Live quote" className="lg:sticky lg:top-20">
          {selectedCount === 0 ? (
            <Card raised className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Live quote
              </p>
              <h2 className="font-display text-xl font-semibold leading-snug text-text">
                Your quote appears here
              </h2>
              <p className="text-sm leading-relaxed text-muted">
                Add at least one meal to see the gross total, plan discount and net
                total from the pricing engine. Nothing is charged until you confirm.
              </p>
            </Card>
          ) : !canQuote ? (
            <Card raised className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Live quote
              </p>
              <p className="text-sm leading-relaxed text-muted">
                Finish the highlighted field above to see your live quote.
              </p>
            </Card>
          ) : quoteQuery.isPending ? (
            <QuoteSkeleton />
          ) : quoteQuery.isError ? (
            <ErrorState
              title="Couldn't price this plan"
              message={describeError(quoteQuery.error)}
              code={errorCode(quoteQuery.error)}
              onRetry={() => void quoteQuery.refetch()}
            />
          ) : quote ? (
            <Card raised className="space-y-4">
              <QuoteBreakdown quote={quote} walletPaise={walletPaise} />
              <div className="space-y-2">
                <Button
                  fullWidth
                  size="lg"
                  loading={quoteQuery.isFetching || createMutation.isPending}
                  disabled={quoteQuery.isFetching}
                  onClick={() => {
                    setCreateError(null);
                    setSheetOpen(true);
                  }}
                >
                  Start {termLabel} plan
                </Button>
                {quoteQuery.isFetching && !quoteQuery.isPending && (
                  <p className="text-center text-xs text-muted" role="status">
                    Updating quote…
                  </p>
                )}
                {createError && !sheetOpen && (
                  <p role="alert" className="text-sm text-danger">
                    {createError}
                  </p>
                )}
              </div>
            </Card>
          ) : null}
        </aside>
      </div>

      <ConfirmSheet
        open={sheetOpen && quote !== undefined}
        title={`Start your ${termLabel} mess plan?`}
        description={subscribeDescription}
        breakdown={subscribeBreakdown}
        confirmLabel={createMutation.isPending ? "Subscribing…" : "Subscribe"}
        cancelLabel="Cancel"
        destructive={false}
        loading={createMutation.isPending}
        onConfirm={() => {
          if (!canQuote) return;
          createMutation.mutate(quotePayload);
        }}
        onCancel={() => {
          if (!createMutation.isPending) {
            setSheetOpen(false);
            setCreateError(null);
          }
        }}
      />
    </section>
  );
}

/** Plan builder (PRD F3): slot → provider/meal, weekdays, start date, term, live quote. */
export default function PlanBuilderPage() {
  const { student } = useSession();
  if (!student) return <SignedOutGate />;
  return <PlanBuilder student={student} />;
}
