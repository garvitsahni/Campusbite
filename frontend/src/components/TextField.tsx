import { useId, type InputHTMLAttributes, type ReactNode } from "react";

import { cx } from "../lib/cx";

export interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "id"> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  id?: string;
  /** Inline error message shown below the field (sets aria-invalid). */
  error?: string;
  /** Helper text shown below the field when there is no error. */
  hint?: string;
  /** Optional unit or element rendered inside the field on the right. */
  suffix?: ReactNode;
}

/** Text input with a visible label, hint and inline error (never placeholder-only). */
export function TextField({
  label,
  value,
  onChange,
  id,
  error,
  hint,
  suffix,
  required,
  className,
  type = "text",
  ...rest
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cx("space-y-1.5", className)}>
      <label htmlFor={inputId} className="block text-sm font-medium text-text">
        {label}
        {required && (
          <span className="text-danger" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      <div
        className={cx(
          "flex min-h-[48px] items-center rounded-input border bg-surface transition-colors duration-150 focus-within:ring-2 focus-within:ring-primary/40",
          error ? "border-danger" : "border-border",
          rest.disabled && "opacity-60",
        )}
      >
        <input
          id={inputId}
          type={type}
          value={value}
          required={required}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          aria-required={required || undefined}
          className="num min-h-[46px] w-full flex-1 bg-transparent px-3 text-base text-text outline-none placeholder:text-muted/70 focus-visible:outline-none"
          {...rest}
        />
        {suffix && (
          <span className="pr-3 text-sm text-muted" aria-hidden="true">
            {suffix}
          </span>
        )}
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
