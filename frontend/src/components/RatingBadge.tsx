import type { Rating } from "../lib/api";
import { cx } from "../lib/cx";

export interface RatingBadgeProps {
  /** Rating object from the API (Bayesian score + count, or `is_new`). Null is treated as new. */
  rating: Rating | null;
  size?: "sm" | "md";
  /** Show the review count next to the score. */
  showCount?: boolean;
  className?: string;
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={cx("h-3.5 w-3.5 shrink-0", filled ? "text-warning" : "text-muted")}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    >
      <path d="M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.6 6 20.9l1.3-6.7-5-4.7 6.8-.8L12 2.5z" />
    </svg>
  );
}

/**
 * Shows the Bayesian campus rating, or "New" when a provider has fewer than
 * 3 published reviews (DESIGN_SYSTEM.md). Colour is never the only signal: the
 * text itself says "New" and the accessible label spells out the rating.
 */
export function RatingBadge({
  rating,
  size = "md",
  showCount = true,
  className,
}: RatingBadgeProps) {
  const isNew = !rating || rating.is_new || rating.score === null;
  const count = rating?.review_count ?? 0;
  const display = rating?.display ?? "New";
  const countLabel = `${count} ${count === 1 ? "review" : "reviews"}`;
  const ariaLabel = isNew
    ? count > 0
      ? `New provider: fewer than 3 reviews, ${countLabel} so far`
      : "New provider: no reviews yet"
    : `Rated ${display} out of 5 from ${countLabel}`;

  return (
    <span
      role="img"
      aria-label={ariaLabel}
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border bg-surface px-2 py-0.5",
        size === "sm" ? "text-xs" : "text-sm",
        className,
      )}
    >
      <StarIcon filled={!isNew} />
      <span className={cx("num font-semibold text-text", isNew && "font-display")}>{isNew ? "New" : display}</span>
      {showCount && count > 0 && (
        <>
          <span aria-hidden="true" className="text-muted">
            ·
          </span>
          <span className="num text-xs text-muted">{countLabel}</span>
        </>
      )}
    </span>
  );
}
