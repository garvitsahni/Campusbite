import { cx } from "../lib/cx";
import { formatPaise } from "../lib/format";

export interface PriceTagProps {
  /** Price in integer paise (never rupees, never floats). */
  paise: number;
  size?: "sm" | "md" | "lg";
  /** Muted styling for secondary prices. */
  muted?: boolean;
  /** Show as a struck-through original price. */
  strikeThrough?: boolean;
  /** Always show .00 paise. */
  showDecimals?: boolean;
  className?: string;
}

const SIZE: Record<NonNullable<PriceTagProps["size"]>, string> = {
  sm: "text-sm",
  md: "text-base",
  lg: "text-xl",
};

/** Formats integer paise to ₹ in the UI layer, with tabular numerals. */
export function PriceTag({
  paise,
  size = "md",
  muted = false,
  strikeThrough = false,
  showDecimals = false,
  className,
}: PriceTagProps) {
  return (
    <span
      className={cx(
        "num font-semibold whitespace-nowrap",
        SIZE[size],
        muted ? "text-muted" : "text-text",
        strikeThrough && "line-through decoration-muted/70",
        className,
      )}
    >
      {formatPaise(paise, { showDecimals })}
    </span>
  );
}
