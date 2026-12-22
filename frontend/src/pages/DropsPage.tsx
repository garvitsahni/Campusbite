import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { Card } from "../components/Card";
import { Chip } from "../components/Chip";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { ChevronRightIcon, MapPinIcon } from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { McpActivityDrawer } from "../components/McpActivityDrawer";
import { McpModeBadge, McpModeNotice } from "../components/McpModeBadge";
import { ProgressTiers } from "../components/ProgressTiers";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import { api, type Drop } from "../lib/api";
import { cx } from "../lib/cx";
import {
  DROP_STATUS_CLASS,
  DROP_STATUS_LABEL,
  DROP_STATUS_ORDER,
} from "../lib/drops";
import { describeError, errorCode } from "../lib/errors";
import {
  formatIstDateTime,
  formatIstTime,
  formatPaise,
  pluralize,
} from "../lib/format";
import { useSession } from "../lib/session";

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

function DropCard({ drop }: { drop: Drop }) {
  const joined = drop.viewer !== null;
  const nextLabel = !drop.joinable && !joined ? "Closed" : joined ? "View pass" : "View & join";

  return (
    <Link
      to={`/drops/${drop.id}`}
      className="group block h-full rounded-card border border-border bg-surface p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-soft active:translate-y-0"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Drop #{drop.id} · {drop.pickup_point_name}
          </p>
          <h2 className="mt-1 font-display text-xl font-semibold leading-snug text-text">
            {drop.provider_name}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {formatIstDateTime(drop.window_start)} – {formatIstTime(drop.window_end)}
          </p>
        </div>
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          <DropStatusPill status={drop.status} />
          <SimulatedBadge />
        </span>
      </div>

      <div className="mt-4 rounded-input border border-border bg-bg p-3">
        <ProgressTiers
          participantsCount={drop.participants_count}
          tiers={drop.tiers}
          progress={drop.progress}
        />
      </div>

      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted">
        <div className="flex items-center gap-1.5">
          <dt className="inline-flex items-center gap-1">
            <MapPinIcon className="h-3.5 w-3.5" />
            Collect
          </dt>
          <dd className="font-medium text-text">{drop.pickup_point_name}</dd>
        </div>
        <div>
          <dt className="inline">Cutoff </dt>
          <dd className="inline font-medium text-text">
            {formatIstDateTime(drop.cutoff_at)}
          </dd>
        </div>
        <div>
          <dt className="inline">Delivery </dt>
          <dd className="num inline font-medium text-text">
            {formatPaise(drop.delivery_fee_paise)} split equally
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="num text-xs text-muted">
            {pluralize(drop.participants_count, "student")} in this drop
          </span>
          {joined && (
            <Chip className="border-success/40 bg-success/10">Joined</Chip>
          )}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-text">
          {nextLabel}
          <ChevronRightIcon className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}

function DropsSkeleton() {
  return (
    <div
      className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3"
      role="status"
      aria-label="Loading drops"
      aria-busy="true"
    >
      {[0, 1, 2, 3].map((key) => (
        <div key={key} className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-6 w-16" rounded="full" />
          </div>
          <Skeleton className="mt-4 h-28 w-full" rounded="md" />
          <Skeleton className="mt-4 h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}

function SignedOutGate() {
  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Group orders
        </p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          Campus Drops
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          Join a group order at your campus pickup point and unlock lower prices as
          more students join.
        </p>
      </header>
      <EmptyState
        title="Pick a campus to see drop progress"
        description="Drops are tied to your campus pickup points. Pick your campus to see open drops."
        action={<LinkButton to="/onboarding">Open the demo</LinkButton>}
      />
    </section>
  );
}

/** Drops list (PRD F5): campus drops with live tier progress and join state. */
export default function DropsPage() {
  const { student } = useSession();

  const dropsQuery = useQuery({
    queryKey: ["drops", "campus", student?.campus_id ?? null],
    queryFn: ({ signal }) => api.getDrops({ campus_id: student?.campus_id }, signal),
    enabled: Boolean(student),
  });

  if (!student) return <SignedOutGate />;

  const drops = [...(dropsQuery.data ?? [])].sort((a, b) => {
    const byStatus = DROP_STATUS_ORDER[a.status] - DROP_STATUS_ORDER[b.status];
    if (byStatus !== 0) return byStatus;
    return a.cutoff_at.localeCompare(b.cutoff_at) || a.id - b.id;
  });

  const openCount = drops.filter((drop) => drop.status === "open").length;

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Group orders
          </p>
          <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
            Campus Drops
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            Order together from one campus kitchen. Every joiner lowers the group
            price, and the delivery fee is split equally at the pickup point.
          </p>
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <LinkButton to="/drops/new" size="sm">
              Start a drop
            </LinkButton>
            <McpModeBadge />
            <McpActivityDrawer />
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-muted">
            Payments &amp; delivery <SimulatedBadge />
          </span>
        </div>
      </header>

      <McpModeNotice />

      {dropsQuery.isPending ? (
        <DropsSkeleton />
      ) : dropsQuery.isError ? (
        <ErrorState
          title="Couldn't load Campus Drops"
          message={describeError(dropsQuery.error)}
          code={errorCode(dropsQuery.error)}
          onRetry={() => void dropsQuery.refetch()}
        />
      ) : drops.length === 0 ? (
        <EmptyState
          title="No drops at your campus yet"
          description="When a campus kitchen opens a group drop, it will show up here with live tier progress."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <LinkButton to="/drops/new" size="sm">
                Start a drop
              </LinkButton>
              <LinkButton to="/discover" variant="secondary" size="sm">
                Browse kitchens
              </LinkButton>
            </div>
          }
        />
      ) : (
        <>
          <Card className="flex flex-wrap items-center justify-between gap-2 bg-surface-2/60">
            <p className="text-sm text-text">
              <span className="num font-semibold">{openCount}</span>{" "}
              {openCount === 1 ? "drop is" : "drops are"} open for joining at your
              campus.
            </p>
            <p className="text-xs text-muted">
              Discounts apply to every participant&apos;s bill when a tier unlocks.
            </p>
          </Card>
          <div className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
            {drops.map((drop) => (
              <DropCard key={drop.id} drop={drop} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
