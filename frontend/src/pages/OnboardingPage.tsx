import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ErrorState } from "../components/ErrorState";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, MapPinIcon } from "../components/Icons";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import { api, type Campus } from "../lib/api";
import { cx } from "../lib/cx";
import { describeError, errorCode } from "../lib/errors";
import { useSession } from "../lib/session";

/**
 * Seeded demo students (backend/app/seed.py). Signing in with one of these
 * replaces the old email-verification step: the visitor just picks a campus.
 */
const DEMO_ACCESS: Record<number, { email: string; name: string }> = {
  1: { email: "aarav@dronacharya.edu.example", name: "Aarav Sharma" },
  2: { email: "meera@dit.edu.example", name: "Meera Nair" },
  3: { email: "isha@sampleuni.edu.example", name: "Isha Kapoor" },
};

function CampusOption({
  campus,
  selected,
  onSelect,
}: {
  campus: Campus;
  selected: boolean;
  onSelect: () => void;
}) {
  const demo = DEMO_ACCESS[campus.id];
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cx(
        "flex w-full items-start gap-3 rounded-card border p-4 text-left transition-colors duration-150",
        selected
          ? "border-primary bg-primary/5 shadow-soft"
          : "border-border bg-surface hover:bg-surface-2",
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
          selected
            ? "border-primary bg-primary text-primary-ink"
            : "border-border bg-surface text-transparent",
        )}
      >
        <CheckIcon className="h-3 w-3" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg font-semibold leading-snug text-text">
          {campus.name}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1">
            <MapPinIcon className="h-3.5 w-3.5" />
            {campus.city}
          </span>
          {demo && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-text">Demo student: {demo.name}</span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}

/**
 * Demo access: pick a seeded campus and enter as its demo student. There is no
 * signup, email field or verification code — the backend session is created
 * transparently for the seeded profile.
 */
export default function OnboardingPage() {
  const { student: sessionStudent, signIn } = useSession();
  const navigate = useNavigate();

  const [campusId, setCampusId] = useState<number | null>(null);
  const [campusError, setCampusError] = useState<string | null>(null);
  const [enterError, setEnterError] = useState<string | null>(null);
  const [entering, setEntering] = useState(false);

  const campusQuery = useQuery({
    queryKey: ["campuses"],
    queryFn: ({ signal }) => api.getCampuses(signal),
    staleTime: 5 * 60_000,
  });
  const campuses = useMemo(() => campusQuery.data ?? [], [campusQuery.data]);
  const selectedCampus = campuses.find((campus) => campus.id === campusId) ?? null;

  // Preselect the first seeded campus so entering the demo is a single click.
  useEffect(() => {
    if (campusId === null && campuses.length > 0) {
      setCampusId(campuses[0].id);
    }
  }, [campuses, campusId]);

  if (sessionStudent) {
    return <Navigate to="/home" replace />;
  }

  function selectCampus(id: number) {
    setCampusId(id);
    setCampusError(null);
    setEnterError(null);
  }

  async function handleEnter() {
    if (entering) return;
    if (campusId === null) {
      setCampusError("Pick your campus to continue.");
      return;
    }
    const demo = DEMO_ACCESS[campusId];
    if (!demo) {
      setEnterError("This campus doesn't have a demo student yet. Pick another campus.");
      return;
    }

    setCampusError(null);
    setEnterError(null);
    setEntering(true);
    try {
      const result = await api.verifyEmail({ campus_id: campusId, email: demo.email });
      if (!result.student || !result.token) {
        throw new Error("The demo profile for this campus is missing.");
      }
      signIn(result.student, result.token);
      navigate("/home", { replace: true });
    } catch (error) {
      setEnterError(
        describeError(error, "We couldn't open the demo for this campus. Please try again."),
      );
    } finally {
      setEntering(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      <Link
        to="/"
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-2 text-sm font-medium text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text"
      >
        <ArrowLeftIcon />
        Back to landing
      </Link>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,430px)] lg:items-start lg:gap-10">
        <div className="space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              Demo access
            </p>
            <h1 className="mt-2 text-balance font-display text-[32px] font-semibold leading-tight text-text sm:text-4xl">
              Pick your campus. Start eating well.
            </h1>
            <p className="mt-3 text-base leading-relaxed text-muted">
              No signup or verification codes. Choose a campus and explore CampusBite with its
              seeded demo student right away.
            </p>
          </div>

          <ul className="space-y-2.5">
            {[
              {
                title: "Campus-aware menus",
                body: "Kitchens, tiffin plans and campus drops follow the campus you pick.",
              },
              {
                title: "A profile already set up",
                body: "Your demo student has a diet, monthly budget and protein goal. Adjust them any time from More → Edit preferences.",
              },
              {
                title: "Works without an API key",
                body: "Every AI feature falls back to deterministic rules, so the demo runs offline.",
              },
            ].map((item) => (
              <li
                key={item.title}
                className="flex gap-3 rounded-card border border-border bg-surface p-4"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
                >
                  <CheckIcon className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-text">{item.title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted">{item.body}</p>
                </div>
              </li>
            ))}
          </ul>

          <p className="flex flex-wrap items-center gap-2 text-xs leading-relaxed text-muted">
            <SimulatedBadge />
            No real account is created. Ordering, payments and delivery are simulated.
          </p>
        </div>

        <Card raised className="w-full space-y-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-text">Choose a campus</h2>
            <p className="mt-0.5 text-sm text-muted">3 seeded demo campuses</p>
          </div>

          {campusQuery.isPending ? (
            <div className="space-y-2.5" aria-busy="true" aria-label="Loading campuses">
              {[0, 1, 2].map((key) => (
                <div
                  key={key}
                  className="flex items-start gap-3 rounded-card border border-border p-4"
                >
                  <Skeleton className="h-5 w-5" rounded="full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : campusQuery.isError ? (
            <ErrorState
              title="Couldn't load campuses"
              message={describeError(campusQuery.error)}
              code={errorCode(campusQuery.error)}
              onRetry={() => void campusQuery.refetch()}
            />
          ) : (
            <>
              <div role="group" aria-label="Campuses" className="space-y-2.5">
                {campuses.map((campus) => (
                  <CampusOption
                    key={campus.id}
                    campus={campus}
                    selected={campusId === campus.id}
                    onSelect={() => selectCampus(campus.id)}
                  />
                ))}
              </div>

              {campusError && (
                <p role="alert" className="text-sm text-danger">
                  {campusError}
                </p>
              )}

              {enterError && (
                <p
                  role="alert"
                  className="rounded-input border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-text"
                >
                  {enterError}
                </p>
              )}

              <Button
                fullWidth
                loading={entering}
                onClick={() => void handleEnter()}
                disabled={campusQuery.isPending || campusId === null}
              >
                Open CampusBite
                {!entering && <ArrowRightIcon />}
              </Button>

              {selectedCampus && (
                <p className="text-center text-xs leading-relaxed text-muted">
                  Entering {selectedCampus.name} as its demo student.
                </p>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
