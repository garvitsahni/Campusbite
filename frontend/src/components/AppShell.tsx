import type { ReactNode } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";

import { useCart } from "../lib/cart";
import { cx } from "../lib/cx";
import { CartIcon } from "./Icons";
import { ThemeToggle } from "./ThemeToggle";

export interface AppShellProps {
  /** Page content. When omitted the shell renders the active child route (<Outlet />). */
  children?: ReactNode;
  /** Hide the bottom tab bar / desktop nav (e.g. the onboarding flow). */
  hideNavigation?: boolean;
  /** Extra classes for the <main> content container. */
  className?: string;
}

export const DISCLAIMER =
  "Concept prototype for the Swiggy Food for Thought challenge. Not affiliated with or endorsed by Swiggy.";

function HomeIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M9.5 21v-6h5v6" />
    </svg>
  );
}

function DiscoverIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
    </svg>
  );
}

function MessIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18M8 14h3M8 17.5h6" />
    </svg>
  );
}

function DropsIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="8" r="3.2" />
      <path d="M2.5 20c0-3.2 2.9-5.5 6.5-5.5s6.5 2.3 6.5 5.5" />
      <path d="M16 5.3a3 3 0 0 1 0 5.4" />
      <path d="M17.5 14.7c2.3.6 4 2.4 4 5.3" />
    </svg>
  );
}

function MoreIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
      <circle cx="5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="19" cy="12" r="1.7" />
    </svg>
  );
}

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

function CartHeaderLink() {
  const { itemCount } = useCart();
  return (
    <Link
      to="/cart"
      aria-label={
        itemCount > 0
          ? `Cart, ${itemCount} ${itemCount === 1 ? "item" : "items"}`
          : "Cart"
      }
      className="relative inline-flex h-11 w-11 items-center justify-center rounded-full text-text transition-colors duration-150 hover:bg-surface-2"
    >
      <CartIcon className="h-5 w-5" />
      {itemCount > 0 && (
        <span
          aria-hidden="true"
          className="num absolute right-0.5 top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-ink"
        >
          {itemCount > 9 ? "9+" : itemCount}
        </span>
      )}
    </Link>
  );
}

const NAV_ITEMS: NavItem[] = [
  { to: "/home", label: "Home", icon: <HomeIcon />, end: true },
  { to: "/discover", label: "Discover", icon: <DiscoverIcon /> },
  { to: "/mess", label: "Mess", icon: <MessIcon /> },
  { to: "/drops", label: "Drops", icon: <DropsIcon /> },
  { to: "/more", label: "More", icon: <MoreIcon /> },
];

/**
 * App frame for every page: text wordmark header with the theme toggle, a
 * bottom tab bar at mobile width (Home, Discover, Mess, Drops, More) that
 * becomes a top bar on desktop, the required footer disclaimer, and a skip
 * link for keyboard users.
 */
export function AppShell({ children, hideNavigation = false, className }: AppShellProps) {
  const content = children ?? <Outlet />;

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-ink"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-20 border-b border-border bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-full items-center justify-between gap-3 px-4 sm:px-6 md:gap-2 lg:gap-3 lg:px-8">
          <Link
            to="/home"
            aria-label="CampusBite home"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-input"
          >
            <span className="font-display text-xl font-semibold tracking-tight text-text">
              CampusBite
            </span>
            <span aria-hidden="true" className="mt-1 inline-block h-2 w-2 rounded-full bg-primary" />
          </Link>

          {!hideNavigation && (
            <nav aria-label="Primary" className="hidden min-w-0 items-center gap-0.5 md:flex lg:gap-1">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cx(
                      "inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-2.5 text-sm font-medium transition-colors duration-150 lg:gap-2 lg:px-3.5",
                      isActive ? "bg-surface-2 text-text" : "text-muted hover:bg-surface-2 hover:text-text",
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {item.icon}
                      {item.label}
                      {isActive && <span className="sr-only"> (current page)</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          )}

          <div className="flex shrink-0 items-center gap-1">
            {!hideNavigation && <CartHeaderLink />}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className={cx(
          "mx-auto w-full flex-1 px-4 pb-2 pt-4 sm:px-6 md:pt-6 lg:px-8",
          className,
        )}
      >
        {content}
      </main>

      <footer
        className={cx(
          "mx-auto w-full px-4 pt-6 sm:px-6 lg:px-8",
          hideNavigation ? "pb-6" : "pb-28 md:pb-6",
        )}
      >
        <div className="flex flex-col items-center gap-2 border-t border-border pt-4 text-center text-xs leading-relaxed text-muted md:flex-row md:justify-between md:gap-4 md:text-left">
          <p>{DISCLAIMER}</p>
          <Link
            to="/"
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-full px-3 font-medium text-text transition-colors duration-150 hover:bg-surface-2"
          >
            Landing page
          </Link>
        </div>
      </footer>

      {!hideNavigation && (
        <nav
          aria-label="Bottom navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur md:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="mx-auto grid w-full grid-cols-5">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cx(
                    "relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors duration-150",
                    isActive ? "text-text" : "text-muted hover:text-text",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-4 top-0 h-0.5 rounded-b-full bg-primary"
                      />
                    )}
                    <span
                      className={cx(
                        "flex h-6 w-10 items-center justify-center rounded-full",
                        isActive && "bg-primary/15",
                      )}
                    >
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                    {isActive && <span className="sr-only"> (current page)</span>}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
