import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
} from "motion/react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { DISCLAIMER } from "../components/AppShell";
import { Card } from "../components/Card";
import { Chip } from "../components/Chip";
import { DietDot } from "../components/DietDot";
import { FoodImage } from "../components/FoodImage";
import { Hero3D } from "../components/landing/Hero3D";
import { LinkButton } from "../components/LinkButton";
import { PriceTag } from "../components/PriceTag";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { ThemeToggle } from "../components/ThemeToggle";
import { useSession } from "../lib/session";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

/** Reveal on first scroll into view; plain wrapper when reduced motion is on. */
function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.45, ease: EASE_OUT, delay }}
    >
      {children}
    </motion.div>
  );
}

interface Feature {
  title: string;
  body: string;
  icon: ReactNode;
  note?: string;
}

function FeatureIcon({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card bg-primary/10 text-primary"
    >
      {children}
    </span>
  );
}

const FEATURES: Feature[] = [
  {
    title: "Virtual Mess",
    body: "Build a lunch and dinner plan with campus kitchens, see the full quote before you confirm, and skip or pause a meal with the exact credit shown first.",
    note: "Deterministic plan pricing and cutoffs",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18M8 14h3M8 17.5h6" />
      </svg>
    ),
  },
  {
    title: "Food Pulse",
    body: "Reviews come only from delivered orders. Ineligible meals cannot be reviewed, and safety reports are held for moderation instead of being published as fact.",
    note: "Verified reviews and safety routing",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.4-.7L3 21l1.8-5A8.2 8.2 0 0 1 4 11.5 8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5Z" />
        <path d="m9 11.5 2 2 4-4" />
      </svg>
    ),
  },
  {
    title: "Campus Drops",
    body: "Join a group drop near campus. Progress tiers show how many students are needed before the lower price unlocks for everyone in the drop.",
    note: "Group unlock backed by the API",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="8" r="3.2" />
        <path d="M2.5 20c0-3.2 2.9-5.5 6.5-5.5s6.5 2.3 6.5 5.5" />
        <path d="M16 5.3a3 3 0 0 1 0 5.4M17.5 14.7c2.3.6 4 2.4 4 5.3" />
      </svg>
    ),
  },
  {
    title: "FitFuel",
    body: "Filter by price, protein, calories and diet, or describe what you want in plain language. Results are ranked by protein per rupee with estimate data labelled.",
    note: "Plain-language search with rule-based fallback",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 17 9 12l3.5 3.5L20 8" />
        <path d="M15 8h5v5" />
      </svg>
    ),
  },
  {
    title: "Cart & simulated orders",
    body: "A single-kitchen cart with itemised totals, then simulated ordering and order tracking so the demo needs no payment gateway.",
    note: "Payment and delivery are simulated",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 4h2l2.4 10.2a2 2 0 0 0 2 1.5h7.4a2 2 0 0 0 1.9-1.4L21 8H6" />
        <circle cx="10" cy="20" r="1.4" />
        <circle cx="17" cy="20" r="1.4" />
      </svg>
    ),
  },
  {
    title: "AI that explains, never decides",
    body: "Gemini can summarise reviews, explain a recommendation and turn free-text search into filters. Prices, discounts, refunds, eligibility and safety stay in deterministic engines.",
    note: "Rule-based fallback works without an API key",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
      </svg>
    ),
  },
];

const STEPS = [
  {
    title: "Pick your campus",
    body: "Choose from the seeded demo campuses and enter right away as that campus's demo student - no signup or codes.",
  },
  {
    title: "Start with a demo profile",
    body: "Your demo student already has a diet, monthly budget and protein goal. Adjust them any time from More.",
  },
  {
    title: "Eat well, spend less",
    body: "Plan mess meals, join campus drops, search FitFuel and order from campus kitchens — all on seeded demo data.",
  },
];

