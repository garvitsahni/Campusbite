import { useId, useRef, type KeyboardEvent } from "react";

import { cx } from "../lib/cx";

export type RatingLabels = readonly [string, string, string, string, string];

const DEFAULT_RATING_LABELS: RatingLabels = [
  "Poor",
  "Not great",
  "Okay",
  "Good",
  "Excellent",
];

export interface RatingInputProps {
  /** Visible label, e.g. "Taste". */
  label: string;
  /** Current score: 0 means not rated yet, 1–5 otherwise. */
  value: number;
  onChange: (value: number) => void;
  /** Five labels from 1 to 5; defaults to Poor … Excellent. */
  labels?: RatingLabels;
  hint?: string;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  className?: string;
}

function Star({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={cx("h-7 w-7", filled ? "text-warning" : "text-muted/70")}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    >
      <path d="M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.6 6 20.9l1.3-6.7-5-4.7 6.8-.8L12 2.5z" />
    </svg>
  );
}

/**
 * 1–5 tap-star input used by the review composer. Each star is a 44×44 tap
 * target in a radiogroup with arrow-key support; the selected score is always
 * spelled out in text so colour and the star fill are never the only cue.
 */
export function RatingInput({
  label,
  value,
  onChange,
  labels = DEFAULT_RATING_LABELS,
  hint,
  error,
  disabled = false,
  required = false,
  name,
  className,
}: RatingInputProps) {
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const hintId = hint ? `${baseId}-hint` : undefined;
  const errorId = error ? `${baseId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);

  const validated = Math.min(5, Math.max(0, Math.trunc(value)));
  const focusIndex = validated >= 1 ? validated - 1 : 0;

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % 5;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index + 4) % 5;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = 4;
    if (next === null) return;
    event.preventDefault();
    onChange(next + 1);
    buttonsRef.current[next]?.focus();
  }

  return (
    <div className={cx("space-y-1.5", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span id={labelId} className="text-sm font-medium text-text">
          {label}
          {required && (
            <span className="text-danger" aria-hidden="true">
              {" "}
              *
            </span>
          )}
        </span>
        <span className="text-xs text-muted" aria-live="polite">
          {validated >= 1 ? `${validated}/5 · ${labels[validated - 1]}` : "Tap to rate"}
        </span>
      </div>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        className="flex items-center gap-0.5"
      >
        {[1, 2, 3, 4, 5].map((score) => {
          const index = score - 1;
          const checked = validated === score;
          return (
            <button
              key={score}
              ref={(node) => {
                buttonsRef.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={`${score} out of 5 — ${labels[index]}`}
              tabIndex={index === focusIndex ? 0 : -1}
              disabled={disabled}
              name={name}
              onClick={() => onChange(score)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cx(
                "inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors duration-150 hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50",
                checked && "bg-surface-2",
              )}
            >
              <Star filled={score <= validated} />
            </button>
          );
        })}
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
