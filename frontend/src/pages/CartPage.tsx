import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { ArrowLeftIcon, MinusIcon, PlusIcon } from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import { api, type Order, type OrderItemInput } from "../lib/api";
import { SLOT_LABEL } from "../lib/calendar";
import { MAX_CART_QTY, useCart } from "../lib/cart";
import { describeError, errorCode } from "../lib/errors";
import { formatPaise, pluralize } from "../lib/format";
import { useSession } from "../lib/session";

function CartSkeleton() {
  return (
    <div role="status" aria-label="Pricing your cart" aria-busy="true" className="space-y-2.5">
      <div className="flex justify-between">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-14" />
      </div>
      <div className="flex justify-between">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-12" />
      </div>
      <div className="flex justify-between border-t border-border pt-3">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-5 w-20" />
      </div>
    </div>
  );
}

/** Cart + simulated checkout (single-meal orders; bill computed by the server). */
export default function CartPage() {
  const { student } = useSession();
  const { cart, setQty, removeItem, clearCart } = useCart();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const orderItems: OrderItemInput[] = cart
    ? cart.items.map((item) => ({ meal_id: item.mealId, qty: item.qty }))
    : [];
  const signature = orderItems.map((item) => `${item.meal_id}:${item.qty}`).join(",");
  const hasItems = orderItems.length > 0;

  const previewQuery = useQuery({
    queryKey: ["orders", "preview", signature],
    queryFn: ({ signal }) => api.previewOrder(orderItems, signal),
    enabled: Boolean(student) && hasItems,
    retry: (failureCount, error) =>
      errorCode(error) !== "VALIDATION_ERROR" &&
      errorCode(error) !== "INVALID_MEAL" &&
      errorCode(error) !== "MIXED_PROVIDERS" &&
      errorCode(error) !== "PROVIDER_NOT_ON_CAMPUS" &&
      failureCount < 1,
  });

  const placeOrder = useMutation({
    mutationFn: () => api.createOrder(orderItems),
    onSuccess: (order: Order) => {
      clearCart();
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      navigate(`/orders?placed=${order.id}`, { state: { order } });
    },
  });

  if (!student) return <Navigate to="/onboarding" replace />;

  const preview = previewQuery.data;

  return (
    <section className="mx-auto w-full space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Single meal
          </p>
          <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight text-text">
            Your cart
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            One kitchen per cart. Payment and delivery are simulated in this prototype;
            the bill is priced by the server from current menu prices.
          </p>
        </div>
        <Link
          to="/orders"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-text hover:bg-surface-2"
        >
          Your orders
        </Link>
      </div>

      {!cart || cart.items.length === 0 ? (
        <EmptyState
          title="Your cart is empty"
          description="Open a campus kitchen, add a meal you like, and come back here to check out with a simulated payment."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <LinkButton to="/discover">Browse kitchens</LinkButton>
              <LinkButton to="/orders" variant="secondary">
                View past orders
              </LinkButton>
            </div>
          }
        />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(340px,420px)] xl:items-start">
          <Card padded={false} className="overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-4">
              <div>
                <p className="font-display text-lg font-semibold leading-snug text-text">
                  {cart.providerName}
                </p>
                <p className="num mt-0.5 text-xs text-muted">
                  {pluralize(cart.items.length, "meal")} ·{" "}
                  {pluralize(
                    cart.items.reduce((total, item) => total + item.qty, 0),
                    "item",
                  )}
                </p>
              </div>
              <Link
                to={`/providers/${cart.providerId}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-text hover:bg-surface-2"
              >
                <ArrowLeftIcon />
                Add more meals
              </Link>
            </div>

            <ul className="divide-y divide-border">
              {cart.items.map((item) => (
                <li key={item.mealId} className="flex items-start gap-3 px-4 py-4">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-input bg-surface-2">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-display text-lg font-semibold text-text">
                        {item.name.trim().charAt(0).toUpperCase() || "?"}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-sans text-sm font-semibold leading-snug text-text">
                      {item.name}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {SLOT_LABEL[item.slot]} ·{" "}
                      <span className="num">{formatPaise(item.pricePaise)}</span> each
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <div className="inline-flex items-center rounded-full border border-border bg-surface">
                        <button
                          type="button"
                          aria-label={`Remove one ${item.name}`}
                          onClick={() => {
                            if (item.qty <= 1) removeItem(item.mealId);
                            else setQty(item.mealId, item.qty - 1);
                          }}
                          className="flex h-11 w-11 items-center justify-center rounded-full text-text transition-colors hover:bg-surface-2"
                        >
                          <MinusIcon />
                        </button>
                        <span
                          aria-live="polite"
                          aria-label={`${item.qty} in cart`}
                          className="num min-w-[1.5rem] text-center text-sm font-semibold text-text"
                        >
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Add one more ${item.name}`}
                          onClick={() => setQty(item.mealId, item.qty + 1)}
                          disabled={item.qty >= MAX_CART_QTY}
                          className="flex h-11 w-11 items-center justify-center rounded-full text-text transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <PlusIcon />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.mealId)}
                        className="min-h-[44px] rounded-full px-2 text-sm font-medium text-muted hover:text-text"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  <p className="num shrink-0 text-sm font-semibold text-text">
                    {formatPaise(item.pricePaise * item.qty)}
                  </p>
                </li>
              ))}
            </ul>
          </Card>

          <Card raised className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-xl font-semibold text-text">Bill</h2>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
                <SimulatedBadge />
              </span>
            </div>

            {previewQuery.isPending ? (
              <CartSkeleton />
            ) : previewQuery.isError ? (
              <ErrorState
                title="Couldn't price your cart"
                message={describeError(previewQuery.error)}
                code={errorCode(previewQuery.error)}
                onRetry={() => void previewQuery.refetch()}
                className="px-4 py-4"
              />
            ) : preview ? (
              <>
                <dl className="space-y-2.5 text-sm">
                  {preview.items.map((item) => (
                    <div key={item.meal_id} className="flex justify-between gap-3 text-muted">
                      <dt>
                        {item.meal_name} <span className="num">× {item.qty}</span>
                      </dt>
                      <dd className="num text-text">{formatPaise(item.line_total_paise)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-border pt-2.5">
                    <dt className="text-muted">Item subtotal</dt>
                    <dd className="num font-medium text-text">
                      {formatPaise(preview.subtotal_paise)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Delivery fee</dt>
                    <dd className="num font-medium text-text">
                      {formatPaise(preview.delivery_fee_paise)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-border pt-3 text-base">
                    <dt className="font-semibold text-text">Total</dt>
                    <dd className="num font-semibold text-text">
                      {formatPaise(preview.total_paise)}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-1.5 rounded-input border border-dashed border-border bg-surface-2/60 px-3 py-2.5">
                  <p className="flex flex-wrap items-center gap-2 text-sm text-text">
                    <SimulatedBadge />
                    <span>Simulated payment — no real money is charged.</span>
                  </p>
                  <p className="text-xs text-muted">
                    Delivery status is simulated too. After ordering you can mark it delivered
                    to unlock a verified review.
                  </p>
                </div>

                {placeOrder.isError && (
                  <p
                    role="alert"
                    className="rounded-input border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-text"
                  >
                    {describeError(placeOrder.error, "We couldn't place your order. Please try again.")}
                  </p>
                )}

                <Button
                  type="button"
                  size="lg"
                  fullWidth
                  loading={placeOrder.isPending}
                  onClick={() => placeOrder.mutate()}
                >
                  {placeOrder.isPending
                    ? "Placing simulated order…"
                    : `Place simulated order · ${formatPaise(preview.total_paise)}`}
                </Button>
                <p className="text-center text-xs text-muted">
                  Totals come from the server&apos;s deterministic bill engine, not the browser.
                </p>
              </>
            ) : null}
          </Card>
        </div>
      )}
    </section>
  );
}
