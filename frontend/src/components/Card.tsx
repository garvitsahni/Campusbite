import type { HTMLAttributes, ReactNode } from "react";

import { cx } from "../lib/cx";

export interface CardProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  children: ReactNode;
  /** Adds the 16px card padding (default true). */
  padded?: boolean;
  /** Uses the soft shadow for raised surfaces. */
  raised?: boolean;
}

/** Rounded surface card — radius 12, 1px border, optional soft shadow. */
export function Card({ padded = true, raised = false, className, children, ...rest }: CardProps) {
  return (
    <div
      className={cx(
        "rounded-card border border-border bg-surface",
        padded && "p-4",
        raised && "shadow-soft",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
