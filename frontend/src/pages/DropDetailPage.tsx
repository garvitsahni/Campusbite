import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Chip } from "../components/Chip";
import { ConfirmSheet, type ConfirmSheetBreakdownRow } from "../components/ConfirmSheet";
import { DietDot } from "../components/DietDot";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { GroupAssistantCard } from "../components/GroupAssistantCard";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronRightIcon,
  MapPinIcon,
} from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { McpActivityDrawer } from "../components/McpActivityDrawer";
import {
  McpModeBadge,
  McpModeNotice,
  McpSourceBadge,
} from "../components/McpModeBadge";
import { PriceTag } from "../components/PriceTag";
import { ProgressTiers } from "../components/ProgressTiers";
import { QRCard } from "../components/QRCard";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import {
  api,
  type Drop,
  type DropJoinPreview,
  type DropJoinRequest,
  type DropJoinResult,
  type Meal,
  type MealSlot,
  type Student,
} from "../lib/api";
import { SLOT_LABEL, SLOT_ORDER } from "../lib/calendar";
import { DIET_LABEL } from "../lib/catalog";
import { cx } from "../lib/cx";
import {
  DROP_STATUS_CLASS,
  DROP_STATUS_LABEL,
  NEXT_DROP_STATUS,
} from "../lib/drops";
import { describeError, errorCode } from "../lib/errors";
import {
  formatIstDate,
  formatIstDateTime,
  formatIstTime,
  formatPaise,
  pluralize,
} from "../lib/format";
import { useSession } from "../lib/session";

interface JoinSheetState {
  preview: DropJoinPreview;
  payload: DropJoinRequest;
}

function CopyJoinLinkButton() {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function handleCopy() {
    const url = window.location.href;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement("textarea");
        input.value = url;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(input);
        if (!ok) throw new Error("copy failed");
      }
      setState("copied");
    } catch {
      setState("error");
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button variant="secondary" size="sm" onClick={() => void handleCopy()}>
        {state === "copied" ? "Link copied" : "Copy join link"}
      </Button>
      <span role="status" aria-live="polite" className="text-xs text-muted">
        {state === "copied"
          ? "Share this link with classmates."
          : state === "error"
            ? "Couldn't copy — copy the address bar URL."
            : ""}
      </span>
    </span>
  );
}

function errorBannerText(error: unknown): string {
  const code = errorCode(error);
  const message = describeError(error);
  return code && !message.includes(code) ? `${code}: ${message}` : message;
}

function DropStatusPill({ status }: { status: Drop["status"] }) {
  return (
    <span
      className={cx(
        "shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium text-text",
        DROP_STATUS_CLASS[status],
      )}
    >
      {DROP_STATUS_LABEL[status]}
    </span>
  );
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
      <div className="flex min-w-0 items-start gap-2.5">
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

function DropInfoCard({ drop }: { drop: Drop }) {
  return (
    <Card raised className="space-y-3">
      <div className="flex items-center gap-2">
        <MapPinIcon className="h-4 w-4 text-muted" />
        <h2 className="font-display text-xl font-semibold text-text">Pickup &amp; timing</h2>
      </div>
      <dl className="space-y-2.5 text-sm">
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted">Pickup point</dt>
          <dd className="text-right font-medium text-text">{drop.pickup_point_name}</dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted">Collection window</dt>
          <dd className="text-right font-medium text-text">
            {formatIstDate(drop.window_start)}
            <br />
            <span className="num font-normal text-muted">
              {formatIstTime(drop.window_start)} – {formatIstTime(drop.window_end)}
            </span>
          </dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted">Join cutoff</dt>
          <dd className="text-right font-medium text-text">
            {formatIstDateTime(drop.cutoff_at)}
          </dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted">Delivery fee</dt>
          <dd className="num text-right font-medium text-text">
            {formatPaise(drop.delivery_fee_paise)} total
            <br />
            <span className="font-normal text-muted">split equally across joiners</span>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border pt-2.5">
          <dt className="text-muted">Payments &amp; status</dt>
          <dd>
            <SimulatedBadge />
          </dd>
        </div>
      </dl>
    </Card>
  );
}

function DropDetailSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading drop" aria-busy="true">
      <Skeleton className="h-4 w-28" />
      <div className="space-y-2">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="rounded-card border border-border bg-surface p-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-4 h-2.5 w-full" rounded="full" />
          <Skeleton className="mt-4 h-12 w-full" rounded="md" />
          <Skeleton className="mt-4 h-40 w-full" rounded="md" />
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="mt-4 h-32 w-full" rounded="md" />
        </div>
      </div>
    </div>
  );
}

