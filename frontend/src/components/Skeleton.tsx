import { cx } from "../lib/cx";

export interface SkeletonProps {
  className?: string;
  rounded?: "sm" | "md" | "card" | "full";
}

const ROUNDED: Record<NonNullable<SkeletonProps["rounded"]>, string> = {
  sm: "rounded-[4px]",
  md: "rounded-input",
  card: "rounded-card",
  full: "rounded-full",
};

/** Pulse placeholder for loading lists/cards. Motion is disabled under prefers-reduced-motion. */
export function Skeleton({ className, rounded = "md" }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cx("animate-pulse bg-surface-2", ROUNDED[rounded], className ?? "h-4 w-full")}
    />
  );
}
