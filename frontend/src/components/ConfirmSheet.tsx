import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { cx } from "../lib/cx";
import { Button } from "./Button";

export interface ConfirmSheetBreakdownRow {
  label: string;
  value: string;
  /** Colours the small dot only; the value text always stays high-contrast. */
  tone?: "default" | "positive" | "negative";
}

export interface ConfirmSheetProps {
  open: boolean;
  title: string;
  /**
   * The exact consequence in plain words, e.g. "Skip lunch on Tue: you'll get
   * ₹90 wallet credit." Prefer values returned by the backend.
   */
  description: string;
  /** Optional before/after money breakdown shown above the actions. */
  breakdown?: ConfirmSheetBreakdownRow[];
  confirmLabel?: string;
  cancelLabel?: string;
  /** Styles the confirm button as a destructive action (default true). */
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  className?: string;
}

const TONE_DOT: Record<NonNullable<ConfirmSheetBreakdownRow["tone"]>, string> = {
  default: "bg-muted",
  positive: "bg-success",
  negative: "bg-danger",
};

/**
 * Bottom-sheet confirmation for destructive actions (skip a meal, pause a
 * plan). Rendered in a portal, closes on Escape / backdrop, keeps keyboard
 * focus inside the sheet, and restores focus to the trigger on close.
 * The caller is responsible for showing the exact credit consequence.
 */
export function ConfirmSheet({
  open,
  title,
  description,
  breakdown,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = true,
  loading = false,
  onConfirm,
  onCancel,
  className,
}: ConfirmSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const getFocusable = () =>
      panel
        ? Array.from(
            panel.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          )
        : [];

    getFocusable()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!loading) onCancel();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !panel.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !panel.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, loading, onCancel]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
      <button
        type="button"
        aria-label="Close and cancel"
        tabIndex={-1}
        onClick={() => {
          if (!loading) onCancel();
        }}
        className="absolute inset-0 h-full w-full cursor-default animate-fade-in bg-black/50"
      />
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className={cx(
          "relative z-10 w-full max-w-md animate-sheet-in rounded-t-2xl border border-border bg-surface p-5 shadow-soft outline-none",
          "pb-[max(1.5rem,env(safe-area-inset-bottom))] md:mb-8 md:rounded-2xl md:pb-5",
          className,
        )}
      >
        <div aria-hidden="true" className="mx-auto mb-4 h-1 w-10 rounded-full bg-border md:hidden" />
        <h2 id={titleId} className="font-display text-xl font-semibold leading-snug text-text">
          {title}
        </h2>
        <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-text">
          {description}
        </p>

        {breakdown && breakdown.length > 0 && (
          <dl className="mt-4 space-y-1.5 rounded-input bg-surface-2 p-3 text-sm">
            {breakdown.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-3">
                <dt className="flex items-center gap-2 text-muted">
                  <span
                    aria-hidden="true"
                    className={cx(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      TONE_DOT[row.tone ?? "default"],
                    )}
                  />
                  {row.label}
                </dt>
                <dd className="num font-semibold text-text">{row.value}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button variant="secondary" fullWidth onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? "danger" : "primary"}
            fullWidth
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
