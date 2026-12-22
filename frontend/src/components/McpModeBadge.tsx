import { useQuery } from "@tanstack/react-query";

import { api } from "../lib/api";
import { cx } from "../lib/cx";
import { SimulatedBadge } from "./SimulatedBadge";

const LIVE_LABEL = "Live: Swiggy MCP";

/** Shared status query for the MCP mode badge and fallback notice (PRD F16). */
function useMcpStatus() {
  return useQuery({
    queryKey: ["mcp-status"],
    queryFn: ({ signal }) => api.getMcpStatus(signal),
    staleTime: 0,
    refetchInterval: 10_000,
    retry: false,
  });
}

/** Pill for results actually returned by the live Swiggy Food MCP server. */
export function LiveMcpBadge({
  label = LIVE_LABEL,
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      title="Returned by the live Swiggy Food MCP server. Order placement stays simulated."
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary",
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
      {label}
    </span>
  );
}

/** Badge for one tool-call result source (`live` or `stub`). */
export function McpSourceBadge({
  source,
  className,
}: {
  source: string;
  className?: string;
}) {
  if (source === "live") {
    return <LiveMcpBadge className={className} />;
  }
  return (
    <SimulatedBadge
      label={source === "stub" ? "Stub" : source}
      className={className}
    />
  );
}

/** Active adapter mode from `GET /api/mcp/status`: `Live: Swiggy MCP` or `Stub`. */
export function McpModeBadge({ className }: { className?: string }) {
  const statusQuery = useMcpStatus();
  const status = statusQuery.data;
  if (status?.active_source === "live") {
    return <LiveMcpBadge label={status.label || LIVE_LABEL} className={className} />;
  }
  return (
    <SimulatedBadge
      label={status?.label ?? "Stub"}
      className={className}
    />
  );
}

/** Visible notice when live mode fell back to the local Stub. */
export function McpModeNotice({ className }: { className?: string }) {
  const statusQuery = useMcpStatus();
  const status = statusQuery.data;
  if (!status?.fallback_active || !status.notice) return null;
  return (
    <p
      role="status"
      className={cx(
        "rounded-input border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-text",
        className,
      )}
    >
      <span className="font-semibold">Stub fallback:</span> {status.notice}
    </p>
  );
}
