import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { CheckIcon } from "../components/Icons";
import { Chip } from "../components/Chip";
import { ConfirmSheet, type ConfirmSheetBreakdownRow } from "../components/ConfirmSheet";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { LinkButton } from "../components/LinkButton";
import { MessCalendar, type MessCalendarEntry } from "../components/MessCalendar";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import { TextField } from "../components/TextField";
import {
  api,
  type MealInstance,
  type MealSlot,
  type PausePreview,
  type PauseRequest,
  type SkipPreview,
  type SubscriptionCreateResult,
  type SubscriptionItem,
  type SubscriptionMeItem,
} from "../lib/api";
import { SLOT_LABEL, SLOT_ORDER } from "../lib/calendar";
import { cx } from "../lib/cx";
import { describeError, errorCode } from "../lib/errors";
import {
  campusTodayIso,
  formatBps,
  formatIstDate,
  formatMonthYear,
  formatPaise,
  pluralize,
  weekdayName,
} from "../lib/format";
import { useSession } from "../lib/session";

const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface MessLocationState {
  created?: SubscriptionCreateResult;
}

interface SkipSheetState {
  preview: SkipPreview;
  label: string;
}

function termLabel(termDays: number): string {
  if (termDays === 7) return "1-week";
  if (termDays === 28) return "4-week";
  return `${termDays}-day`;
}

function weekdaysSummary(items: SubscriptionItem[]): string {
  const days = [...new Set(items.map((item) => item.weekday))].sort((a, b) => a - b);
  if (days.length === 0) return "";
  if (days.length === 7) return "Every day";
  if (days.length === 5 && days.every((day, index) => day === index)) return "Mon–Fri";
  return days.map((day) => WEEKDAY_SHORT[day] ?? weekdayName(day).slice(0, 3)).join(", ");
}

function mealsBySlot(items: SubscriptionItem[]): Array<{ slot: MealSlot; names: string }> {
  const bySlot = new Map<MealSlot, string[]>();
  for (const item of items) {
    const names = bySlot.get(item.slot) ?? [];
    if (!names.includes(item.meal_name)) names.push(item.meal_name);
    bySlot.set(item.slot, names);
  }
  return [...bySlot.entries()]
    .sort((a, b) => SLOT_ORDER[a[0]] - SLOT_ORDER[b[0]])
    .map(([slot, names]) => ({ slot, names: names.join(", ") }));
}

function firstScheduledDate(sub: SubscriptionMeItem, today: string): string {
  const next = sub.instances
    .filter((instance) => instance.status === "scheduled" && instance.date >= today)
    .map((instance) => instance.date)
    .sort()[0];
  return next ?? today;
}

function toCalendarEntry(instance: MealInstance): MessCalendarEntry {
  return {
    id: instance.id,
    date: instance.date,
    slot: instance.slot,
    mealName: instance.meal_name,
    status: instance.status,
    creditPaise: instance.credit_paise,
    canSkip: instance.status === "scheduled",
  };
}

/** Default calendar day: today if it has meals, else the next scheduled day, else the latest day. */
function defaultCalendarDate(entries: MessCalendarEntry[], today: string): string {
  const dates = entries.map((entry) => entry.date).sort();
  if (dates.length === 0) return "";
  if (dates.includes(today)) return today;
  const upcoming = entries
    .map((entry) => entry.date)
    .filter((date) => date >= today)
    .sort()[0];
  return upcoming ?? dates[dates.length - 1];
}

function skipSheetDescription(preview: SkipPreview): string {
  const slot = SLOT_LABEL[preview.slot].toLowerCase();
  const when = formatIstDate(preview.meal_date);
  if (preview.credit_paise > 0) {
    return `${preview.meal_name} (${slot}) from ${preview.provider_name} on ${when}. You'll get ${formatPaise(preview.credit_paise)} in wallet credit — what you paid for this meal after the plan discount.`;
  }
  return `${preview.meal_name} (${slot}) on ${when}. No wallet credit — the skip cutoff has passed, so you'll get ${formatPaise(0)} back. You can still skip so the meal isn't prepared.`;
}