function SignedOutGate() {
  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Campus Drops
        </p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          Drop detail
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          Pick a campus to see drop progress, join with your items and get a collection pass.
        </p>
      </header>
      <EmptyState
        title="Pick a campus to see drop progress"
        description="Drop passes and pickup points are tied to your campus student profile."
        action={<LinkButton to="/onboarding">Open the demo</LinkButton>}
      />
    </section>
  );
}

function groupMealsBySlot(meals: Meal[]): Array<{ slot: MealSlot; meals: Meal[] }> {
  const groups = new Map<MealSlot, Meal[]>();
  for (const meal of meals) {
    const list = groups.get(meal.slot) ?? [];
    list.push(meal);
    groups.set(meal.slot, list);
  }
  return [...groups.entries()]
    .sort((a, b) => SLOT_ORDER[a[0]] - SLOT_ORDER[b[0]])
    .map(([slot, list]) => ({ slot, meals: list }));
}

function QuantityStepper({
  meal,
  qty,
  onChange,
  disabled,
}: {
  meal: Meal;
  qty: number;
  onChange: (next: number) => void;
  disabled: boolean;
}) {
  const btn =
    "flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface text-lg font-medium text-text transition-colors duration-150 hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-surface";
  return (
    <div
      role="group"
      aria-label={`Quantity for ${meal.name}`}
      className="flex shrink-0 items-center gap-1"
    >
      <button
        type="button"
        className={btn}
        aria-label={`Remove one ${meal.name}`}
        disabled={disabled || qty <= 0}
        onClick={() => onChange(qty - 1)}
      >
        <span aria-hidden="true">−</span>
      </button>
      <span className="num w-6 text-center text-sm font-semibold text-text" aria-live="polite">
        {qty}
      </span>
      <button
        type="button"
        className={btn}
        aria-label={`Add one ${meal.name}`}
        disabled={disabled || qty >= 10}
        onClick={() => onChange(qty + 1)}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}

function JoinedContent({
  drop,
  success,
  onDismissSuccess,
}: {
  drop: Drop;
  success: DropJoinResult | null;
  onDismissSuccess: () => void;
}) {
  const viewer = drop.viewer;
  if (!viewer) return null;
  const qrValue = `campusbite://collect/drop/${drop.id}/participant/${viewer.participant_id}`;
  const delivered = drop.status === "collected" || viewer.order_status === "delivered";
  const deliveryLabel = delivered
    ? "Delivered"
    : viewer.order_status === "placed"
      ? "Order placed"
      : "Awaiting collection";

  return (
    <>
      {success && (
        <FeedbackBanner tone="success" onDismiss={onDismissSuccess}>
          <p className="font-semibold">
            You&apos;re in! {drop.provider_name} now has{" "}
            {pluralize(success.drop.participants_count, "student")}.
          </p>
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs">
            <div>
              <dt className="text-muted">Subtotal</dt>
              <dd className="num mt-0.5 text-sm font-semibold text-text">
                {formatPaise(success.bill.subtotal_paise)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Group discount</dt>
              <dd className="num mt-0.5 text-sm font-semibold text-text">
                −{formatPaise(success.bill.discount_paise)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Delivery share</dt>
              <dd className="num mt-0.5 text-sm font-semibold text-text">
                {formatPaise(success.bill.delivery_fee_share_paise)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Wallet applied</dt>
              <dd className="num mt-0.5 text-sm font-semibold text-text">
                −{formatPaise(success.wallet_applied_paise)}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-muted">
                Payable <SimulatedBadge />
              </dt>
              <dd className="num mt-0.5 text-sm font-semibold text-text">
                {formatPaise(success.payable_after_wallet_paise)}
              </dd>
            </div>
          </dl>
        </FeedbackBanner>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="space-y-5">
          <Card raised className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Your drop order
                </p>
                <h2 className="mt-1 font-display text-2xl font-semibold leading-tight text-text">
                  You&apos;re in this drop
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Joined {formatIstDateTime(viewer.joined_at)}
                  {viewer.order_id !== null && (
                    <>
                      {" "}
                      <span aria-hidden="true">·</span> Order #{viewer.order_id}
                    </>
                  )}
                </p>
              </div>
              <span className="flex flex-col items-end gap-1.5">
                <span
                  className={cx(
                    "rounded-full border px-2.5 py-1 text-xs font-medium text-text",
                    delivered
                      ? "border-success/40 bg-success/10"
                      : "border-primary/40 bg-primary/10",
                  )}
                >
                  {deliveryLabel}
                </span>
                <SimulatedBadge />
              </span>
            </div>

            <ul className="divide-y divide-border rounded-input border border-border">
              {viewer.items.map((item) => (
                <li
                  key={`${item.meal_id}-${item.price_paise}`}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-text">{item.meal_name}</p>
                    <p className="num mt-0.5 text-xs text-muted">
                      {item.qty} × {formatPaise(item.price_paise)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>

            <dl className="space-y-1.5 rounded-input bg-surface-2 p-3 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">Subtotal</dt>
                <dd className="num font-semibold text-text">
                  {formatPaise(viewer.bill.subtotal_paise)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">Group discount</dt>
                <dd className="num font-semibold text-text">
                  −{formatPaise(viewer.bill.discount_paise)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">Delivery fee share</dt>
                <dd className="num font-semibold text-text">
                  {formatPaise(viewer.bill.delivery_fee_share_paise)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 border-t border-border pt-1.5">
                <dt className="font-medium text-text">Bill payable</dt>
                <dd className="num text-base font-semibold text-text">
                  {formatPaise(viewer.bill.payable_paise)}
                </dd>
              </div>
            </dl>
            <p className="text-xs leading-relaxed text-muted">
              Pickup is at {drop.pickup_point_name}. Delivery status in this prototype is
              simulated; the pass is generated on your device.
            </p>
          </Card>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-20">
          <QRCard
            value={qrValue}
            title="Drop collection pass"
            subtitle={`${drop.provider_name} · ${drop.pickup_point_name}`}
            caption={`Show this at ${drop.pickup_point_name} during the collection window. Simulated pass — not a real payment or delivery credential.`}
          />
          <DropInfoCard drop={drop} />
        </aside>
      </div>
    </>
  );
}

function JoinForm({
  drop,
  student,
  onReview,
  reviewing,
  disabled,
  actionError,
}: {
  drop: Drop;
  student: Student;
  onReview: (items: DropJoinRequest) => void;
  reviewing: boolean;
  disabled: boolean;
  actionError: string | null;
}) {
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const mealsQuery = useQuery({
    queryKey: ["meals", "drop", drop.id, drop.provider_id, student.diet],
    queryFn: ({ signal }) =>
      api.getMeals(
        { provider_id: drop.provider_id, diet: student.diet },
        signal,
      ),
  });

  useEffect(() => {
    setQuantities({});
  }, [drop.id]);

  const meals = mealsQuery.data ?? [];
  const grouped = groupMealsBySlot(meals);
  const selected = Object.entries(quantities)
    .filter(([, qty]) => qty > 0)
    .map(([mealId, qty]) => ({ meal_id: Number(mealId), qty }));
  const totalQty = selected.reduce((sum, item) => sum + item.qty, 0);

  function setQty(mealId: number, next: number) {
    setQuantities((prev) => {
      const copy = { ...prev };
      if (next <= 0) delete copy[mealId];
      else copy[mealId] = Math.min(10, next);
      return copy;
    });
  }

  function applyAssistantQuantities(next: Record<number, number>) {
    const cleaned: Record<number, number> = {};
    for (const [key, qty] of Object.entries(next)) {
      const mealId = Number(key);
      if (Number.isFinite(mealId) && qty > 0) {
        cleaned[mealId] = Math.min(10, Math.floor(qty));
      }
    }
    setQuantities(cleaned);
  }

  return (
    <Card raised className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Join this drop
        </p>
        <h2 className="mt-1 font-display text-2xl font-semibold leading-tight text-text">
          Choose your items
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Showing {DIET_LABEL[student.diet].toLowerCase()} meals from {drop.provider_name}.
          The pricing engine calculates the group discount, fee share and wallet credit
          before you confirm.
        </p>
      </div>

      <GroupAssistantCard
        dropId={drop.id}
        onApply={applyAssistantQuantities}
        disabled={disabled}
      />

      {actionError && (
        <p
          role="alert"
          className="rounded-input border border-danger/40 bg-danger/5 px-3 py-2 text-sm leading-relaxed text-text"
        >
          {actionError}
        </p>
      )}

      {mealsQuery.isPending ? (
        <div className="space-y-2" role="status" aria-label="Loading menu" aria-busy="true">
          {[0, 1, 2, 3].map((key) => (
            <div key={key} className="rounded-card border border-border p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
                <Skeleton className="h-8 w-20" rounded="full" />
              </div>
            </div>
          ))}
        </div>
      ) : mealsQuery.isError ? (
        <ErrorState
          title="Couldn't load this kitchen's menu"
          message={describeError(mealsQuery.error)}
          code={errorCode(mealsQuery.error)}
          onRetry={() => void mealsQuery.refetch()}
        />
      ) : meals.length === 0 ? (
        <EmptyState
          title="No meals match your diet"
          description="This kitchen has no meals for your diet preference right now, so you can't join this drop."
        />
      ) : (
        <div className="space-y-4">
          {grouped.map((group) => (
            <section key={group.slot} aria-label={`${SLOT_LABEL[group.slot]} items`}>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                {SLOT_LABEL[group.slot]}
              </h3>
              <ul className="mt-2 space-y-2">
                {group.meals.map((meal) => {
                  const qty = quantities[meal.id] ?? 0;
                  return (
                    <li
                      key={meal.id}
                      className={cx(
                        "flex flex-wrap items-center justify-between gap-3 rounded-card border p-3 transition-colors duration-150",
                        qty > 0
                          ? "border-primary/50 bg-primary/5"
                          : "border-border bg-surface",
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-input bg-surface-2">
                          {meal.image_url ? (
                            <img
                              src={meal.image_url}
                              alt={meal.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center font-display text-lg font-semibold text-text">
                              {meal.name.trim().charAt(0).toUpperCase() || "?"}
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium leading-snug text-text">{meal.name}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                            <span className="inline-flex items-center gap-1.5">
                              <DietDot diet={meal.diet} size="sm" />
                              <span className="text-text">{DIET_LABEL[meal.diet]}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{SLOT_LABEL[meal.slot]}</span>
                          </div>
                        </div>
                      </div>
                      <PriceTag paise={meal.price_paise} size="sm" className="shrink-0" />
                      <QuantityStepper
                        meal={meal}
                        qty={qty}
                        onChange={(next) => setQty(meal.id, next)}
                        disabled={disabled}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <div>
          <p className="num text-sm font-medium text-text">
            {pluralize(totalQty, "item")} selected
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            Payment is simulated <SimulatedBadge />
          </p>
        </div>
        <Button
          onClick={() => onReview({ items: selected })}
          loading={reviewing}
          disabled={disabled || totalQty === 0 || meals.length === 0}
        >
          Review join
        </Button>
      </div>
    </Card>
  );
}

function SharedCartCard({ drop }: { drop: Drop }) {
  const cart = drop.shared_cart;
  return (
    <Card raised className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Shared cart
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-text">
            {pluralize(cart.item_count, "item")} from {pluralize(cart.items.length, "dish", "dishes")}
          </h2>
        </div>
        <SimulatedBadge />
      </div>

      {cart.items.length === 0 ? (
        <EmptyState
          title="The shared cart is empty"
          description="When friends join this drop with their meals, everyone's items appear here."
        />
      ) : (
        <ul className="divide-y divide-border rounded-input border border-border">
          {cart.items.map((item) => (
            <li
              key={item.meal_id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium text-text">{item.meal_name}</p>
                <p className="num mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                  <DietDot diet={item.diet} size="sm" />
                  {DIET_LABEL[item.diet]} · {item.qty} × {formatPaise(item.price_paise)}
                </p>
              </div>
              <span className="num shrink-0 font-medium text-text">
                {formatPaise(item.subtotal_paise)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <dl className="space-y-1.5 text-sm">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted">Items total</dt>
          <dd className="num font-medium text-text">{formatPaise(cart.item_total_paise)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted">Group total after unlocked discounts</dt>
          <dd className="num font-semibold text-text">
            {formatPaise(cart.total_payable_paise)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border pt-1.5">
          <dt className="text-muted">Builders Club order cap</dt>
          <dd className="num font-medium text-text">{formatPaise(cart.cap.cap_paise)}</dd>
        </div>
      </dl>

      {cart.cap.exceeded && (
        <div
          role="alert"
          className="rounded-input border border-warning/50 bg-warning/10 px-3 py-2.5 text-sm leading-relaxed text-text"
        >
          <p className="font-semibold">
            {cart.cap.warning ??
              "Shared cart total exceeds the Builders Club order cap. You can still continue in this prototype."}
          </p>
          <p className="num mt-1 text-xs text-muted">
            Cap {formatPaise(cart.cap.cap_paise)} · over by{" "}
            {formatPaise(cart.cap.over_by_paise)} (warning only)
          </p>
        </div>
      )}
    </Card>
  );
}

function HostBillCard({ drop }: { drop: Drop }) {
  const bill = drop.bill;
  return (
    <Card raised className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Host review
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-text">
            Final bill &amp; per-person split
          </h2>
        </div>
        <SimulatedBadge />
      </div>

      {bill.lines.length === 0 ? (
        <EmptyState
          title="No participant bills yet"
          description="Once students join with items, the engine computes each person's discount, fee share and payable amount."
        />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2 rounded-input bg-surface-2 p-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-muted">Participants</dt>
              <dd className="num mt-0.5 text-sm font-semibold text-text">
                {bill.participants_count}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Items total</dt>
              <dd className="num mt-0.5 text-sm font-semibold text-text">
                {formatPaise(bill.item_total_paise)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Group discounts</dt>
              <dd className="num mt-0.5 text-sm font-semibold text-text">
                −{formatPaise(bill.discount_total_paise)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Delivery fee split</dt>
              <dd className="num mt-0.5 text-sm font-semibold text-text">
                {formatPaise(bill.delivery_fee_paise)}
              </dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-muted">Total payable</dt>
              <dd className="num mt-0.5 text-base font-semibold text-text">
                {formatPaise(bill.total_payable_paise)}
              </dd>
            </div>
          </dl>

          <ul className="space-y-2">
            {bill.lines.map((line) => (
              <li
                key={line.participant_id}
                className="rounded-input border border-border p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-text">{line.student_name}</p>
                  <div className="flex items-center gap-1.5">
                    {line.is_host && <Chip>Host</Chip>}
                    <span className="num font-semibold text-text">
                      {formatPaise(line.payable_paise)}
                    </span>
                  </div>
                </div>
                {line.items.length > 0 && (
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    {line.items
                      .map((item) => `${item.qty}× ${item.meal_name}`)
                      .join(", ")}
                  </p>
                )}
                <dl className="num mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                  <div>
                    <dt className="inline">Subtotal </dt>
                    <dd className="inline font-medium text-text">
                      {formatPaise(line.subtotal_paise)}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline">Discount </dt>
                    <dd className="inline font-medium text-text">
                      −{formatPaise(line.discount_paise)}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline">Delivery share </dt>
                    <dd className="inline font-medium text-text">
                      {formatPaise(line.delivery_fee_share_paise)}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
          {bill.cap.exceeded && (
            <p className="text-xs leading-relaxed text-muted">
              Builders Club cap {formatPaise(bill.cap.cap_paise)} exceeded by{" "}
              {formatPaise(bill.cap.over_by_paise)}. Warning only — the prototype flow stays
              usable.
            </p>
          )}
        </>
      )}
    </Card>
  );
}

const HOST_ADVANCE_LABEL: Record<string, string> = {
  locked: "Lock drop & mark preparing",
  ready: "Mark ready for pickup",
  collected: "Mark collected",
};

function HostControlsCard({ drop }: { drop: Drop }) {
  const queryClient = useQueryClient();
  const nextStatus = NEXT_DROP_STATUS[drop.status];
  const mutation = useMutation({
    mutationFn: () => api.advanceDropAsHost(drop.id),
    onSuccess: (updated) => {
      queryClient.setQueryData(["drop", drop.id], updated);
      void queryClient.invalidateQueries({ queryKey: ["drops"] });
      void queryClient.invalidateQueries({ queryKey: ["tracking", drop.id] });
    },
  });

  if (!nextStatus) return null;

  return (
    <Card raised className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Host controls
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-text">
            Simulate order progress
          </h2>
        </div>
        <SimulatedBadge />
      </div>
      <p className="text-xs leading-relaxed text-muted">
        Host-only control in this prototype. It advances the simulated order status and the
        adapter&apos;s <span className="num">track_food_order</span> result; no real order is
        placed.
      </p>
      {mutation.isError && (
        <p
          role="alert"
          className="rounded-input border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-text"
        >
          {errorBannerText(mutation.error)}
        </p>
      )}
      <Button
        loading={mutation.isPending}
        onClick={() => mutation.mutate()}
        fullWidth
      >
        {HOST_ADVANCE_LABEL[nextStatus] ?? `Advance to ${nextStatus}`}
      </Button>
    </Card>
  );
}

function TrackingCard({ dropId }: { dropId: number }) {
  const trackingQuery = useQuery({
    queryKey: ["tracking", dropId],
    queryFn: ({ signal }) => api.getDropTracking(dropId, signal),
    retry: false,
  });

  return (
    <Card raised className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Simulated order tracking
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-text">
            Track this drop
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {trackingQuery.data && (
            <McpSourceBadge source={trackingQuery.data.source} />
          )}
          <SimulatedBadge />
        </div>
      </div>

      {trackingQuery.isPending ? (
        <div className="space-y-2" role="status" aria-label="Loading tracking" aria-busy="true">
          <Skeleton className="h-14 w-full" rounded="md" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ) : trackingQuery.isError ? (
        <ErrorState
          title="Couldn't load tracking"
          message={describeError(trackingQuery.error)}
          code={errorCode(trackingQuery.error)}
          onRetry={() => void trackingQuery.refetch()}
        />
      ) : trackingQuery.data.orders.length === 0 ? (
        <EmptyState
          title="No simulated order yet"
          description={
            trackingQuery.data.status_message ??
            "Join the drop with items to create a simulated order."
          }
        />
      ) : (
        <ul className="space-y-2">
          {trackingQuery.data.orders.map((order) => (
            <li
              key={order.order_id}
              className="rounded-input border border-border p-3 text-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-text">{order.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">
                    {order.subtitle}
                  </p>
                </div>
                <span className="num shrink-0 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-text">
                  {order.order_status.replace(/_/g, " ")}
                </span>
              </div>
              <p className="num mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <span>Order #{order.order_id}</span>
                {order.progress_percentage && (
                  <span>Progress {order.progress_percentage}%</span>
                )}
                {order.eta_text && <span>{order.eta_text}</span>}
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-xs text-muted">
          {trackingQuery.data
            ? `${trackingQuery.data.provider_name} · ${trackingQuery.data.pickup_point_name}${
                trackingQuery.data.duration_ms !== undefined
                  ? ` · ${trackingQuery.data.duration_ms} ms`
                  : ""
              }`
            : "Calls the MCP adapter; delivery status is simulated."}
        </p>
        <Button
          variant="secondary"
          size="sm"
          loading={trackingQuery.isFetching}
          onClick={() => void trackingQuery.refetch()}
        >
          Refresh tracking
        </Button>
      </div>
    </Card>
  );
}

function JoinShareCard({ drop }: { drop: Drop }) {
  const shareUrl = typeof window !== "undefined" ? window.location.href : "";
  return (
    <Card raised className="space-y-2 text-center">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
        Invite friends
      </p>
      <QRCard
        value={shareUrl}
        title="Scan to join this drop"
        subtitle={`${drop.provider_name} · ${drop.pickup_point_name}`}
        caption="Share this link or show the QR so friends can open this drop and join with their items."
        size={180}
      />
    </Card>
  );
}

function ClosedNotice({ drop }: { drop: Drop }) {
  return (
    <Card raised className="space-y-4 border-warning/40 bg-warning/5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Joining closed
        </p>
        <h2 className="mt-1 font-display text-2xl font-semibold leading-tight text-text">
          This drop is {DROP_STATUS_LABEL[drop.status].toLowerCase()}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-text">
          {drop.join_block_message ?? "This drop is closed and no longer accepts joins."}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          New students can&apos;t join once a drop is locked or past its cutoff. Check
          the open drops at your campus for another group order.
        </p>
      </div>
      {drop.join_block_reason && (
        <p className="num inline-flex rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-text">
          {drop.join_block_reason}
        </p>
      )}
      <LinkButton to="/drops" variant="secondary" size="sm">
        See other drops
      </LinkButton>
    </Card>
  );
}

function DropDetail({ student, dropId }: { student: Student; dropId: number }) {
  const queryClient = useQueryClient();
  const [joinSheet, setJoinSheet] = useState<JoinSheetState | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<DropJoinResult | null>(null);

  useEffect(() => {
    setJoinSheet(null);
    setActionError(null);
    setSuccess(null);
  }, [dropId]);

  const dropQuery = useQuery({
    queryKey: ["drop", dropId],
    queryFn: ({ signal }) => api.getDrop(dropId, signal),
    enabled: Number.isInteger(dropId) && dropId > 0,
  });

  const previewMutation = useMutation({
    mutationFn: (payload: DropJoinRequest) => api.joinPreview(dropId, payload),
    onSuccess: (preview, payload) => {
      if (!preview.allowed) {
        setJoinSheet(null);
        const code = preview.reason || "JOIN_DENIED";
        setActionError(`${code}: ${preview.message || "This drop can't be joined right now."}`);
        if (preview.reason === "DROP_CLOSED" || preview.reason === "ALREADY_JOINED") {
          void queryClient.invalidateQueries({ queryKey: ["drop", dropId] });
          void queryClient.invalidateQueries({ queryKey: ["drops"] });
        }
        return;
      }
      setActionError(null);
      setJoinSheet({ preview, payload });
    },
    onError: (error) => {
      setJoinSheet(null);
      setActionError(errorBannerText(error));
    },
  });

  const joinMutation = useMutation({
    mutationFn: (payload: DropJoinRequest) => api.joinDrop(dropId, payload),
    onSuccess: (result) => {
      setJoinSheet(null);
      setActionError(null);
      setSuccess(result);
      queryClient.setQueryData(["drop", dropId], result.drop);
      void queryClient.invalidateQueries({ queryKey: ["drops"] });
      void queryClient.invalidateQueries({ queryKey: ["subscriptions", "me"] });
    },
    onError: (error) => {
      setJoinSheet(null);
      setActionError(errorBannerText(error));
      if (errorCode(error) === "DROP_CLOSED" || errorCode(error) === "ALREADY_JOINED") {
        void queryClient.invalidateQueries({ queryKey: ["drop", dropId] });
        void queryClient.invalidateQueries({ queryKey: ["drops"] });
      }
    },
  });

  if (!Number.isInteger(dropId) || dropId <= 0) {
    return (
      <section className="space-y-5">
        <Link
          to="/drops"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-muted hover:text-text"
        >
          <ArrowLeftIcon /> All drops
        </Link>
        <ErrorState
          title="Drop not found"
          message="That drop link doesn't look right. Pick a drop from the list instead."
        />
      </section>
    );
  }

  if (dropQuery.isPending) return <DropDetailSkeleton />;

  if (dropQuery.isError) {
    return (
      <section className="space-y-5">
        <Link
          to="/drops"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-muted hover:text-text"
        >
          <ArrowLeftIcon /> All drops
        </Link>
        <ErrorState
          title="Couldn't load this drop"
          message={describeError(dropQuery.error)}
          code={errorCode(dropQuery.error)}
          onRetry={() => void dropQuery.refetch()}
        />
      </section>
    );
  }

  const drop = dropQuery.data;
  const viewer = drop.viewer;
  const isHost =
    drop.host_student_id !== null && drop.host_student_id === student.id;
  const canTrack = isHost || viewer !== null;
  const isOpenForJoin = drop.joinable && viewer === null;
  const preview = joinSheet?.preview;
  const sheetBreakdown: ConfirmSheetBreakdownRow[] = preview
    ? [
        { label: "Subtotal", value: formatPaise(preview.subtotal_paise) },
        {
          label: "Group discount",
          value: `−${formatPaise(preview.discount_paise)}`,
          tone: preview.discount_paise > 0 ? "positive" : "default",
        },
        {
          label: "Delivery fee share",
          value: `+${formatPaise(preview.delivery_fee_share_paise)}`,
        },
        { label: "Payable", value: formatPaise(preview.payable_paise) },
        {
          label: "Wallet applied",
          value: `−${formatPaise(preview.wallet_applied_paise)}`,
          tone: preview.wallet_applied_paise > 0 ? "positive" : "default",
        },
        {
          label: "Pay after wallet",
          value: formatPaise(preview.payable_after_wallet_paise),
        },
        {
          label: "Students after join",
          value: String(preview.participants_after_join),
        },
      ]
    : [];

  const unlockedTier =
    preview !== undefined &&
    preview.progress_after_join.current_tier_paise > drop.progress.current_tier_paise;
  const sheetDescription = preview
    ? unlockedTier
      ? `You'll join ${pluralize(preview.participants_after_join, "student")}. This unlocks ${formatPaise(preview.progress_after_join.current_tier_paise)} off for every participant's bill. Payment is simulated in this prototype.`
      : preview.discount_paise > 0
        ? `You'll join ${pluralize(preview.participants_after_join, "student")}. Your group discount is ${formatPaise(preview.discount_paise)} off this bill. Payment is simulated in this prototype.`
        : `You'll join ${pluralize(preview.participants_after_join, "student")}. No group discount tier will be unlocked yet — ${pluralize(preview.progress_after_join.participants_needed, "more student")} needed for ${formatPaise(preview.progress_after_join.next_tier_paise ?? 0)} off. Payment is simulated in this prototype.`
    : "";

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/drops"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-muted hover:text-text"
        >
          <ArrowLeftIcon /> All drops
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <McpModeBadge />
          <CopyJoinLinkButton />
          <McpActivityDrawer />
        </div>
      </div>

      <McpModeNotice />

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Drop #{drop.id} · {drop.pickup_point_name}
          </p>
          <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight text-text">
            {drop.provider_name}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {formatIstDateTime(drop.window_start)} – {formatIstTime(drop.window_end)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <p className="text-sm text-muted">
              {drop.host_name ? `Hosted by ${drop.host_name}` : "Host not recorded"}
            </p>
            {isHost && (
              <Chip className="border-primary/40 bg-primary/10">You&apos;re hosting</Chip>
            )}
          </div>
        </div>
        <span className="ml-auto flex shrink-0 flex-col items-end gap-1.5">
          <DropStatusPill status={drop.status} />
          <SimulatedBadge />
        </span>
      </header>

      {viewer ? (
        <div className="space-y-5">
          <Card raised>
            <ProgressTiers
              participantsCount={drop.participants_count}
              tiers={drop.tiers}
              progress={drop.progress}
            />
          </Card>

          {actionError && (
            <FeedbackBanner tone="error" onDismiss={() => setActionError(null)}>
              {actionError}
            </FeedbackBanner>
          )}

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
            <div className="space-y-5">
              <SharedCartCard drop={drop} />
              {isHost && <HostControlsCard drop={drop} />}
              {canTrack && <TrackingCard dropId={drop.id} />}
              <HostBillCard drop={drop} />
            </div>
            <aside className="space-y-5 lg:sticky lg:top-20">
              <DropInfoCard drop={drop} />
            </aside>
          </div>

          <JoinedContent
            drop={drop}
            success={success}
            onDismissSuccess={() => setSuccess(null)}
          />
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <div className="space-y-5">
            <Card raised>
              <ProgressTiers
                participantsCount={drop.participants_count}
                tiers={drop.tiers}
                progress={drop.progress}
              />
            </Card>

            {previewMutation.isPending && (
              <p
                role="status"
                aria-live="polite"
                className="rounded-input border border-border bg-surface-2/60 px-3 py-2 text-sm text-muted"
              >
                Calculating your join preview from the pricing engine&hellip;
              </p>
            )}

            {actionError && (
              <FeedbackBanner tone="error" onDismiss={() => setActionError(null)}>
                {actionError}
              </FeedbackBanner>
            )}

            <SharedCartCard drop={drop} />
            <HostBillCard drop={drop} />
            {isHost && <HostControlsCard drop={drop} />}
            {canTrack && <TrackingCard dropId={drop.id} />}

            {isOpenForJoin ? (
              <JoinForm
                drop={drop}
                student={student}
                onReview={(payload) => {
                  setSuccess(null);
                  setActionError(null);
                  previewMutation.mutate(payload);
                }}
                reviewing={previewMutation.isPending}
                disabled={joinMutation.isPending}
                actionError={null}
              />
            ) : (
              <ClosedNotice drop={drop} />
            )}
          </div>

          <aside className="space-y-5 lg:sticky lg:top-20">
            {isOpenForJoin && <JoinShareCard drop={drop} />}
            <DropInfoCard drop={drop} />
            {isOpenForJoin && (
              <Card className="space-y-2 bg-surface-2/60">
                <p className="text-sm font-medium text-text">How the group price works</p>
                <p className="text-xs leading-relaxed text-muted">
                  The discount tier depends on how many students are in the drop when
                  you join. Every participant gets the unlocked amount off their own
                  subtotal, and the delivery fee is split equally.
                </p>
                <ul className="space-y-1 text-xs text-text">
                  {drop.tiers.map((tier) => (
                    <li key={tier.min_participants} className="flex items-center gap-1.5">
                      <ChevronRightIcon className="h-3.5 w-3.5 text-muted" />
                      <span className="num font-medium">
                        {formatPaise(tier.discount_paise)} off
                      </span>
                      <span className="text-muted">
                        at {pluralize(tier.min_participants, "student")}+
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </aside>
        </div>
      )}

      <ConfirmSheet
        open={joinSheet !== null && preview !== undefined}
        title={preview ? `Join the ${drop.provider_name} drop?` : "Join this drop?"}
        description={sheetDescription}
        breakdown={sheetBreakdown}
        confirmLabel={joinMutation.isPending ? "Joining…" : "Join drop"}
        cancelLabel="Not yet"
        destructive={false}
        loading={joinMutation.isPending}
        onConfirm={() => {
          if (joinSheet) joinMutation.mutate(joinSheet.payload);
        }}
        onCancel={() => {
          if (!joinMutation.isPending) setJoinSheet(null);
        }}
      />
    </section>
  );
}

/** Drop detail (PRD F5): progress, item selection, join preview, QR pass and simulated status. */
export default function DropDetailPage() {
  const { student } = useSession();
  const { dropId: dropIdParam } = useParams();
  if (!student) return <SignedOutGate />;
  return <DropDetail student={student} dropId={Number(dropIdParam)} />;
}