interface DemoDish {
  name: string;
  image: string;
  pricePaise: number;
  calories: number;
  proteinG: number | null;
  source: "provider" | "estimate";
}

// Seeded values from backend/app/seed.py (MEAL_POOL + MEAL_IMAGES).
const DEMO_DISHES: DemoDish[] = [
  {
    name: "Dal Tadka Thali",
    image: "/food/meal-04.jpg",
    pricePaise: 9000,
    calories: 600,
    proteinG: 22,
    source: "provider",
  },
  {
    name: "Paneer Makhani Feast",
    image: "/food/meal-06.jpg",
    pricePaise: 22000,
    calories: 780,
    proteinG: 12,
    source: "provider",
  },
  {
    name: "Soya Keema Pav",
    image: "/food/meal-11.jpg",
    pricePaise: 7500,
    calories: 450,
    proteinG: 28,
    source: "provider",
  },
  {
    name: "Grilled Corn Cup",
    image: "/food/meal-10.jpg",
    pricePaise: 5000,
    calories: 180,
    proteinG: null,
    source: "estimate",
  },
];

// Seeded provider names from backend/app/seed.py (PROVIDERS).
const DEMO_KITCHENS = [
  "Maa Ka Tiffin Co.",
  "Annapurna Mess & Tiffin",
  "Spice Route Cloud Kitchen",
  "Tandoor Tales Cloud Kitchen",
  "Wok & Roll Express",
  "Chaat Chowk Corner",
  "South Star Dosa House",
  "ProteinPot Kitchen",
  "Deccan Dabba Co.",
  "Pune Platter Cloud Kitchen",
  "Delhi Diner Express",
  "Yamuna Bowl Kitchen",
];

function scrollLinkClass() {
  return "inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-medium text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text";
}