function pauseSheetDescription(preview: PausePreview): string {
  const start = formatIstDate(preview.start_date);
  const end = formatIstDate(preview.end_date, { year: true });
  const month = formatMonthYear(preview.start_date);
  const allowance = `It uses ${pluralize(preview.days_requested, "pause day")}, bringing ${month} to ${preview.days_after_this_month} of ${preview.max_pause_days_per_month} pause days used.`;
  if (preview.meals_paused > 0) {
    return `This pauses ${pluralize(preview.meals_paused, "scheduled meal")} from ${start} to ${end} and credits ${formatPaise(preview.credit_paise)} to your wallet. ${allowance}`;
  }
  return `No scheduled meals fall between ${start} and ${end}, so no credit is added. ${allowance}`;
}

function pauseDeniedMessage(preview: PausePreview): string {
  if (preview.reason === "PAUSE_LIMIT_EXCEEDED") {
    return `That would go over the ${preview.max_pause_days_per_month}-day monthly pause limit for ${formatMonthYear(preview.start_date)}. You've used ${pluralize(preview.days_used_this_month, "day")} and have ${pluralize(preview.days_remaining_this_month, "day")} left this month.`;
  }
  return "This pause can't be applied right now. Try a different start date or fewer days.";
}

function FeedbackBanner({
  tone,
  children,
  onDismiss,
}: {
  tone: "success" | "error";
  children: ReactNode;
  onDismiss: () => void;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "flex items-start justify-between gap-3 rounded-card border px-4 py-3 text-sm leading-relaxed text-text",
        tone === "success"
          ? "border-success/40 bg-success/5"
          : "border-danger/40 bg-danger/5",
      )}
    >
      <div className="flex items-start gap-2.5">
        {tone === "success" && (
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-success"
          >
            <CheckIcon className="h-3.5 w-3.5" />
          </span>
        )}
        <div className="min-w-0">{children}</div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
  );
}

