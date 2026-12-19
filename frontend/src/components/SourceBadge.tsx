import { cx } from "../lib/cx";

export interface SourceBadgeProps {
  /** Where the nutrition numbers came from: the provider or an estimate. */
  source: "provider" | "estimate";
  className?: string;
}

/**
 * Labels nutrition numbers so estimates are never mistaken for measured data.
 * The label text stays in the high-contrast text colour; the tone is carried
 * by the dot, border and tint (colour is never the only signal).
 */
export function SourceBadge({ source, className }: SourceBadgeProps) {
  const isEstimate = source === "estimate";
  return (
    <span
      title={
        isEstimate
          ? "Estimated from similar dishes; not measured by the provider."
          : "Nutrition values supplied by the provider."
      }
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 text-text",
        isEstimate
          ? "border-warning/60 bg-warning/10"
          : "border-success/50 bg-success/10",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          isEstimate ? "bg-warning" : "bg-success",
        )}
      />
      {isEstimate ? "Estimated" : "Provider data"}
    </span>
  );
}
