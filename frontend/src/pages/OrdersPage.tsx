import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useSearchParams } from "react-router-dom";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { CheckIcon } from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import { api, type Order } from "../lib/api";
import { describeError, errorCode } from "../lib/errors";
import { formatIstDateTime, formatPaise, pluralize } from "../lib/format";
import { useSession } from "../lib/session";

function OrdersSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading your orders" aria-busy="true">
      {[0, 1].map((key) => (
        <div key={key} className="rounded-card border border-border bg-surface p-4">
          <div className="flex justify-between gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-6 w-20" rounded="full" />
          </div>
          <Skeleton className="mt-3 h-4 w-56" />
          <Skeleton className="mt-4 h-4 w-32" />
        </div>
      ))}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const delivered = status === "delivered";
  return (
    <span
      className={
        delivered
          ? "inline-flex items-center gap-1.5 rounded-full border border-success/40 bg-success/10 px-2.5 py-1 text-xs font-semibold text-text"
          : "inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-text"
      }
    >
      {delivered && <CheckIcon className="h-3.5 w-3.5" />}
      {delivered ? "Delivered" : "Order placed"}
    </span>
  );
}

function OrderCard({
  order,
  highlighted,
  delivering,
  onSimulateDelivery,
}: {
  order: Order;
  highlighted: boolean;
  delivering: boolean;
  onSimulateDelivery: (orderId: number) => void;
}) {
  const delivered = order.status === "delivered";
  return (
    <Card
      raised={highlighted}
      className={highlighted ? "space-y-4 border-primary/50" : "space-y-4"}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-display text-lg font-semibold leading-snug text-text">
            {order.provider_name}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            Order #{order.id} · Placed {formatIstDateTime(order.placed_at)}
          </p>
          {order.delivered_at && (
            <p className="text-xs text-muted">
              Delivered {formatIstDateTime(order.delivered_at)}
            </p>
          )}
        </div>
        <StatusPill status={order.status} />
      </div>

      <ul className="space-y-1.5 border-t border-border pt-3 text-sm">
        {order.items.map((item) => (
          <li key={item.order_item_id ?? item.meal_id} className="flex justify-between gap-3">
            <span className="text-text">
              <span className="num font-medium">{item.qty} ×</span> {item.meal_name}
            </span>
            <span className="num shrink-0 text-muted">{formatPaise(item.line_total_paise)}</span>
          </li>
        ))}
      </ul>

      <dl className="space-y-1.5 border-t border-border pt-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted">Item subtotal</dt>
          <dd className="num text-text">{formatPaise(order.subtotal_paise)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted">Delivery fee</dt>
          <dd className="num text-text">{formatPaise(order.delivery_fee_paise)}</dd>
        </div>
        <div className="flex justify-between gap-3 pt-1 text-base">
          <dt className="font-semibold text-text">Total</dt>
          <dd className="num font-semibold text-text">{formatPaise(order.total_paise)}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <span className="inline-flex flex-wrap items-center gap-2 text-xs text-muted">
          <SimulatedBadge label="Simulated order" />
          <span>Payment and delivery status are simulated.</span>
        </span>
        {delivered ? (
          <LinkButton
            to={`/reviews/new?provider=${order.provider_id}`}
            variant="secondary"
            size="sm"
          >
            Write a review
          </LinkButton>
        ) : (
          <Button
            type="button"
            size="sm"
            loading={delivering}
            onClick={() => onSimulateDelivery(order.id)}
          >
            Mark delivered (simulated)
          </Button>
        )}
      </div>
    </Card>
  );
}

/** Single-meal orders: simulated checkout history, simulated delivery, review hand-off. */
export default function OrdersPage() {
  const { student } = useSession();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const placedId = Number(searchParams.get("placed")) || null;

  const ordersQuery = useQuery({
    queryKey: ["orders", "me"],
    queryFn: ({ signal }) => api.getMyOrders(signal),
    enabled: Boolean(student),
  });

  const deliverMutation = useMutation({
    mutationFn: (orderId: number) => api.simulateOrderDelivery(orderId),
    onSuccess: (updated) => {
      queryClient.setQueryData<Order[]>(["orders", "me"], (previous) =>
        previous
          ? previous.map((order) => (order.id === updated.id ? updated : order))
          : previous,
      );
      void queryClient.invalidateQueries({ queryKey: ["orders", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["reviews", "candidates"] });
    },
  });

  if (!student) return <Navigate to="/onboarding" replace />;

  const orders = ordersQuery.data ?? [];
  const highlightedOrder = placedId ? orders.find((order) => order.id === placedId) : undefined;
  const deliverErrorId = deliverMutation.isError ? deliverMutation.variables : undefined;

  return (
    <section className="mx-auto w-full space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Single meal
          </p>
          <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight text-text">
            Your orders
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Single-meal orders paid with simulated checkout. Mark a placed order delivered
            (simulated) to unlock a verified review.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/cart"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-text hover:bg-surface-2"
          >
            Open cart
          </Link>
          <LinkButton to="/discover" variant="secondary" size="sm">
            Browse kitchens
          </LinkButton>
        </div>
      </div>

      {highlightedOrder && (
        <div
          role="status"
          className="rounded-card border border-success/40 bg-success/10 px-4 py-3 text-sm text-text"
        >
          <p className="flex flex-wrap items-center gap-2 font-medium">
            <CheckIcon className="h-4 w-4" />
            {highlightedOrder.status === "delivered"
              ? `Order #${highlightedOrder.id} was delivered (simulated).`
              : `Order #${highlightedOrder.id} placed (simulated payment).`}
          </p>
          <p className="mt-1 text-xs text-muted">
            {highlightedOrder.status === "delivered"
              ? "Write a review while the delivery is recent to earn verified review eligibility."
              : "Mark it delivered below (simulated) to make its items eligible for a review."}
          </p>
        </div>
      )}

      {ordersQuery.isPending ? (
        <OrdersSkeleton />
      ) : ordersQuery.isError ? (
        <ErrorState
          title="Couldn't load your orders"
          message={describeError(ordersQuery.error)}
          code={errorCode(ordersQuery.error)}
          onRetry={() => void ordersQuery.refetch()}
        />
      ) : orders.length === 0 ? (
        <EmptyState
          title="No single-meal orders yet"
          description="Add a meal from any campus kitchen to your cart and check out with a simulated payment. Your orders will show up here."
          action={<LinkButton to="/discover">Browse kitchens</LinkButton>}
        />
      ) : (
        <>
          {deliverMutation.isError && (
            <p
              role="alert"
              className="rounded-input border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-text"
            >
              {describeError(deliverMutation.error, "We couldn't update this order. Please try again.")}
              {deliverErrorId ? ` (Order #${deliverErrorId})` : ""}
            </p>
          )}
          <div className="space-y-4">
            <p className="num text-xs text-muted">{pluralize(orders.length, "order")}</p>
            <div className="grid gap-4 lg:grid-cols-2">
              {orders.map((order) => (
                <OrderCard
                  key={order.id}
                  order={order}
                  highlighted={order.id === placedId}
                  delivering={deliverMutation.isPending && deliverMutation.variables === order.id}
                  onSimulateDelivery={(orderId) => deliverMutation.mutate(orderId)}
                />
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
