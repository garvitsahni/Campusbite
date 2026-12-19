import type { Diet } from "../lib/api";
import { cx } from "../lib/cx";

const DIET_META: Record<Diet, { label: string; color: string }> = {
  veg: { label: "Veg", color: "var(--cb-veg)" },
  egg: { label: "Egg", color: "var(--cb-warning)" },
  nonveg: { label: "Non-veg", color: "var(--cb-nonveg)" },
};

export interface DietDotProps {
  diet: Diet;
  /** Show the "Veg" / "Egg" / "Non-veg" text next to the square-dot icon. */
  withLabel?: boolean;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Indian-label style square dot icon (green / amber / red-brown) with an
 * accessible label; colour is never the only signal.
 */
export function DietDot({ diet, withLabel = false, size = "md", className }: DietDotProps) {
  const meta = DIET_META[diet];
  const box = size === "sm" ? "h-3.5 w-3.5 p-[2px]" : "h-[18px] w-[18px] p-[3px]";

  const icon = (
    <span
      aria-hidden={withLabel ? "true" : undefined}
      role={withLabel ? undefined : "img"}
      aria-label={withLabel ? undefined : meta.label}
      className={cx("inline-flex shrink-0 rounded-[3px] border-[1.5px]", box)}
      style={{ color: meta.color, borderColor: "currentColor" }}
    >
      <span className="block h-full w-full rounded-full bg-current" />
    </span>
  );

  if (!withLabel) return icon;

  return (
    <span
      role="img"
      aria-label={meta.label}
      className={cx("inline-flex items-center gap-1.5 text-sm text-text", className)}
    >
      {icon}
      <span>{meta.label}</span>
    </span>
  );
}
