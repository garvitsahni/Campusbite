import { createContext, useContext } from "react";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export interface ThemeContextValue {
  /** The saved preference: system, light or dark. */
  theme: ThemePreference;
  /** What is actually showing right now. */
  resolved: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
  /** Cycle system -> light -> dark -> system. */
  cycleTheme: () => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error("useTheme must be used inside <ThemeProvider>");
  }
  return value;
}
