import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useNavigate } from "react-router-dom";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Chip } from "../components/Chip";
import { DietDot } from "../components/DietDot";
import { ErrorState } from "../components/ErrorState";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  MailIcon,
  MapPinIcon,
} from "../components/Icons";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import { TextField } from "../components/TextField";
import {
  api,
  ApiError,
  type Campus,
  type Diet,
  type Student,
  type VerifyEmailResponse,
} from "../lib/api";
import { DIET_LABEL, DIET_OPTIONS } from "../lib/catalog";
import { cx } from "../lib/cx";
import { describeError, errorCode } from "../lib/errors";
import { formatPaise } from "../lib/format";
import { useSession } from "../lib/session";

type Step = 1 | 2 | 3;

const STEPS: Array<{ id: Step; label: string }> = [
  { id: 1, label: "Campus" },
  { id: 2, label: "Email" },
  { id: 3, label: "Profile" },
];

interface ProfileErrors {
  name?: string;
  diet?: string;
  budget?: string;
  protein?: string;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 0 ? `${parts[0][0]}${parts.length > 1 ? parts[parts.length - 1][0] : ""}` : "?").toUpperCase();
}

/** Step header + progress bar, adapted from the 21st "Multi-Step Setup Wizard" pattern. */
function WizardProgress({
  step,
  onGoToStep,
}: {
  step: Step;
  onGoToStep: (step: Step) => void;
}) {
  return (
    <div className="space-y-3">
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={STEPS.length}
        aria-valuenow={step}
        aria-label={`Step ${step} of ${STEPS.length}`}
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200"
          style={{ width: `${(step / STEPS.length) * 100}%` }}
        />
      </div>
      <ol className="grid grid-cols-3 gap-1">
        {STEPS.map((item) => {
          const active = item.id === step;
          const done = item.id < step;
          return (
            <li key={item.id} className="flex">
              <button
                type="button"
                onClick={() => {
                  if (done) onGoToStep(item.id);
                }}
                disabled={!done}
                aria-current={active ? "step" : undefined}
                className={cx(
                  "flex min-h-[44px] w-full items-center gap-2 rounded-input px-1 text-left text-xs font-medium transition-colors duration-150",
                  done && "text-text hover:bg-surface-2",
                  active && "text-text",
                  !active && !done && "cursor-default text-muted",
                )}
              >
                <span
                  className={cx(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                    active && "border-primary bg-primary text-primary-ink",
                    done && "border-primary/40 bg-primary/10 text-text",
                    !active && !done && "border-border bg-surface text-muted",
                  )}
                >
                  {done ? <CheckIcon className="h-3.5 w-3.5" /> : item.id}
                </span>
                <span>{item.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function CampusOption({
  campus,
  selected,
  onSelect,
}: {
  campus: Campus;
  selected: boolean;
  onSelect: () => void;
}) {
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
          <span aria-hidden="true">·</span>
          <span className="font-medium text-text">@{campus.email_domain}</span>
        </span>
      </span>
    </button>
  );
}

function StepHeading({
  step,
  title,
  description,
  headingRef,
}: {
  step: Step;
  title: string;
  description: string;
  headingRef: RefObject<HTMLHeadingElement>;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Get started
        </p>
        <span className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-text">
          Step {step} of {STEPS.length}
        </span>
      </div>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="font-display text-[32px] font-semibold leading-tight text-text outline-none"
      >
        {title}
      </h1>
      <p className="text-sm leading-relaxed text-muted">{description}</p>
    </div>
  );
}

function ExistingProfileStep({
  student,
  onBack,
  onContinue,
}: {
  student: Student;
  onBack: () => void;
  onContinue: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-card border border-border bg-surface-2/60 p-3">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface font-display text-lg font-semibold text-text"
        >
          {initialsOf(student.name)}
        </span>
        <span className="min-w-0">
          <span className="block font-medium text-text">{student.name}</span>
          <span className="block truncate text-sm text-muted">{student.email}</span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-input bg-surface-2 p-3">
          <p className="text-xs font-medium text-muted">Diet</p>
          <div className="mt-1.5">
            <DietDot diet={student.diet} withLabel />
          </div>
        </div>
        <div className="rounded-input bg-surface-2 p-3">
          <p className="text-xs font-medium text-muted">Monthly budget</p>
          <p className="num mt-1.5 text-base font-semibold text-text">
            {formatPaise(student.monthly_budget_paise)}
          </p>
        </div>
        <div className="col-span-2 rounded-input bg-surface-2 p-3">
          <p className="text-xs font-medium text-muted">Daily protein goal</p>
          <p className="num mt-1.5 text-base font-semibold text-text">
            {student.protein_goal_g === null ? "Not set" : `${student.protein_goal_g} g / day`}
          </p>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-muted">
        These preferences are already saved to your account. You can explore your campus
        right away.
      </p>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
        <Button variant="secondary" onClick={onBack} className="sm:w-auto">
          <ArrowLeftIcon />
          Back
        </Button>
        <Button onClick={onContinue} className="flex-1">
          Enter CampusBite
          <ArrowRightIcon />
        </Button>
      </div>
    </div>
  );
}

/**
 * Onboarding (PRD F1): pick a seeded campus, verify a college email (simulated)
 * and set (or confirm) diet, monthly budget and an optional protein goal.
 */
export default function OnboardingPage() {
  const { student: sessionStudent, signIn } = useSession();
  const navigate = useNavigate();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const didMount = useRef(false);

  const [step, setStep] = useState<Step>(1);
  const [campusId, setCampusId] = useState<number | null>(null);
  const [campusError, setCampusError] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState<VerifyEmailResponse | null>(null);

  const [name, setName] = useState("");
  const [diet, setDiet] = useState<Diet | null>(null);
  const [budget, setBudget] = useState("");
  const [proteinGoal, setProteinGoal] = useState("");
  const [profileErrors, setProfileErrors] = useState<ProfileErrors>({});
  const [profileError, setProfileError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const campusQuery = useQuery({
    queryKey: ["campuses"],
    queryFn: ({ signal }) => api.getCampuses(signal),
    staleTime: 5 * 60_000,
  });
  const campuses = campusQuery.data ?? [];
  const selectedCampus = campuses.find((campus) => campus.id === campusId) ?? null;

  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  if (sessionStudent) {
    return <Navigate to="/" replace />;
  }

  function selectCampus(id: number) {
    setCampusId(id);
    setCampusError(null);
    if (verified && verified.campus_id !== id) {
      setVerified(null);
      setEmailError(null);
      setFormError(null);
    }
  }

  function goToStep(next: Step) {
    if (next === 3 && !verified) return;
    if (next === 2 && campusId === null) {
      setCampusError("Pick your campus to continue.");
      return;
    }
    setEmailError(null);
    setFormError(null);
    setStep(next);
  }

  function handleCampusContinue() {
    if (campusId === null) {
      setCampusError("Pick your campus to continue.");
      return;
    }
    setCampusError(null);
    setStep(2);
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (verifying || campusId === null) return;
    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError("Enter your college email to continue.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError("Enter a valid email address, like name@college.edu.");
      return;
    }
    setEmailError(null);
    setFormError(null);
    setVerifying(true);
    try {
      const result = await api.verifyEmail({ campus_id: campusId, email: trimmed });
      setVerified(result);
      setProfileErrors({});
      setProfileError(null);
      setStep(3);
    } catch (error) {
      setVerified(null);
      const code = error instanceof ApiError ? error.code : undefined;
      if (code === "EMAIL_DOMAIN_MISMATCH") {
        const message = describeError(error);
        setEmailError(
          message.toLowerCase().includes("campus-verified")
            ? message
            : `Campus-verified students only. ${message}`,
        );
      } else if (code === "VALIDATION_ERROR") {
        setEmailError(describeError(error));
      } else {
        setFormError(describeError(error, "We couldn't verify that email. Please try again."));
      }
    } finally {
      setVerifying(false);
    }
  }

  function handleExistingContinue() {
    if (!verified?.student || !verified.token) return;
    signIn(verified.student, verified.token);
    navigate("/", { replace: true });
  }

  async function handleCreateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !verified || campusId === null) return;

    const errors: ProfileErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      errors.name = "Tell us your name to finish setting up your profile.";
    }
    if (!diet) {
      errors.diet = "Pick a diet to personalise your meals.";
    }
    const budgetRaw = budget.trim();
    const budgetNumber = Number(budgetRaw);
    if (!budgetRaw) {
      errors.budget = "Enter a monthly food budget in rupees.";
    } else if (!Number.isFinite(budgetNumber) || budgetNumber <= 0) {
      errors.budget = "Enter a budget greater than ₹0.";
    } else if (Math.abs(budgetNumber * 100 - Math.round(budgetNumber * 100)) > 1e-6) {
      errors.budget = "Use at most 2 decimal places.";
    }

    const proteinRaw = proteinGoal.trim();
    const proteinNumber = proteinRaw === "" ? null : Number(proteinRaw);
    if (
      proteinRaw !== "" &&
      (proteinNumber === null ||
        !Number.isInteger(proteinNumber) ||
        proteinNumber < 0 ||
        proteinNumber > 500)
    ) {
      errors.protein = "Enter a whole number of grams between 0 and 500, or leave blank.";
    }

    setProfileErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setProfileError(null);
    setSubmitting(true);
    try {
      const result = await api.createStudent({
        campus_id: campusId,
        name: trimmedName,
        email: verified.email,
        diet: diet as Diet,
        monthly_budget_paise: Math.round(budgetNumber * 100),
        protein_goal_g: proteinNumber === null ? null : Math.round(proteinNumber),
      });
      signIn(result.student, result.token);
      navigate("/", { replace: true });
    } catch (error) {
      setProfileError(describeError(error, "We couldn't create your profile. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  const existingStudent = verified && !verified.needs_profile ? verified.student : null;

  let heading = { title: "Which campus is home?", description: "Pick your college. We'll only show kitchens and tiffins that serve it." };
  if (step === 2) {
    heading = {
      title: "Verify your college email",
      description: "Campus-verified students only — use the email address your college gave you.",
    };
  } else if (step === 3 && verified?.needs_profile) {
    heading = {
      title: "Set up your food profile",
      description: "A few preferences so recommendations and FitFuel match how you eat.",
    };
  } else if (step === 3) {
    heading = {
      title: "You're all set",
      description: "We found your saved CampusBite profile.",
    };
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <StepHeading
        step={step}
        title={heading.title}
        description={heading.description}
        headingRef={headingRef}
      />

      <Card raised padded={false} className="overflow-hidden">
        <div className="border-b border-border bg-gradient-to-br from-primary/10 via-surface to-surface px-5 py-4">
          <WizardProgress step={step} onGoToStep={(next) => goToStep(next)} />
        </div>

        <div className="p-5">
          {step === 1 && (
            <div className="space-y-4">
              {campusQuery.isPending ? (
                <div className="space-y-3" aria-busy="true" aria-label="Loading campuses">
                  {[0, 1, 2].map((key) => (
                    <div key={key} className="flex items-start gap-3 rounded-card border border-border p-4">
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

                  <Button fullWidth onClick={handleCampusContinue} disabled={campusQuery.isPending}>
                    Continue to email
                    <ArrowRightIcon />
                  </Button>
                </>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              {selectedCampus && (
                <div className="flex items-center justify-between gap-2 rounded-card border border-border bg-surface-2/60 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text">{selectedCampus.name}</p>
                    <p className="truncate text-xs text-muted">@{selectedCampus.email_domain}</p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => goToStep(1)}>
                    Change
                  </Button>
                </div>
              )}

              <form onSubmit={handleVerify} noValidate className="space-y-4">
                <TextField
                  label="College email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(value) => {
                    setEmail(value);
                    if (emailError) setEmailError(null);
                    if (formError) setFormError(null);
                    if (verified) setVerified(null);
                  }}
                  error={emailError ?? undefined}
                  hint={
                    selectedCampus
                      ? `Campus-verified students only. Use your @${selectedCampus.email_domain} email.`
                      : "Campus-verified students only."
                  }
                  placeholder={selectedCampus ? `name@${selectedCampus.email_domain}` : undefined}
                />

                <div className="flex items-start gap-2 rounded-input bg-surface-2/70 px-3 py-2.5">
                  <MailIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                  <p className="text-xs leading-relaxed text-muted">
                    Email verification is simulated in this prototype — no code is sent.{" "}
                    <SimulatedBadge />
                  </p>
                </div>

                {formError && (
                  <p
                    role="alert"
                    className="rounded-input border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-text"
                  >
                    {formError}
                  </p>
                )}

                <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
                  <Button variant="secondary" onClick={() => goToStep(1)} disabled={verifying}>
                    <ArrowLeftIcon />
                    Back
                  </Button>
                  <Button type="submit" loading={verifying} className="flex-1">
                    Verify email
                    {!verifying && <ArrowRightIcon />}
                  </Button>
                </div>
              </form>
            </div>
          )}

          {step === 3 && existingStudent && verified?.token && (
            <ExistingProfileStep
              student={existingStudent}
              onBack={() => goToStep(2)}
              onContinue={handleExistingContinue}
            />
          )}

          {step === 3 && verified?.needs_profile && (
            <form onSubmit={handleCreateProfile} noValidate className="space-y-4">
              <TextField
                label="Full name"
                autoComplete="name"
                required
                value={name}
                onChange={(value) => {
                  setName(value);
                  if (profileErrors.name) setProfileErrors((prev) => ({ ...prev, name: undefined }));
                  if (profileError) setProfileError(null);
                }}
                error={profileErrors.name}
                placeholder="e.g. Aarav Sharma"
              />

              <fieldset>
                <legend className="text-sm font-medium text-text">
                  Diet <span className="text-danger" aria-hidden="true">*</span>
                </legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DIET_OPTIONS.map((option) => (
                    <Chip
                      key={option}
                      tone={option}
                      selected={diet === option}
                      onClick={() => {
                        setDiet(option);
                        setProfileErrors((prev) => ({ ...prev, diet: undefined }));
                        if (profileError) setProfileError(null);
                      }}
                    >
                      {DIET_LABEL[option]}
                    </Chip>
                  ))}
                </div>
                {profileErrors.diet ? (
                  <p role="alert" className="mt-1.5 text-sm text-danger">
                    {profileErrors.diet}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-muted">
                    Used to filter your recommendations and FitFuel results.
                  </p>
                )}
              </fieldset>

              <TextField
                label="Monthly food budget (₹)"
                inputMode="decimal"
                required
                value={budget}
                onChange={(value) => {
                  setBudget(value);
                  if (profileErrors.budget) setProfileErrors((prev) => ({ ...prev, budget: undefined }));
                }}
                error={profileErrors.budget}
                hint="Whole rupees per month, e.g. 4500."
                placeholder="4500"
              />

              <TextField
                label="Daily protein goal in grams (optional)"
                inputMode="numeric"
                value={proteinGoal}
                onChange={(value) => {
                  setProteinGoal(value);
                  if (profileErrors.protein) setProfileErrors((prev) => ({ ...prev, protein: undefined }));
                }}
                error={profileErrors.protein}
                hint="Leave blank if you don't track protein. Maximum 500 g."
                placeholder="90"
              />

              {profileError && (
                <p
                  role="alert"
                  className="rounded-input border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-text"
                >
                  {profileError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
                <Button
                  variant="secondary"
                  onClick={() => setStep(2)}
                  disabled={submitting}
                >
                  <ArrowLeftIcon />
                  Back
                </Button>
                <Button type="submit" loading={submitting} className="flex-1">
                  Create profile
                  {!submitting && <ArrowRightIcon />}
                </Button>
              </div>
            </form>
          )}
        </div>
      </Card>

      <p className="text-center text-xs leading-relaxed text-muted">
        Your college email is only used for simulated verification in this prototype.
      </p>
    </div>
  );
}
