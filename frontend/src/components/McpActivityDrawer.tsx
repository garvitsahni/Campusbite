import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { api } from "../lib/api";
import { describeError, errorCode } from "../lib/errors";
import { formatIstDateTime } from "../lib/format";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { McpModeBadge, McpModeNotice, McpSourceBadge } from "./McpModeBadge";
import { Skeleton } from "./Skeleton";

const ACTIVITY_LIMIT = 50;

function CloseIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

function ActivityDrawerPanel({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const activityQuery = useQuery({
    queryKey: ["mcp-activity", ACTIVITY_LIMIT],
    queryFn: ({ signal }) => api.getMcpActivity(ACTIVITY_LIMIT, signal),
    staleTime: 0,
    retry: false,
  });

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [onClose]);

  const rows = activityQuery.data ?? [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close MCP activity"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-border bg-surface shadow-soft"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={titleId} className="font-display text-xl font-semibold text-text">
                MCP activity
              </h2>
              <McpModeBadge />
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Swiggy Food MCP adapter tool calls recorded by the backend, newest first.
              Live mode calls Swiggy discovery and cart tools only; order placement stays
              simulated and never places a real order.
            </p>
            <McpModeNotice className="mt-2" />
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close MCP activity drawer"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-text transition-colors duration-150 hover:bg-surface-2"
          >
            <CloseIcon />
          </button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {activityQuery.isPending ? (
            <div className="space-y-3" role="status" aria-label="Loading MCP activity" aria-busy="true">
              {[0, 1, 2].map((key) => (
                <div key={key} className="rounded-card border border-border p-3">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="mt-2 h-3 w-2/3" />
                  <Skeleton className="mt-3 h-16 w-full" rounded="md" />
                </div>
              ))}
            </div>
          ) : activityQuery.isError ? (
            <ErrorState
              title="Couldn't load MCP activity"
              message={describeError(activityQuery.error)}
              code={errorCode(activityQuery.error)}
              onRetry={() => void activityQuery.refetch()}
            />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No adapter calls recorded yet"
              description="Search kitchens, preview a menu, start a drop or check tracking to record MCP tool calls."
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="num text-xs text-muted">{rows.length} recorded calls</p>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={activityQuery.isFetching}
                  onClick={() => void activityQuery.refetch()}
                >
                  Refresh
                </Button>
              </div>
              <ul className="space-y-3">
                {rows.map((row) => {
                  return (
                    <li
                      key={row.id}
                      className="space-y-2 rounded-card border border-border bg-surface p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="num break-all text-sm font-semibold text-text">
                          {row.tool_name}
                        </p>
                        <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <McpSourceBadge source={row.source} />
                          <span className="num rounded-full border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text">
                            {row.duration_ms} ms
                          </span>
                        </span>
                      </div>
                      <p className="num text-[11px] text-muted">
                        {formatIstDateTime(row.created_at)}
                      </p>
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                          Arguments
                        </p>
                        <pre className="num mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-input bg-surface-2 p-2 text-[11px] leading-relaxed text-text">
                          {JSON.stringify(row.arguments, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                          Result
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-text">
                          {row.result_summary}
                        </p>
                      </div>
                      <p className="num text-[11px] text-muted">
                        Time taken: {row.duration_ms} ms
                      </p>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

/** Trigger + slide-over drawer showing recorded MCP adapter tool calls (PRD F10). */
export function McpActivityDrawer({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const onClose = useRef(() => setOpen(false)).current;

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        className={className}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        MCP activity
      </Button>
      {open &&
        createPortal(<ActivityDrawerPanel onClose={onClose} />, document.body)}
    </>
  );
}
