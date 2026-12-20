import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ConfirmSheet } from "../components/ConfirmSheet";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { ChevronRightIcon } from "../components/Icons";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import { api, type Drop, type DropStatus } from "../lib/api";
import { cx } from "../lib/cx";
import {
  DROP_STATUS_CLASS,
  DROP_STATUS_LABEL,
  NEXT_DROP_STATUS,
} from "../lib/drops";
import { describeError, errorCode } from "../lib/errors";
import { formatIstDateTime, pluralize } from "../lib/format";

const STATUS_ORDER: Record<DropStatus, number> = {
  open: 0,
  locked: 1,
  ready: 2,
  collected: 3,
};

function OpsSkeleton() {
  return (
    <div className="space-y-2" role="status" aria-label="Loading drops" aria-busy="true">
      {[0, 1, 2, 3].map((key) => (
        <div
          key={key}
          className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-4"
        >
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-11 w-32" rounded="full" />
        </div>
      ))}
    </div>
  );
}

/** Ops page: drop lifecycle controls for the demo. Dashboard metrics arrive in Phase 7. */
export default function OpsPage() {
  const queryClient = useQueryClient();
  const [pendingDrop, setPendingDrop] = useState<Drop | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const dropsQuery = useQuery({
    queryKey: ["ops", "drops"],
    queryFn: ({ signal }) => api.getDrops({}, signal),
  });

  const advanceMutation = useMutation({
    mutationFn: (dropId: number) => api.advanceDrop(dropId),
    onSuccess: (updated) => {
      setPendingDrop(null);
      setFeedback({
        tone: "success",
        text: `Drop #${updated.id} (${updated.provider_name}) is now ${DROP_STATUS_LABEL[updated.status].toLowerCase()}. This status change is simulated.`,
      });
      queryClient.setQueryData<Drop[]>(["ops", "drops"], (current) =>
        current?.map((drop) => (drop.id === updated.id ? updated : drop)),
      );
      void queryClient.invalidateQueries({ queryKey: ["drops"] });
      void queryClient.invalidateQueries({ queryKey: ["drop", updated.id] });
    },
    onError: (error) => {
      setPendingDrop(null);
      setFeedback({
        tone: "error",
        text: [errorCode(error), describeError(error)].filter(Boolean).join(": "),
      });
      void queryClient.invalidateQueries({ queryKey: ["ops", "drops"] });
    },
  });

  const drops = [...(dropsQuery.data ?? [])].sort((a, b) => {
    const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (byStatus !== 0) return byStatus;
    return a.cutoff_at.localeCompare(b.cutoff_at) || a.id - b.id;
  });

  const nextStatus = pendingDrop ? NEXT_DROP_STATUS[pendingDrop.status] : null;

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Ops console
          </p>
          <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
            Drop status controls
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            Advance a group drop through its simulated lifecycle: open → locked → ready →
            collected. Collecting a drop marks its join orders as delivered so students can
            review them.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-muted">
          Admin only <SimulatedBadge />
        </span>
      </header>

      <Card className="bg-surface-2/60">
        <p className="text-sm leading-relaxed text-text">
          The controls on this page exist only on <span className="num">/ops</span>. The
          full read-only metrics dashboard and food-safety moderation queue ship in Phase 7.
        </p>
      </Card>

      {feedback && (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={cx(
            "flex items-start justify-between gap-3 rounded-card border px-4 py-3 text-sm leading-relaxed text-text",
            feedback.tone === "success"
              ? "border-success/40 bg-success/5"
              : "border-danger/40 bg-danger/5",
          )}
        >
          <p className="min-w-0">{feedback.text}</p>
          <button
            type="button"
            onClick={() => setFeedback(null)}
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
      )}

      {dropsQuery.isPending ? (
        <OpsSkeleton />
      ) : dropsQuery.isError ? (
        <ErrorState
          title="Couldn't load drops"
          message={describeError(dropsQuery.error)}
          code={errorCode(dropsQuery.error)}
          onRetry={() => void dropsQuery.refetch()}
        />
      ) : drops.length === 0 ? (
        <EmptyState
          title="No drops yet"
          description="Create a drop or re-seed the database to see drop lifecycle controls."
        />
      ) : (
        <Card raised className="p-0">
          <ul className="divide-y divide-border">
            {drops.map((drop) => {
              const next = NEXT_DROP_STATUS[drop.status];
              return (
                <li
                  key={drop.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cx(
                          "shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium text-text",
                          DROP_STATUS_CLASS[drop.status],
                        )}
                      >
                        {DROP_STATUS_LABEL[drop.status]}
                      </span>
                      <Link
                        to={`/drops/${drop.id}`}
                        className="inline-flex min-h-[44px] min-w-0 items-center gap-1 text-left font-medium text-text hover:text-primary"
                      >
                        <span className="break-words">
                          Drop #{drop.id} · {drop.provider_name}
                        </span>
                        <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" />
                      </Link>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">
                      {drop.pickup_point_name} · Campus {drop.campus_id} ·{" "}
                      <span className="num">{pluralize(drop.participants_count, "student")}</span>{" "}
                      · Cutoff {formatIstDateTime(drop.cutoff_at)}
                    </p>
                  </div>
                  {next ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      fullWidth
                      className="sm:w-auto sm:shrink-0"
                      onClick={() => {
                        setFeedback(null);
                        setPendingDrop(drop);
                      }}
                    >
                      Advance to {DROP_STATUS_LABEL[next].toLowerCase()}
                    </Button>
                  ) : (
                    <span className="px-2 text-xs text-muted">Final state</span>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <ConfirmSheet
        open={pendingDrop !== null && nextStatus !== null}
        title={
          pendingDrop && nextStatus
            ? `Advance Drop #${pendingDrop.id} to ${DROP_STATUS_LABEL[nextStatus].toLowerCase()}?`
            : "Advance drop?"
        }
        description={
          pendingDrop && nextStatus
            ? nextStatus === "collected"
              ? `${pendingDrop.provider_name} at ${pendingDrop.pickup_point_name} will be marked collected and its join orders marked delivered. This status change is simulated.`
              : `${pendingDrop.provider_name} at ${pendingDrop.pickup_point_name} will move from ${DROP_STATUS_LABEL[pendingDrop.status].toLowerCase()} to ${DROP_STATUS_LABEL[nextStatus].toLowerCase()}. This status change is simulated.`
            : ""
        }
        confirmLabel={advanceMutation.isPending ? "Advancing…" : "Advance status"}
        cancelLabel="Cancel"
        destructive={false}
        loading={advanceMutation.isPending}
        onConfirm={() => {
          if (pendingDrop) advanceMutation.mutate(pendingDrop.id);
        }}
        onCancel={() => {
          if (!advanceMutation.isPending) setPendingDrop(null);
        }}
      />
    </section>
  );
}
