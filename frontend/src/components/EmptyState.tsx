import type { ReactNode } from "react";

import { cx } from "../lib/cx";

export interface EmptyStateProps {
  title: string;
  description?: string;
  /** Optional call-to-action (for example a Button or Link). */
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

function DefaultEmptyIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      className="h-10 w-10"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 24h9l3 6h8l3-6h9" />
      <path d="M12 12h24l4 12v14a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V24l4-12Z" />
    </svg>
  );
}

/** Friendly empty state for lists and data views. */
export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cx(
        "rounded-card border border-dashed border-border bg-surface px-4 py-8 text-center",
        className,
      )}
    >
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-muted">
        {icon ?? <DefaultEmptyIcon />}
      </div>
      <h3 className="mt-3 text-base font-semibold text-text">{title}</h3>
      {description && <p className="mx-auto mt-1 max-w-xs text-sm text-muted">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
