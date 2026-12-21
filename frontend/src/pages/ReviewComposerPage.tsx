import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { ArrowLeftIcon, CheckIcon } from "../components/Icons";
import { LinkButton } from "../components/LinkButton";
import { RatingInput } from "../components/RatingInput";
import { Skeleton } from "../components/Skeleton";
import {
  api,
  type ReviewCandidate,
  type ReviewCreated,
  type ReviewCreateRequest,
} from "../lib/api";
import { cx } from "../lib/cx";
import { describeError, errorCode } from "../lib/errors";
import { formatIstDateTime } from "../lib/format";
import { useSession } from "../lib/session";

type Outcome =
  | { kind: "published"; result: ReviewCreated; candidate: ReviewCandidate }
  | { kind: "held"; result: ReviewCreated; candidate: ReviewCandidate }
  | { kind: "refused"; code: string; message: string; candidate: ReviewCandidate };

interface FieldErrors {
  meal?: string;
  taste?: string;
  portion?: string;
  value?: string;
}

function DismissButton({ onDismiss }: { onDismiss: () => void }) {
  return (
    <button
      type="button"
      onClick={onDismiss}
      aria-label="Dismiss message"
      className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="m6 6 12 12M18 6 6 18" />
      </svg>
    </button>
  );
}

function CandidateStatus({
  candidate,
  windowHours,
}: {
  candidate: ReviewCandidate;
  windowHours: number;
}) {
  let label = `Outside ${windowHours}-hour window`;
  let dot = "bg-warning";
  if (candidate.eligible) {
    label = "Eligible to review";
    dot = "bg-success";
  } else if (candidate.already_reviewed) {
    label =
      candidate.review_status === "held_for_safety"
        ? "Held for safety review"
        : "Already reviewed";
    dot = "bg-muted";
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-text">
      <span aria-hidden="true" className={cx("h-1.5 w-1.5 rounded-full", dot)} />
      {label}
    </span>
  );
}

function OutcomePanel({
  outcome,
  onDismiss,
}: {
  outcome: Outcome;
  onDismiss: () => void;
}) {
  if (outcome.kind === "published") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-card border border-success/40 bg-success/5 p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success/15 text-success"
            >
              <CheckIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="font-display text-xl font-semibold leading-snug text-text">
                Review published
              </h2>
              <p className="text-sm leading-relaxed text-text">{outcome.result.message}</p>
              <p className="text-xs text-muted">
                {outcome.candidate.meal_name} · {outcome.candidate.provider_name}
              </p>
              <Link
                to={`/providers/${outcome.candidate.provider_id}#reviews`}
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-text underline decoration-border underline-offset-2 hover:decoration-text"
              >
                See it on {outcome.candidate.provider_name}&apos;s page
              </Link>
            </div>
          </div>
          <DismissButton onDismiss={onDismiss} />
        </div>
      </div>
    );
  }

  if (outcome.kind === "held") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-card border border-warning/50 bg-warning/5 p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 3 4.5 6v5.5c0 4.4 3.1 7.6 7.5 9.5 4.4-1.9 7.5-5.1 7.5-9.5V6L12 3Z" />
                <path d="M12 8v4M12 15.5h.01" />
              </svg>
            </span>
            <div className="min-w-0 space-y-1.5">
              <h2 className="font-display text-xl font-semibold leading-snug text-text">
                Sent to the food-safety reporting channel
              </h2>
              <p className="text-sm leading-relaxed text-text">
                Your review is held for safety review and will not be shown publicly. It
                does not appear on {outcome.candidate.provider_name}&apos;s page or count
                toward its rating.
              </p>
              <p className="text-xs leading-relaxed text-muted">
                {outcome.candidate.meal_name} · Review #{outcome.result.review_id} ·{" "}
                {outcome.result.needs_report
                  ? "A food-safety report was created for the moderation queue."
                  : outcome.result.message}
              </p>
            </div>
          </div>
          <DismissButton onDismiss={onDismiss} />
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="rounded-card border border-danger/40 bg-danger/5 p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-danger/15 text-danger"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 9v4M12 17h.01" />
              <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
            </svg>
          </span>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-semibold leading-snug text-text">
                Review refused — not eligible
              </h2>
              <span className="num inline-flex rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-text">
                {outcome.code}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-text">{outcome.message}</p>
            <p className="text-xs leading-relaxed text-muted">
              {outcome.candidate.meal_name} · {outcome.candidate.provider_name} ·
              Delivered {formatIstDateTime(outcome.candidate.delivered_at)}
            </p>
          </div>
        </div>
        <DismissButton onDismiss={onDismiss} />
      </div>
    </div>
  );
}

function ComposerSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading your meals" aria-busy="true">
      <div className="rounded-card border border-border bg-surface p-4">
        <Skeleton className="h-5 w-48" />
        <div className="mt-4 space-y-2">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-16 w-full" rounded="card" />
          ))}
        </div>
      </div>
      <div className="rounded-card border border-border bg-surface p-4">
        <Skeleton className="h-5 w-40" />
        <div className="mt-4 space-y-4">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-12 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

function SignedOutGate() {
  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Campus Food Pulse
        </p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          Rate a meal
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          Verified students can review a delivered meal on taste, portion and value.
        </p>
      </header>
      <EmptyState
        title="Verify your college email first"
        description="Only campus-verified students with a delivered order can post a verified review."
        action={<LinkButton to="/onboarding">Start onboarding</LinkButton>}
      />
    </section>
  );
}

function Composer() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const providerParam = Number(searchParams.get("provider"));
  const providerFilter =
    Number.isInteger(providerParam) && providerParam > 0 ? providerParam : null;
  const [showAllProviders, setShowAllProviders] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [taste, setTaste] = useState(0);
  const [portion, setPortion] = useState(0);
  const [value, setValue] = useState(0);
  const [text, setText] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const outcomeRef = useRef<HTMLDivElement>(null);

  const candidatesQuery = useQuery({
    queryKey: ["review", "candidates"],
    queryFn: ({ signal }) => api.getReviewCandidates(signal),
  });

  const candidates = candidatesQuery.data?.candidates ?? [];
  const windowHours = candidatesQuery.data?.review_window_hours ?? 72;
  const filteredCandidates =
    providerFilter !== null && !showAllProviders
      ? candidates.filter((candidate) => candidate.provider_id === providerFilter)
      : candidates;
  const filteredProviderName =
    providerFilter !== null
      ? (candidates.find((candidate) => candidate.provider_id === providerFilter)
          ?.provider_name ?? null)
      : null;

  useEffect(() => {
    const all = candidatesQuery.data?.candidates ?? [];
    const visible =
      providerFilter !== null && !showAllProviders
        ? all.filter((candidate) => candidate.provider_id === providerFilter)
        : all;
    if (
      selectedId !== null &&
      visible.some((candidate) => candidate.order_item_id === selectedId)
    ) {
      return;
    }
    const firstEligible = visible.find((candidate) => candidate.eligible);
    setSelectedId(firstEligible ? firstEligible.order_item_id : null);
  }, [candidatesQuery.data, selectedId, providerFilter, showAllProviders]);

  useEffect(() => {
    if (outcome) outcomeRef.current?.scrollIntoView({ block: "nearest" });
  }, [outcome]);

  const mutation = useMutation({
    mutationFn: ({
      payload,
    }: {
      payload: ReviewCreateRequest;
      candidate: ReviewCandidate;
    }) => api.createReview(payload),
    onSuccess: (result, { candidate }) => {
      setOutcome(
        result.published
          ? { kind: "published", result, candidate }
          : { kind: "held", result, candidate },
      );
      setSubmitError(null);
      setFieldErrors({});
      setSelectedId(null);
      setTaste(0);
      setPortion(0);
      setValue(0);
      setText("");
      void queryClient.invalidateQueries({ queryKey: ["review", "candidates"] });
      void queryClient.invalidateQueries({ queryKey: ["reviews"] });
      void queryClient.invalidateQueries({ queryKey: ["provider", candidate.provider_id] });
      void queryClient.invalidateQueries({ queryKey: ["providers"] });
    },
    onError: (error, { candidate }) => {
      if (errorCode(error) === "REVIEW_NOT_ELIGIBLE") {
        setOutcome({
          kind: "refused",
          code: "REVIEW_NOT_ELIGIBLE",
          message: describeError(error),
          candidate,
        });
        setSubmitError(null);
        void queryClient.invalidateQueries({ queryKey: ["review", "candidates"] });
        return;
      }
      setOutcome(null);
      setSubmitError(
        [errorCode(error), describeError(error)].filter(Boolean).join(": "),
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected =
      candidates.find((candidate) => candidate.order_item_id === selectedId) ?? null;
    const nextErrors: FieldErrors = {};
    if (!selected) nextErrors.meal = "Choose the delivered meal you want to review.";
    if (taste < 1) nextErrors.taste = "Rate the taste from 1 to 5.";
    if (portion < 1) nextErrors.portion = "Rate the portion from 1 to 5.";
    if (value < 1) nextErrors.value = "Rate the value from 1 to 5.";
    setFieldErrors(nextErrors);
    setSubmitError(null);
    if (!selected || Object.keys(nextErrors).length > 0) return;
    setOutcome(null);
    mutation.mutate({
      candidate: selected,
      payload: {
        order_item_id: selected.order_item_id,
        taste,
        portion,
        value,
        text: text.trim() ? text.trim() : null,
      },
    });
  }

  return (
    <section className="space-y-5">
      <Link
        to="/more"
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full pr-3 text-sm font-medium text-muted transition-colors duration-150 hover:text-text"
      >
        <ArrowLeftIcon />
        More
      </Link>

      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Campus Food Pulse
        </p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          Rate a meal
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted">
          Verified reviews come only from delivered orders. Rate taste, portion and
          value, then add a note if you want.
        </p>
      </header>

      {candidatesQuery.isPending ? (
        <ComposerSkeleton />
      ) : candidatesQuery.isError ? (
        <ErrorState
          title="Couldn't load your delivered meals"
          message={describeError(candidatesQuery.error)}
          code={errorCode(candidatesQuery.error)}
          onRetry={() => void candidatesQuery.refetch()}
        />
      ) : candidates.length === 0 ? (
        <EmptyState
          title="No delivered meals to review yet"
          description="Once a subscription meal or group-drop order is delivered, it appears here so you can review it within the eligibility window."
          action={
            <LinkButton to="/discover" variant="secondary" size="sm">
              Discover kitchens
            </LinkButton>
          }
        />
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Card raised className="space-y-4">
            <div className="space-y-1">
              <h2 className="font-display text-xl font-semibold leading-snug text-text">
                1. Pick the meal you received
              </h2>
              <p className="text-sm leading-relaxed text-muted">
                Only your delivered orders are listed. Each meal can be reviewed once,
                within {windowHours} hours of delivery.
              </p>
            </div>

            {fieldErrors.meal && (
              <p role="alert" className="text-sm text-danger">
                {fieldErrors.meal}
              </p>
            )}

            {filteredProviderName && filteredCandidates.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-border bg-surface-2/50 px-3 py-2 text-sm">
                <span className="text-text">
                  Showing delivered meals from{" "}
                  <span className="font-medium">{filteredProviderName}</span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAllProviders((previous) => !previous)}
                >
                  {showAllProviders ? `Only ${filteredProviderName}` : "Show all meals"}
                </Button>
              </div>
            )}

            <fieldset>
              <legend className="sr-only">Delivered meals</legend>
              {filteredCandidates.length === 0 ? (
                <div className="rounded-card border border-border bg-surface-2/40 p-4 text-sm leading-relaxed text-muted">
                  <p>
                    No delivered meals from{" "}
                    {filteredProviderName ?? "this kitchen"} in the last {windowHours}{" "}
                    hours.
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-3"
                    onClick={() => setShowAllProviders(true)}
                  >
                    Show all delivered meals
                  </Button>
                </div>
              ) : (
                <ul className="space-y-2">
                  {filteredCandidates.map((candidate) => {
                  const inputId = `review-meal-${candidate.order_item_id}`;
                  const checked = selectedId === candidate.order_item_id;
                  return (
                    <li key={candidate.order_item_id}>
                      <label
                        htmlFor={inputId}
                        className={cx(
                          "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-card border p-3 transition-colors duration-150",
                          checked
                            ? "border-primary bg-primary/5"
                            : "border-border bg-surface hover:bg-surface-2/40",
                        )}
                      >
                        <input
                          id={inputId}
                          type="radio"
                          name="review-meal"
                          className="mt-1 h-5 w-5 shrink-0 accent-primary"
                          checked={checked}
                          onChange={() => {
                            setSelectedId(candidate.order_item_id);
                            setFieldErrors((previous) => ({
                              ...previous,
                              meal: undefined,
                            }));
                            setOutcome(null);
                            setSubmitError(null);
                          }}
                        />
                        <span className="min-w-0 flex-1 space-y-1.5">
                          <span className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                            <span className="min-w-0">
                              <span className="block font-medium leading-snug text-text">
                                {candidate.meal_name}
                              </span>
                              <span className="block text-xs leading-relaxed text-muted">
                                {candidate.provider_name} · Delivered{" "}
                                {formatIstDateTime(candidate.delivered_at)}
                              </span>
                            </span>
                            <CandidateStatus
                              candidate={candidate}
                              windowHours={windowHours}
                            />
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
                </ul>
              )}
            </fieldset>
          </Card>

          <Card raised className="space-y-5">
            <div className="space-y-1">
              <h2 className="font-display text-xl font-semibold leading-snug text-text">
                2. Rate the meal
              </h2>
              <p className="text-sm leading-relaxed text-muted">
                Every score is 1 to 5. The overall rating is the mean of the three.
              </p>
            </div>

            <div className="space-y-4">
              <RatingInput
                label="Taste"
                value={taste}
                onChange={(next) => {
                  setTaste(next);
                  setFieldErrors((previous) => ({ ...previous, taste: undefined }));
                }}
                error={fieldErrors.taste}
                hint="Flavour and how well it was cooked."
                required
              />
              <RatingInput
                label="Portion"
                value={portion}
                onChange={(next) => {
                  setPortion(next);
                  setFieldErrors((previous) => ({ ...previous, portion: undefined }));
                }}
                error={fieldErrors.portion}
                hint="How filling the serving was."
                required
              />
              <RatingInput
                label="Value"
                value={value}
                onChange={(next) => {
                  setValue(next);
                  setFieldErrors((previous) => ({ ...previous, value: undefined }));
                }}
                error={fieldErrors.value}
                hint="Whether it felt worth the price."
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="review-text" className="block text-sm font-medium text-text">
                Notes <span className="font-normal text-muted">(optional)</span>
              </label>
              <textarea
                id="review-text"
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={1000}
                rows={4}
                placeholder="What stood out about the meal?"
                aria-describedby="review-text-hint"
                className="min-h-[112px] w-full resize-y rounded-input border border-border bg-surface px-3 py-2.5 text-base text-text outline-none transition-colors duration-150 placeholder:text-muted/70 focus-visible:ring-2 focus-visible:ring-primary/40"
              />
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p id="review-text-hint" className="text-xs leading-relaxed text-muted">
                  Reviews mentioning a possible safety issue go privately to the
                  food-safety channel and are never published as fact.
                </p>
                <span className="num shrink-0 text-xs text-muted">{text.length}/1000</span>
              </div>
            </div>
          </Card>

          <div className="space-y-3">
            <Button
              type="submit"
              fullWidth
              loading={mutation.isPending}
              disabled={mutation.isPending}
            >
              Submit review
            </Button>
            <p className="text-center text-xs leading-relaxed text-muted">
              The eligibility engine checks your order history on the server. Reviews
              held for safety never appear on a kitchen&apos;s public page.
            </p>

            {submitError && (
              <div
                role="alert"
                className="rounded-card border border-danger/40 bg-danger/5 px-4 py-3 text-sm leading-relaxed text-text"
              >
                {submitError}
              </div>
            )}

            {outcome && (
              <div ref={outcomeRef}>
                <OutcomePanel outcome={outcome} onDismiss={() => setOutcome(null)} />
              </div>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

/** Food Pulse review composer (PRD F4): deterministic eligibility + safety routing. */
export default function ReviewComposerPage() {
  const { student } = useSession();
  if (!student) return <SignedOutGate />;
  return <Composer />;
}
