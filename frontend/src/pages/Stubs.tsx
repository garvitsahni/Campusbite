import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import type { Diet, Student } from "../lib/api";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Chip } from "../components/Chip";
import { DietDot } from "../components/DietDot";
import { TextField } from "../components/TextField";
import { ThemeToggle } from "../components/ThemeToggle";
import { api } from "../lib/api";
import { DIET_LABEL, DIET_OPTIONS } from "../lib/catalog";
import { describeError } from "../lib/errors";
import { formatPaise, paiseToRupees } from "../lib/format";
import { useSession } from "../lib/session";

const MORE_LINKS = [
  { to: "/", label: "Landing page", note: "Public overview and demo entry" },
  { to: "/orders", label: "Your orders", note: "Single-meal orders and simulated delivery" },
  { to: "/fitfuel", label: "FitFuel", note: "Protein-per-rupee discovery" },
  { to: "/reviews/new", label: "Write a review", note: "Campus Food Pulse" },
  { to: "/ops", label: "Ops dashboard", note: "Read-only pilot metrics" },
  { to: "/styleguide", label: "Styleguide", note: "Temporary component review page" },
];

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return `${parts[0][0]}${parts.length > 1 ? parts[parts.length - 1][0] : ""}`.toUpperCase();
}

interface PreferenceErrors {
  name?: string;
  diet?: string;
  budget?: string;
  protein?: string;
}

function PreferencesForm({
  student,
  onDone,
}: {
  student: Student;
  onDone: () => void;
}) {
  const { updateStudent } = useSession();
  const queryClient = useQueryClient();

  const [name, setName] = useState(student.name);
  const [diet, setDiet] = useState<Diet>(student.diet);
  const [budget, setBudget] = useState(String(paiseToRupees(student.monthly_budget_paise)));
  const [proteinGoal, setProteinGoal] = useState(
    student.protein_goal_g === null ? "" : String(student.protein_goal_g),
  );
  const [errors, setErrors] = useState<PreferenceErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const nextErrors: PreferenceErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) nextErrors.name = "Tell us your name.";

    const budgetRaw = budget.trim();
    const budgetNumber = Number(budgetRaw);
    if (!budgetRaw) {
      nextErrors.budget = "Enter a monthly food budget in rupees.";
    } else if (!Number.isFinite(budgetNumber) || budgetNumber <= 0) {
      nextErrors.budget = "Enter a budget greater than ₹0.";
    } else if (Math.abs(budgetNumber * 100 - Math.round(budgetNumber * 100)) > 1e-6) {
      nextErrors.budget = "Use at most 2 decimal places.";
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
      nextErrors.protein = "Enter a whole number of grams between 0 and 500, or leave blank.";
    }

    setErrors(nextErrors);
    setSaved(false);
    if (Object.keys(nextErrors).length > 0) return;

    setFormError(null);
    setSaving(true);
    try {
      const updated = await api.updateStudent({
        name: trimmedName,
        diet,
        monthly_budget_paise: Math.round(budgetNumber * 100),
        protein_goal_g: proteinNumber === null ? null : Math.round(proteinNumber),
      });
      updateStudent(updated);
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      void queryClient.invalidateQueries({ queryKey: ["providers"] });
      void queryClient.invalidateQueries({ queryKey: ["fitfuel"] });
    } catch (error) {
      setFormError(describeError(error, "We couldn't save your preferences. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card raised className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-semibold text-text">Edit preferences</h2>
        <p className="mt-1 text-sm text-muted">
          Your diet and budget drive Home recommendations; diet and protein goal also
          shape FitFuel.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <TextField
          label="Full name"
          autoComplete="name"
          required
          value={name}
          onChange={(value) => {
            setName(value);
            if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            setSaved(false);
          }}
          error={errors.name}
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
                  if (errors.diet) setErrors((prev) => ({ ...prev, diet: undefined }));
                  setSaved(false);
                }}
              >
                {DIET_LABEL[option]}
              </Chip>
            ))}
          </div>
        </fieldset>

        <TextField
          label="Monthly food budget (₹)"
          inputMode="decimal"
          required
          value={budget}
          onChange={(value) => {
            setBudget(value);
            if (errors.budget) setErrors((prev) => ({ ...prev, budget: undefined }));
            setSaved(false);
          }}
          error={errors.budget}
          hint="Whole rupees per month, e.g. 4500."
        />

        <TextField
          label="Daily protein goal in grams (optional)"
          inputMode="numeric"
          value={proteinGoal}
          onChange={(value) => {
            setProteinGoal(value);
            if (errors.protein) setErrors((prev) => ({ ...prev, protein: undefined }));
            setSaved(false);
          }}
          error={errors.protein}
          hint="Leave blank if you don't track protein. Maximum 500 g."
        />

        {formError && (
          <p
            role="alert"
            className="rounded-input border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-text"
          >
            {formError}
          </p>
        )}
        {saved && (
          <p
            role="status"
            className="rounded-input border border-success/40 bg-success/10 px-3 py-2 text-sm text-text"
          >
            Preferences saved. Home recommendations and FitFuel now use these settings.
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button variant="secondary" onClick={onDone} disabled={saving}>
            Close
          </Button>
          <Button type="submit" loading={saving} className="flex-1">
            Save preferences
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function MorePage() {
  const { student, signOut } = useSession();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);

  function handleStartOver() {
    signOut();
    navigate("/onboarding");
  }

  return (
    <section className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">CampusBite</p>
        <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight text-text">More</h1>
      </div>

      {student && (
        <Card raised className="space-y-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 font-display text-lg font-semibold text-text"
            >
              {initialsOf(student.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-text">{student.name}</p>
              <p className="truncate text-xs text-muted">{student.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium text-text">
              <DietDot diet={student.diet} size="sm" />
              {DIET_LABEL[student.diet]}
            </span>
            <span className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium text-text">
              <span className="text-muted">Budget</span>
              <span className="num font-semibold">
                {formatPaise(student.monthly_budget_paise)}/mo
              </span>
            </span>
            {student.protein_goal_g !== null && (
              <span className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium text-text">
                <span className="text-muted">Protein goal</span>
                <span className="num font-semibold">{student.protein_goal_g} g/day</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEditing((previous) => !previous)}
              aria-expanded={editing}
            >
              {editing ? "Close preferences" : "Edit preferences"}
            </Button>
            <Button variant="ghost" size="sm" onClick={handleStartOver}>
              Sign out &amp; start over
            </Button>
          </div>
        </Card>
      )}

      {student && editing && (
        <PreferencesForm student={student} onDone={() => setEditing(false)} />
      )}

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
        to="/home"
        className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-base font-medium text-primary-ink"
      >
        Back to Home
      </Link>
    </section>
  );
}
