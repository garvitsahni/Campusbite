import type { ReactNode } from "react";

import { cx } from "../lib/cx";

export type ChipTone = "neutral" | "veg" | "nonveg" | "egg";

const TONE_DOT: Record<ChipTone, string> = {
  neutral: "",
  veg: "bg-veg",
  nonveg: "bg-nonveg",
  egg: "bg-warning",
};

export interface ChipProps {
  children: ReactNode;
  /** Selected state for filter chips; renders as aria-pressed. */
  selected?: boolean;
  /** When provided the chip is an interactive 44px-tall button; otherwise a static tag. */
  onClick?: () => void;
  disabled?: boolean;
  /** Optional leading colour dot (diet chips). */
  tone?: ChipTone;
  className?: string;
}

/** Pill chip for filters and diet tags. Filter chips are min 44px tall for touch. */
export function Chip({
  children,
  selected = false,
  onClick,
  disabled = false,
  tone = "neutral",
  className,
}: ChipProps) {
  const dot = tone !== "neutral" ? (
    <span className={cx("h-2 w-2 shrink-0 rounded-full", TONE_DOT[tone])} aria-hidden="true" />
  ) : null;

  if (onClick) {
    return (
      <button
        type="button"
        aria-pressed={selected}
        disabled={disabled}
        onClick={onClick}
        className={cx(
          "inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors duration-150",
          selected
            ? "border-primary bg-primary text-primary-ink"
            : "border-border bg-surface text-text hover:bg-surface-2",
          disabled && "cursor-not-allowed opacity-50 hover:bg-surface",
          className,
        )}
      >
        {dot}
        {children}
      </button>
    );
  }

  return (
    <span
      className={cx(
        "inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium text-text",
        className,
      )}
    >
      {dot}
      {children}
    </span>
  );
}
