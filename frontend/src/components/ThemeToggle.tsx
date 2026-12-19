import { cx } from "../lib/cx";
import { useTheme, type ThemePreference } from "../lib/theme";

export interface ThemeToggleProps {
  /** Show the current preference ("Auto" / "Light" / "Dark") next to the icon. */
  showLabel?: boolean;
  className?: string;
}

const NEXT: Record<ThemePreference, ThemePreference> = {
  system: "light",
  light: "dark",
  dark: "system",
};

const LABEL: Record<ThemePreference, string> = {
  system: "Auto",
  light: "Light",
  dark: "Dark",
};

function ThemeIcon({ theme }: { theme: ThemePreference }) {
  const common = {
    "aria-hidden": true as const,
    viewBox: "0 0 24 24",
    className: "h-[18px] w-[18px] shrink-0",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (theme === "light") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  }
  if (theme === "dark") {
    return (
      <svg {...common}>
        <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </svg>
  );
}

/**
 * Manual theme toggle: cycles Auto (follow the system) → Light → Dark.
 * The chosen preference is persisted in localStorage by ThemeProvider.
 */
export function ThemeToggle({ showLabel = false, className }: ThemeToggleProps) {
  const { theme, cycleTheme } = useTheme();
  const next = NEXT[theme];
  const label = `Theme: ${LABEL[theme]}. Switch to ${LABEL[next]}`;

  return (
    <button
      type="button"
      onClick={cycleTheme}
      aria-label={label}
      title={label}
      className={cx(
        "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-border bg-surface text-text transition-colors duration-150 hover:bg-surface-2",
        showLabel ? "px-3" : "w-11 px-0",
        className,
      )}
    >
      <ThemeIcon theme={theme} />
      {showLabel && <span className="text-xs font-medium">{LABEL[theme]}</span>}
    </button>
  );
}
