import { Link, useParams } from "react-router-dom";

import { Card } from "../components/Card";
import { ThemeToggle } from "../components/ThemeToggle";

interface StubPageProps {
  eyebrow: string;
  title: string;
  description: string;
  phase: string;
}

/** Temporary placeholder for a page in the Phase 4 inventory. No mock data. */
function StubPage({ eyebrow, title, description, phase }: StubPageProps) {
  return (
    <section className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{eyebrow}</p>
        <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight text-text">
          {title}
        </h1>
      </div>
      <Card raised>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-text">Screen stub</p>
          <span className="rounded-full border border-border bg-surface-2 px-2.5 py-1 text-xs font-medium text-text">
            {phase}
          </span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
      </Card>
    </section>
  );
}

export function HomePage() {
  return (
    <StubPage
      eyebrow="CampusBite"
      title="Home"
      description="Campus-specific recommended meals, wallet credit and today's mess meals will be built here using the deterministic ranking endpoint."
      phase="Phase 5.1"
    />
  );
}

export function OnboardingPage() {
  return (
    <section className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Get started</p>
        <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight text-text">
          Onboarding
        </h1>
      </div>
      <Card raised>
        <p className="text-sm font-medium text-text">Three steps · Phase 5.1</p>
        <ol className="mt-3 space-y-2 text-sm text-muted">
          <li>
            <span className="font-medium text-text">1. Pick your campus</span> from the seeded list.
          </li>
          <li>
            <span className="font-medium text-text">2. Verify your college email</span> — simulated;
            other domains are rejected with a clear message.
          </li>
          <li>
            <span className="font-medium text-text">3. Set diet, budget and protein goal</span> to
            personalise your campus experience.
          </li>
        </ol>
      </Card>
    </section>
  );
}

export function DiscoverPage() {
  return (
    <StubPage
      eyebrow="Campus-aware"
      title="Discover"
      description="Providers serving your campus with Bayesian ratings, review counts, price ranges, diet tags and distance, plus filters for diet, max price and min protein."
      phase="Phase 5.1"
    />
  );
}

export function ProviderDetailPage() {
  const { providerId } = useParams();
  return (
    <StubPage
      eyebrow={`Provider #${providerId ?? "—"}`}
      title="Provider detail"
      description="Meal list with diet tags and nutrition source labels, verified student reviews (published only), rating badge and an AI-written summary with a deterministic fallback."
      phase="Phase 5.4"
    />
  );
}

export function PlanBuilderPage() {
  return (
    <StubPage
      eyebrow="Virtual Mess"
      title="Plan builder"
      description="Choose a provider and meal per slot, weekdays, start date and a 1-week or 4-week term. The live quote comes from POST /subscriptions/quote with a gross, discount and net breakdown."
      phase="Phase 5.2"
    />
  );
}

export function MyMessPage() {
  return (
    <StubPage
      eyebrow="Virtual Mess"
      title="My Mess"
      description="Your mess calendar with scheduled, skipped, paused and delivered meals, wallet credit, and skip or pause confirmations that state the exact credit consequence before you confirm."
      phase="Phase 5.2"
    />
  );
}

export function DropsPage() {
  return (
    <StubPage
      eyebrow="Campus Drops"
      title="Drops"
      description="Open and past group drops at your campus pickup points with live participant counts and discount tiers."
      phase="Phase 5.3"
    />
  );
}

export function DropDetailPage() {
  const { dropId } = useParams();
  return (
    <StubPage
      eyebrow={`Drop #${dropId ?? "—"}`}
      title="Drop detail"
      description="Tier progress, participants, join flow with item selection, and a client-side QR collection pass with a Simulated badge on delivery status."
      phase="Phase 5.3"
    />
  );
}

export function ReviewComposerPage() {
  return (
    <StubPage
      eyebrow="Campus Food Pulse"
      title="Review composer"
      description="Rate a delivered meal on taste, portion and value (1–5) with optional text. The eligibility engine decides who can review, and safety-flagged reviews go to the moderation channel instead of being published."
      phase="Phase 5.4"
    />
  );
}

export function FitFuelPage() {
  return (
    <StubPage
      eyebrow="Protein per rupee"
      title="FitFuel"
      description="Filter by calories, protein, price and diet, and rank meals by protein-per-rupee with a source label on every nutrition number."
      phase="Phase 5.5"
    />
  );
}

export function OpsPage() {
  return (
    <StubPage
      eyebrow="Read-only dashboard"
      title="Ops overview"
      description="Orders per day, subscription utilisation, skip rate, average rating per provider, drop fill rate and the food-safety moderation queue."
      phase="Phase 7"
    />
  );
}

const MORE_LINKS = [
  { to: "/fitfuel", label: "FitFuel", note: "Protein-per-rupee discovery" },
  { to: "/reviews/new", label: "Write a review", note: "Campus Food Pulse" },
  { to: "/ops", label: "Ops dashboard", note: "Read-only pilot metrics" },
  { to: "/styleguide", label: "Styleguide", note: "Temporary component review page" },
];

export function MorePage() {
  return (
    <section className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">CampusBite</p>
        <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight text-text">More</h1>
      </div>

      <Card className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-text">Appearance</p>
          <p className="text-xs text-muted">Follows your device, or pick light or dark.</p>
        </div>
        <ThemeToggle showLabel />
      </Card>

      <nav aria-label="More pages" className="space-y-2">
        {MORE_LINKS.map((link) => (
          <Link
            key={link.to}
            to={link.to}
            className="flex min-h-[56px] items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3 transition-colors duration-150 hover:bg-surface-2"
          >
            <span>
              <span className="block text-sm font-medium text-text">{link.label}</span>
              <span className="block text-xs text-muted">{link.note}</span>
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4 shrink-0 text-muted"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
          </Link>
        ))}
      </nav>
    </section>
  );
}

export function NotFoundPage() {
  return (
    <section className="space-y-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">404</p>
      <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
        This page doesn&apos;t exist
      </h1>
      <p className="text-sm leading-relaxed text-muted">
        The link may be mistyped or the page has moved.
      </p>
      <Link
        to="/"
        className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-base font-medium text-primary-ink"
      >
        Back to Home
      </Link>
    </section>
  );
}
