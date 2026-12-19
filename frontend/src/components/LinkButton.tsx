import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { cx } from "../lib/cx";

export type LinkButtonVariant = "primary" | "secondary" | "ghost";
export type LinkButtonSize = "sm" | "md" | "lg";

export interface LinkButtonProps {
  to: string;
  children: ReactNode;
  variant?: LinkButtonVariant;
  size?: LinkButtonSize;
  fullWidth?: boolean;
  className?: string;
}

const VARIANT: Record<LinkButtonVariant, string> = {
  primary: "bg-primary text-primary-ink hover:brightness-95 active:brightness-90 shadow-soft",
  secondary: "border border-border bg-surface text-text hover:bg-surface-2",
  ghost: "text-text hover:bg-surface-2",
};

// Mirrors Button so links and buttons share the same 44px minimum tap target.
const SIZE: Record<LinkButtonSize, string> = {
  sm: "min-h-[44px] px-4 text-sm",
  md: "min-h-[48px] px-5 text-base",
  lg: "min-h-[52px] px-6 text-base",
};

/** Router link styled like Button (for navigation actions that must stay links). */
export function LinkButton({
  to,
  children,
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
}: LinkButtonProps) {
  return (
    <Link
      to={to}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors duration-150",
        VARIANT[variant],
        SIZE[size],
        fullWidth && "w-full",
        className,
      )}
    >
      {children}
    </Link>
  );
}