function SubscriptionCard({
  sub,
  today,
  onNotice,
}: {
  sub: SubscriptionMeItem;
  today: string;
  onNotice: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseStart, setPauseStart] = useState(today);
  const [pauseDaysInput, setPauseDaysInput] = useState("1");
  const [pauseFormError, setPauseFormError] = useState<string | null>(null);
  const [pauseSheet, setPauseSheet] = useState<{
    preview: PausePreview;
    payload: PauseRequest;
  } | null>(null);

  const pauseDaysError = (() => {
    const raw = pauseDaysInput.trim();
    if (!raw) return "Enter how many days to pause.";
    if (!/^\d+$/.test(raw)) return "Enter whole days like 2.";
    if (Number(raw) < 1) return "Pause at least 1 day.";
    return undefined;
  })();
  const pauseStartError = pauseStart ? undefined : "Pick a start date.";

  const previewMutation = useMutation({
    mutationFn: (payload: PauseRequest) => api.getPausePreview(sub.id, payload),
    onSuccess: (preview, payload) => {
      if (preview.allowed) {
        setPauseFormError(null);
        setPauseSheet({ preview, payload });
      } else {
        setPauseSheet(null);
        setPauseFormError(pauseDeniedMessage(preview));
      }
    },
    onError: (error) => {
      setPauseSheet(null);
      setPauseFormError(describeError(error));
    },
  });

  const pauseMutation = useMutation({
    mutationFn: (payload: PauseRequest) => api.pauseSubscription(sub.id, payload),
    onSuccess: (result, payload) => {
      setPauseSheet(null);
      setPauseOpen(false);
      setPauseDaysInput("1");
      setPauseFormError(null);
      void queryClient.invalidateQueries({ queryKey: ["subscriptions", "me"] });
      const creditText =
        result.credit_paise > 0
          ? `${formatPaise(result.credit_paise)} added to your wallet`
          : "no wallet credit added";
      onNotice(
        `Paused ${pluralize(result.meals_paused, "meal")} across ${pluralize(result.days_requested, "day")} — ${creditText}. Pause days used in ${formatMonthYear(payload.start_date)}: ${result.days_used_this_month}.`,
      );
    },
    onError: (error) => {
      setPauseSheet(null);
      setPauseFormError(describeError(error));
    },
  });

  function openPauseForm() {
    setPauseStart(firstScheduledDate(sub, today));
    setPauseDaysInput("1");
    setPauseFormError(null);
    setPauseOpen(true);
  }

  function closePauseForm() {
    if (previewMutation.isPending || pauseMutation.isPending) return;
    setPauseOpen(false);
    setPauseFormError(null);
    setPauseSheet(null);
  }

  function handlePreviewPause() {
    if (pauseDaysError || pauseStartError) return;
    setPauseFormError(null);
    previewMutation.mutate({ start_date: pauseStart, days: Number(pauseDaysInput.trim()) });
  }

  const sheetPreview = pauseSheet?.preview;
  const sheetBreakdown: ConfirmSheetBreakdownRow[] = sheetPreview
    ? [
        { label: "Meals paused", value: String(sheetPreview.meals_paused) },
        {
          label: "Wallet credit",
          value:
            sheetPreview.credit_paise > 0
              ? `+${formatPaise(sheetPreview.credit_paise)}`
              : formatPaise(0),
          tone: sheetPreview.credit_paise > 0 ? "positive" : "default",
        },
        {
          label: "Wallet before",
          value: formatPaise(sheetPreview.wallet_total_before_paise),
        },
        {
          label: "Wallet after",
          value: formatPaise(sheetPreview.wallet_total_after_paise),
        },
        {
          label: "Pause days this month",
          value: `${sheetPreview.days_after_this_month} / ${sheetPreview.max_pause_days_per_month}`,
        },
      ]
    : [];

  const slots = mealsBySlot(sub.items);
  const isActive = sub.status === "active";
  const isBusy = previewMutation.isPending || pauseMutation.isPending;

  return (
    <Card raised className="flex h-full flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            {termLabel(sub.term_days)} mess plan · Plan #{sub.id}
          </p>
          <h3 className="mt-1 font-display text-xl font-semibold leading-snug text-text">
            {formatIstDate(sub.start_date)} – {formatIstDate(sub.end_date, { year: true })}
          </h3>
          <p className="mt-1 text-xs text-muted">
            {weekdaysSummary(sub.items)} · {pluralize(sub.term_days, "day")}
          </p>
        </div>
        <span
          className={cx(
            "shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium capitalize text-text",
            isActive
              ? "border-primary/40 bg-primary/10"
              : "border-border bg-surface-2",
          )}
        >
          {sub.status}
        </span>
      </div>

      {slots.length > 0 && (
        <ul className="space-y-1 text-sm text-text">
          {slots.map((slot) => (
            <li key={slot.slot}>
              <span className="text-muted">{SLOT_LABEL[slot.slot]}:</span>{" "}
              <span className="font-medium">{slot.names}</span>
            </li>
          ))}
        </ul>
      )}

      <dl className="grid grid-cols-3 gap-2 rounded-input bg-surface-2 p-3 text-center">
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">Gross</dt>
          <dd className="num mt-0.5 text-sm font-semibold text-text">
            {formatPaise(sub.gross_paise)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
            Discount ({formatBps(sub.discount_bps)})
          </dt>
          <dd className="num mt-0.5 text-sm font-semibold text-text">
            −{formatPaise(sub.discount_paise)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">Net total</dt>
          <dd className="num mt-0.5 text-sm font-semibold text-text">
            {formatPaise(sub.net_paise)}
          </dd>
        </div>
      </dl>

      {isActive && (
        <div className="mt-auto space-y-3 pt-1">
          <Button
            variant="secondary"
            size="sm"
            fullWidth
            aria-expanded={pauseOpen}
            aria-controls={`pause-form-${sub.id}`}
            aria-label={`Pause plan starting ${formatIstDate(sub.start_date)}`}
            onClick={() => (pauseOpen ? closePauseForm() : openPauseForm())}
            disabled={isBusy}
          >
            {pauseOpen ? "Close pause form" : "Pause plan"}
          </Button>

          {pauseOpen && (
            <div
              id={`pause-form-${sub.id}`}
              className="space-y-3 rounded-input border border-border bg-bg p-3"
            >
              <p className="text-xs leading-relaxed text-muted">
                Paused days credit the meals you paid for, just like an on-time skip.
                The rules engine checks your monthly pause allowance before anything
                changes.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField
                  label="Start date"
                  type="date"
                  value={pauseStart}
                  onChange={setPauseStart}
                  min={today}
                  error={pauseStartError}
                />
                <TextField
                  label="Days"
                  inputMode="numeric"
                  value={pauseDaysInput}
                  onChange={setPauseDaysInput}
                  error={pauseDaysError}
                  hint="Checked against your monthly allowance."
                  suffix="days"
                />
              </div>
              {pauseFormError && (
                <p
                  role="alert"
                  className="rounded-input border border-danger/40 bg-danger/5 px-3 py-2 text-sm leading-relaxed text-text"
                >
                  {pauseFormError}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  loading={previewMutation.isPending}
                  disabled={Boolean(pauseDaysError) || Boolean(pauseStartError) || pauseMutation.isPending}
                  onClick={handlePreviewPause}
                >
                  Review pause
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={closePauseForm}
                  disabled={isBusy}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmSheet
        open={pauseSheet !== null && pauseSheet.preview.allowed}
        title={`Pause your plan for ${pluralize(sheetPreview?.days_requested ?? 0, "day")}?`}
        description={sheetPreview ? pauseSheetDescription(sheetPreview) : ""}
        breakdown={sheetBreakdown}
        confirmLabel={pauseMutation.isPending ? "Pausing…" : "Pause plan"}
        cancelLabel="Cancel"
        destructive
        loading={pauseMutation.isPending}
        onConfirm={() => {
          if (pauseSheet) pauseMutation.mutate(pauseSheet.payload);
        }}
        onCancel={() => {
          if (!pauseMutation.isPending) setPauseSheet(null);
        }}
      />
    </Card>
  );
}

function MyMessSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading your mess" aria-busy="true">
      <div className="rounded-card border border-border bg-surface p-4">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-3 h-9 w-40" />
        <Skeleton className="mt-2 h-3 w-2/3" />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {[0, 1].map((key) => (
          <div key={key} className="rounded-card border border-border bg-surface p-4">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-2 h-5 w-48" />
            <Skeleton className="mt-4 h-16 w-full" rounded="md" />
            <Skeleton className="mt-4 h-11 w-full" rounded="full" />
          </div>
        ))}
      </div>
      <div className="rounded-card border border-border bg-surface p-4">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="mt-4 h-64 w-full" rounded="md" />
      </div>
    </div>
  );
}

function SignedOutGate() {
  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Virtual Mess</p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          My Mess
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          Your mess calendar, wallet credit, and skip or pause confirmations that state
          the exact credit consequence before you confirm.
        </p>
      </header>
      <EmptyState
        title="Verify your college email first"
        description="Your mess calendar lives under your student profile. Pick your campus and verify your college email to get started."
        action={<LinkButton to="/onboarding">Start onboarding</LinkButton>}
      />
    </section>
  );
}

function MyMess() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const today = useState(() => campusTodayIso())[0];
  const initialCreated = (location.state as MessLocationState | null)?.created ?? null;
  const [createdResult, setCreatedResult] = useState<SubscriptionCreateResult | null>(
    () => initialCreated,
  );
  const [selectedSubId, setSelectedSubId] = useState<number | "all">(
    () => initialCreated?.id ?? "all",
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [skipSheet, setSkipSheet] = useState<SkipSheetState | null>(null);

  // The creation result is consumed once; a refresh should not replay the banner.
  useEffect(() => {
    if (location.state) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  const meQuery = useQuery({
    queryKey: ["subscriptions", "me"],
    queryFn: ({ signal }) => api.getMySubscriptions(signal),
  });

  const previewSkipMutation = useMutation({
    mutationFn: (entry: MessCalendarEntry) => api.getSkipPreview(entry.id),
    onSuccess: (preview, entry) => {
      if (!preview.allowed) {
        setActionError(
          preview.reason === "SKIP_PAST_MEAL"
            ? `${preview.meal_name} on ${formatIstDate(preview.meal_date)} can't be skipped — it has already been delivered or its meal time has passed.`
            : `${preview.meal_name} on ${formatIstDate(preview.meal_date)} can't be skipped right now.`,
        );
        return;
      }
      setActionError(null);
      setSkipSheet({
        preview,
        label: `${SLOT_LABEL[entry.slot]} on ${formatIstDate(preview.meal_date)}`,
      });
    },
    onError: (error) => {
      setActionError(describeError(error));
    },
  });

  const skipMutation = useMutation({
    mutationFn: (payload: { instanceId: number; label: string }) =>
      api.skipMealInstance(payload.instanceId),
    onSuccess: (result, payload) => {
      setSkipSheet(null);
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["subscriptions", "me"] });
      const creditText =
        result.credit_paise > 0
          ? `${formatPaise(result.credit_paise)} added to your wallet.`
          : "No wallet credit — the cutoff had passed.";
      setNotice(`Skipped ${payload.label}. ${creditText}`);
    },
    onError: (error) => {
      setSkipSheet(null);
      setActionError(describeError(error));
    },
  });

  const data = meQuery.data;
  const subscriptions = data?.subscriptions ?? [];
  const walletPaise = data?.wallet_credit_paise ?? 0;

  const effectiveSubFilter: number | "all" =
    selectedSubId === "all" || subscriptions.some((sub) => sub.id === selectedSubId)
      ? selectedSubId
      : "all";

  const visibleSubs =
    effectiveSubFilter === "all"
      ? subscriptions
      : subscriptions.filter((sub) => sub.id === effectiveSubFilter);
  const calendarEntries: MessCalendarEntry[] = visibleSubs.flatMap((sub) =>
    sub.instances.map(toCalendarEntry),
  );
  const activeDate = (() => {
    if (calendarEntries.length === 0) return undefined;
    const available = new Set(calendarEntries.map((entry) => entry.date));
    if (selectedDate && available.has(selectedDate)) return selectedDate;
    return defaultCalendarDate(calendarEntries, today);
  })();

  const skipPreview = skipSheet?.preview;
  const skipBreakdown: ConfirmSheetBreakdownRow[] = skipPreview
    ? [
        {
          label: "Wallet credit",
          value:
            skipPreview.credit_paise > 0
              ? `+${formatPaise(skipPreview.credit_paise)}`
              : formatPaise(0),
          tone: skipPreview.credit_paise > 0 ? "positive" : "negative",
        },
        {
          label: "Wallet before",
          value: formatPaise(skipPreview.wallet_total_before_paise),
        },
        {
          label: "Wallet after",
          value: formatPaise(skipPreview.wallet_total_after_paise),
        },
      ]
    : [];

  function handleSkip(entry: MessCalendarEntry) {
    if (previewSkipMutation.isPending || skipMutation.isPending) return;
    setNotice(null);
    setActionError(null);
    previewSkipMutation.mutate(entry);
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Virtual Mess
          </p>
          <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
            My Mess
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            Your plans, wallet credit and mess calendar. Skip or pause a meal before
            its cutoff to earn wallet credit — the confirm sheet always shows the
            exact consequence first.
          </p>
        </div>
        {(!data || subscriptions.length > 0) && (
          <LinkButton to="/mess/plan" className="shrink-0">
            Build a plan
          </LinkButton>
        )}
      </header>

      {createdResult && (
        <Card raised className="border-success/40 bg-success/5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-success/15 text-success"
              >
                <CheckIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-text">
                  Your {termLabel(createdResult.term_days)} mess plan is active
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {formatIstDate(createdResult.start_date)} –{" "}
                  {formatIstDate(createdResult.end_date, { year: true })} ·{" "}
                  {pluralize(createdResult.term_days, "day")}
                </p>
                <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs">
                  <div>
                    <dt className="text-muted">Net total</dt>
                    <dd className="num mt-0.5 text-sm font-semibold text-text">
                      {formatPaise(createdResult.net_paise)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Wallet applied</dt>
                    <dd className="num mt-0.5 text-sm font-semibold text-text">
                      −{formatPaise(createdResult.wallet_applied_paise)}
                    </dd>
                  </div>
                  <div>
                    <dt className="flex items-center gap-1.5 text-muted">
                      Payable <SimulatedBadge />
                    </dt>
                    <dd className="num mt-0.5 text-sm font-semibold text-text">
                      {formatPaise(createdResult.payable_paise)}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setCreatedResult(null)}
              className="shrink-0 px-3"
            >
              Dismiss
            </Button>
          </div>
        </Card>
      )}

      {meQuery.isPending ? (
        <MyMessSkeleton />
      ) : meQuery.isError ? (
        <ErrorState
          title="Couldn't load your mess"
          message={describeError(meQuery.error)}
          code={errorCode(meQuery.error)}
          onRetry={() => void meQuery.refetch()}
        />
      ) : subscriptions.length === 0 ? (
        <EmptyState
          title="No mess plan yet"
          description="Build a 1-week or 4-week plan from your campus kitchens. You'll see the gross total, plan discount and net before you subscribe."
          action={<LinkButton to="/mess/plan">Build a plan</LinkButton>}
        />
      ) : (
        <>
          <Card
            raised
            className="flex flex-col gap-3 border-primary/30 bg-primary/5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/15 font-display text-xl font-semibold text-text"
              >
                ₹
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Wallet credit
                </p>
                <p className="num mt-0.5 font-display text-4xl font-semibold leading-none text-text">
                  {formatPaise(walletPaise)}
                </p>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
                  Earned from on-time skips and paused meals. Applied automatically to
                  your next subscription or drop; no cash refunds in the prototype.
                </p>
              </div>
            </div>
          </Card>

          {notice && (
            <FeedbackBanner tone="success" onDismiss={() => setNotice(null)}>
              {notice}
            </FeedbackBanner>
          )}
          {actionError && (
            <FeedbackBanner tone="error" onDismiss={() => setActionError(null)}>
              {actionError}
            </FeedbackBanner>
          )}

          <section aria-labelledby="plans-heading" className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2
                id="plans-heading"
                className="font-display text-2xl font-semibold leading-tight text-text"
              >
                Your plans
              </h2>
              <span className="text-xs text-muted">
                {pluralize(subscriptions.length, "plan")}
              </span>
            </div>
            <ul className="grid gap-3 md:grid-cols-2 md:gap-4">
              {subscriptions.map((sub) => (
                <li key={sub.id} className="h-full">
                  <SubscriptionCard
                    sub={sub}
                    today={today}
                    onNotice={(message) => {
                      setActionError(null);
                      setNotice(message);
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="calendar-heading" className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2
                  id="calendar-heading"
                  className="font-display text-2xl font-semibold leading-tight text-text"
                >
                  Mess calendar
                </h2>
                <p className="mt-0.5 text-sm text-muted">
                  Pick a day to see its meals. Skipping a scheduled meal shows the exact
                  wallet consequence before you confirm.
                </p>
              </div>
              {previewSkipMutation.isPending && (
                <p role="status" className="text-xs text-muted">
                  Checking skip rules…
                </p>
              )}
            </div>

            {subscriptions.length > 1 && (
              <div
                role="group"
                aria-label="Calendar plan filter"
                className="flex flex-wrap items-center gap-2"
              >
                <span className="text-xs font-medium text-muted">Show</span>
                <Chip
                  selected={effectiveSubFilter === "all"}
                  onClick={() => {
                    setSelectedSubId("all");
                    setSelectedDate(null);
                  }}
                >
                  All plans
                </Chip>
                {subscriptions.map((sub) => (
                  <Chip
                    key={sub.id}
                    selected={effectiveSubFilter === sub.id}
                    onClick={() => {
                      setSelectedSubId(sub.id);
                      setSelectedDate(null);
                    }}
                  >
                    Plan #{sub.id} · {formatIstDate(sub.start_date)}
                  </Chip>
                ))}
              </div>
            )}

            <MessCalendar
              entries={calendarEntries}
              title="Meal calendar"
              selectedDate={activeDate}
              onSelectDate={setSelectedDate}
              onSkip={handleSkip}
              emptyMessage="This plan has no meals on the calendar yet."
            />
          </section>
        </>
      )}

      <ConfirmSheet
        open={skipSheet !== null && skipPreview !== undefined}
        title={
          skipPreview
            ? `Skip ${SLOT_LABEL[skipPreview.slot].toLowerCase()} on ${formatIstDate(skipPreview.meal_date)}?`
            : "Skip this meal?"
        }
        description={skipPreview ? skipSheetDescription(skipPreview) : ""}
        breakdown={skipBreakdown}
        confirmLabel={
          skipMutation.isPending
            ? "Skipping…"
            : (skipPreview?.credit_paise ?? 0) > 0
              ? "Skip meal"
              : "Skip, no credit"
        }
        cancelLabel="Keep meal"
        destructive
        loading={skipMutation.isPending}
        onConfirm={() => {
          if (skipSheet) {
            skipMutation.mutate({
              instanceId: skipSheet.preview.instance_id,
              label: skipSheet.label,
            });
          }
        }}
        onCancel={() => {
          if (!skipMutation.isPending) setSkipSheet(null);
        }}
      />
    </section>
  );
}

/** My Mess (PRD F3): wallet credit, plans, calendar, and backend-priced skip/pause confirmations. */
export default function MyMessPage() {
  const { student } = useSession();
  if (!student) return <SignedOutGate />;
  return <MyMess />;
}