export default function LandingPage() {
  const { student } = useSession();
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 26, restDelta: 0.001 });
  const appHref = student ? "/home" : "/onboarding";
  const primaryLabel = student ? "Open app" : "Start the demo";

  return (
    <div className="min-h-screen overflow-x-clip bg-bg text-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-ink"
      >
        Skip to content
      </a>

      {!reduce && (
        <motion.div
          aria-hidden="true"
          style={{ scaleX: progress }}
          className="fixed inset-x-0 top-0 z-40 h-0.5 origin-left bg-primary"
        />
      )}

      <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 md:px-6 lg:px-8">
          <Link
            to="/"
            aria-label="CampusBite home"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-input"
          >
            <span className="font-display text-xl font-semibold tracking-tight text-text">
              CampusBite
            </span>
            <span aria-hidden="true" className="mt-1 inline-block h-2 w-2 rounded-full bg-primary" />
          </Link>

          <nav aria-label="Landing sections" className="hidden items-center gap-1 md:flex">
            <a href="#features" className={scrollLinkClass()}>
              Features
            </a>
            <a href="#how-it-works" className={scrollLinkClass()}>
              How it works
            </a>
            <a href="#kitchens" className={scrollLinkClass()}>
              Kitchens
            </a>
          </nav>

          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <LinkButton to={appHref} size="sm" className="hidden sm:inline-flex">
              {primaryLabel}
            </LinkButton>
            <LinkButton to={appHref} size="sm" className="sm:hidden">
              {student ? "Open" : "Start"}
            </LinkButton>
          </div>
        </div>
      </header>

      <main id="main-content">
        {/* Hero */}
        <section className="relative isolate overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-24 -top-24 -z-10 h-72 w-72 rounded-full bg-primary/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 top-40 -z-10 h-80 w-80 rounded-full bg-warning/15 blur-3xl"
          />

          <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-4 pb-12 pt-10 md:px-6 md:pb-16 md:pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12 lg:px-8 lg:pb-20 lg:pt-20">
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 16 }}
              animate={reduce ? undefined : { opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE_OUT }}
              className="max-w-2xl"
            >
              <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted shadow-soft">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary" />
                A student food concept for the Swiggy Food for Thought challenge
              </p>
              <h1 className="mt-5 text-balance font-display text-[40px] font-semibold leading-[1.05] tracking-tight text-text sm:text-5xl lg:text-6xl">
                Good food,{" "}
                <span className="relative inline-block text-primary">
                  student budget.
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 220 12"
                    preserveAspectRatio="none"
                    className="absolute -bottom-1.5 left-0 h-2.5 w-full text-primary/45"
                  >
                    <path
                      d="M3 8c38-5 80-6 112-3 34 3 68 2 102-2"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </h1>
              <p className="mt-6 text-pretty text-base leading-relaxed text-muted sm:text-lg">
                CampusBite brings your campus kitchens, a skip-friendly virtual mess, group
                campus drops and protein-first FitFuel into one student-first app.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <LinkButton to={appHref} size="lg">
                  {primaryLabel}
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14" />
                    <path d="m12 5 7 7-7 7" />
                  </svg>
                </LinkButton>
                <a
                  href="#how-it-works"
                  className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full border border-border bg-surface px-6 text-base font-medium text-text transition-colors duration-150 hover:bg-surface-2"
                >
                  See how it works
                </a>
              </div>

              <p className="mt-5 text-xs leading-relaxed text-muted">
                Runs with no API key and no internet-backed AI: every AI feature falls back to
                deterministic rules.
              </p>
            </motion.div>

            <motion.div
              initial={reduce ? false : { opacity: 0, scale: 0.97 }}
              animate={reduce ? undefined : { opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, ease: EASE_OUT, delay: 0.1 }}
              className="relative"
            >
              <div className="relative h-[340px] overflow-hidden rounded-[28px] border border-border bg-gradient-to-br from-surface via-surface to-surface-2 shadow-soft sm:h-[420px] lg:h-[500px]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgb(var(--cb-primary-rgb)/0.16),transparent_62%)]"
                />
                <Hero3D />

                <motion.div
                  animate={reduce ? undefined : { y: [0, -8, 0] }}
                  transition={reduce ? undefined : { duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute left-3 top-4 w-[210px] rounded-card border border-border bg-surface/95 p-3 shadow-soft backdrop-blur sm:left-5 sm:top-6"
                >
                  <div className="flex items-center gap-3">
                    <FoodImage
                      src="/food/meal-04.jpg"
                      alt="Dal Tadka Thali"
                      className="h-12 w-12 shrink-0 rounded-input"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-text">Dal Tadka Thali</p>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                        <PriceTag paise={9000} size="sm" />
                        <span className="inline-flex items-center gap-1">
                          <DietDot diet="veg" size="sm" />
                          Veg
                        </span>
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-muted">
                    600 kcal · 22 g protein · Provider data
                  </p>
                </motion.div>

                <motion.div
                  animate={reduce ? undefined : { y: [0, 7, 0] }}
                  transition={reduce ? undefined : { duration: 6.5, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute bottom-4 right-3 flex flex-wrap items-center justify-end gap-2 sm:bottom-6 sm:right-5"
                >
                  <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/95 px-3 py-2 text-xs font-medium text-text shadow-soft backdrop-blur">
                    <SimulatedBadge />
                    Ordering &amp; delivery
                  </span>
                </motion.div>
              </div>
            </motion.div>
          </div>

          {/* Seeded facts strip */}
          <div className="mx-auto w-full max-w-7xl px-4 pb-12 md:px-6 lg:px-8 lg:pb-16">
            <dl className="grid grid-cols-3 gap-3 rounded-card border border-border bg-surface p-4 shadow-soft sm:gap-6 sm:p-6">
              {[
                { value: "3", label: "demo campuses" },
                { value: "12", label: "seeded campus kitchens" },
                { value: "20", label: "seeded dishes with source-labelled nutrition" },
              ].map((fact) => (
                <div key={fact.label} className="min-w-0">
                  <dt className="sr-only">{fact.label}</dt>
                  <dd className="font-display text-2xl font-semibold text-text sm:text-3xl">
                    {fact.value}
                  </dd>
                  <dd className="mt-0.5 text-xs leading-snug text-muted sm:text-sm">{fact.label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 border-t border-border bg-surface-2/40">
          <div className="mx-auto w-full max-w-7xl px-4 py-14 md:px-6 lg:px-8 lg:py-20">
            <Reveal className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                What&apos;s inside
              </p>
              <h2 className="mt-2 text-balance text-[30px] font-semibold leading-tight text-text sm:text-4xl">
                One app for mess, snacks and late-night plans.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-muted">
                Every verdict that touches money, eligibility or safety comes from deterministic
                engines. AI stays helpful, visible and optional.
              </p>
            </Reveal>

            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature, index) => (
                <Reveal key={feature.title} delay={Math.min(index * 0.05, 0.2)} className="h-full">
                  <Card
                    raised
                    className="flex h-full flex-col gap-3 transition-all duration-200 hover:-translate-y-1 hover:border-primary/50"
                  >
                    <div className="flex items-center gap-3">
                      <FeatureIcon>{feature.icon}</FeatureIcon>
                      <h3 className="text-lg font-semibold leading-snug text-text">
                        {feature.title}
                      </h3>
                    </div>
                    <p className="text-sm leading-relaxed text-muted">{feature.body}</p>
                    {feature.note && (
                      <p className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs font-medium text-text">
                        {feature.title === "Cart & simulated orders" && <SimulatedBadge />}
                        {feature.note}
                      </p>
                    )}
                  </Card>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-20 border-t border-border">
          <div className="mx-auto w-full max-w-7xl px-4 py-14 md:px-6 lg:px-8 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14">
              <Reveal>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                  How it works
                </p>
                <h2 className="mt-2 text-balance text-[30px] font-semibold leading-tight text-text sm:text-4xl">
                  From campus pick to your first campus meal.
                </h2>
                <p className="mt-4 text-base leading-relaxed text-muted">
                  The demo runs end to end on seeded data. Pick a campus and explore every flow
                  as its demo student — no signup, codes or payment needed.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <SimulatedBadge />
                  <span>Payments, ordering and delivery are simulated.</span>
                </div>
                <div className="mt-6">
                  <LinkButton to="/onboarding" size="md">
                    {student ? "Switch demo student" : "Open the demo"}
                  </LinkButton>
                </div>
              </Reveal>

              <ol className="space-y-4">
                {STEPS.map((step, index) => (
                  <Reveal key={step.title} delay={index * 0.08}>
                    <li className="flex gap-4 rounded-card border border-border bg-surface p-5 shadow-soft">
                      <span
                        aria-hidden="true"
                        className="num flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 font-display text-lg font-semibold text-primary"
                      >
                        {index + 1}
                      </span>
                      <div>
                        <h3 className="text-lg font-semibold leading-snug text-text">
                          {step.title}
                        </h3>
                        <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.body}</p>
                      </div>
                    </li>
                  </Reveal>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Kitchens and dish showcase */}
        <section id="kitchens" className="scroll-mt-20 border-t border-border bg-surface-2/40">
          <div className="mx-auto w-full max-w-7xl px-4 py-14 md:px-6 lg:px-8 lg:py-20">
            <Reveal className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                From the seeded demo menu
              </p>
              <h2 className="mt-2 text-balance text-[30px] font-semibold leading-tight text-text sm:text-4xl">
                Campus kitchens, honest plates.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-muted">
                Sample dishes from the seed data, shown with the same prices and nutrition
                source labels as the app. Missing protein stays unlisted instead of guessed.
              </p>
            </Reveal>

            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {DEMO_DISHES.map((dish, index) => (
                <Reveal key={dish.name} delay={Math.min(index * 0.06, 0.18)} className="h-full">
                  <article className="group flex h-full flex-col overflow-hidden rounded-card border border-border bg-surface transition-all duration-200 hover:-translate-y-1 hover:border-primary/50 hover:shadow-soft">
                    <div className="h-40 w-full overflow-hidden bg-surface-2">
                      <FoodImage
                        src={dish.image}
                        alt={dish.name}
                        monogram={dish.name.charAt(0)}
                        sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                        className="h-full w-full"
                        imgClassName="group-hover:scale-105"
                      />
                    </div>
                    <div className="flex flex-1 flex-col gap-2 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold leading-snug text-text">
                          {dish.name}
                        </h3>
                        <PriceTag paise={dish.pricePaise} size="sm" className="shrink-0" />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                        <span className="inline-flex items-center gap-1.5">
                          <DietDot diet="veg" size="sm" />
                          <span className="text-text">Veg</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="num">{dish.calories} kcal</span>
                        <span aria-hidden="true">·</span>
                        <span className="num">
                          {dish.proteinG === null
                            ? "Protein not provided"
                            : `${dish.proteinG} g protein`}
                        </span>
                      </div>
                      <p className="mt-auto pt-1 text-[11px] font-medium uppercase tracking-wide text-muted">
                        {dish.source === "provider" ? "Provider data" : "Estimated"}
                      </p>
                    </div>
                  </article>
                </Reveal>
              ))}
            </div>

            <Reveal className="mt-10">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Seeded campus kitchens
              </p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {DEMO_KITCHENS.map((kitchen) => (
                  <li key={kitchen}>
                    <Chip>{kitchen}</Chip>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>

        {/* Final CTA */}
        <section className="border-t border-border">
          <div className="mx-auto w-full max-w-7xl px-4 py-14 md:px-6 lg:px-8 lg:py-16">
            <Reveal>
              <div className="relative overflow-hidden rounded-[28px] border border-primary/25 bg-gradient-to-br from-primary/15 via-surface to-surface-2 p-6 shadow-soft sm:p-10">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-primary/20 blur-3xl"
                />
                <div className="relative max-w-2xl">
                  <h2 className="text-balance text-[28px] font-semibold leading-tight text-text sm:text-4xl">
                    See CampusBite from a student&apos;s side.
                  </h2>
                  <p className="mt-3 text-base leading-relaxed text-muted">
                    Pick a campus and jump into the seeded demo home, or open the app directly
                    if you already have a session.
                  </p>
                  <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <LinkButton to={appHref} size="lg">
                      {primaryLabel}
                    </LinkButton>
                    <LinkButton to="/onboarding" size="lg" variant="secondary">
                      {student ? "Switch demo student" : "Choose campus"}
                    </LinkButton>
                  </div>
                  <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <SimulatedBadge />
                    Ordering, payments and delivery are simulated. No real account is created.
                  </p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-surface/60">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-6 md:flex-row md:items-center md:justify-between md:px-6 lg:px-8">
          <Link
            to="/"
            aria-label="CampusBite home"
            className="inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-input"
          >
            <span className="font-display text-lg font-semibold tracking-tight text-text">
              CampusBite
            </span>
            <span aria-hidden="true" className="mt-1 inline-block h-1.5 w-1.5 rounded-full bg-primary" />
          </Link>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-1 gap-y-0">
            <a href="#features" className={scrollLinkClass()}>
              Features
            </a>
            <a href="#how-it-works" className={scrollLinkClass()}>
              How it works
            </a>
            <a href="#kitchens" className={scrollLinkClass()}>
              Kitchens
            </a>
          </nav>
        </div>
        <div className="mx-auto w-full max-w-7xl px-4 pb-6 md:px-6 lg:px-8">
          <p className="border-t border-border pt-4 text-center text-xs leading-relaxed text-muted">
            {DISCLAIMER}
          </p>
        </div>
      </footer>
    </div>
  );
}
