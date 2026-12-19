import { cx } from "../lib/cx";
import { Button } from "./Button";

export interface ErrorStateProps {
  title?: string;
  message?: string;
  /** Backend error code, shown in small text to help debugging (e.g. NETWORK_ERROR). */
  code?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

function AlertIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    </svg>
  );
}

/** Error state with a retry action; every data view must show this when a request fails. */
export function ErrorState({
  title = "Something went wrong",
  message = "We couldn't load this right now. Check your connection and try again.",
  code,
  onRetry,
  retryLabel = "Try again",
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cx(
        "rounded-card border border-danger/40 bg-danger/5 px-4 py-6 text-center",
        className,
      )}
    >
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-danger/10 text-danger">
        <AlertIcon />
      </div>
      <h3 className="mt-3 text-base font-semibold text-text">{title}</h3>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{message}</p>
      {code && <p className="mt-2 text-xs text-muted">Error code: {code}</p>}
      {onRetry && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
