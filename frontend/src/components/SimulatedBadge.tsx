import { cx } from "../lib/cx";

export interface SimulatedBadgeProps {
  label?: string;
  className?: string;
}

/** Outlined pill marking any simulated flow (payments, delivery, verification). */
export function SimulatedBadge({ label = "Simulated", className }: SimulatedBadgeProps) {
  return (
    <span
      title="This flow is simulated in the prototype."
      className={cx(
        "inline-flex items-center rounded-full border border-dashed border-muted/70 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted",
        className,
      )}
    >
      {label}
    </span>
  );
}
