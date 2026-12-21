import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";

import { api } from "../lib/api";
import { describeError, errorCode } from "../lib/errors";
import { formatPaise } from "../lib/format";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { DietDot } from "./DietDot";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { SimulatedBadge } from "./SimulatedBadge";
import { Skeleton } from "./Skeleton";
import { TextField } from "./TextField";

const ASSISTANT_EXAMPLES = [
  "4 of us, 2 veg, under 150 each",
  "2 of us, 1 veg, under 200 each",
];

export interface GroupAssistantCardProps {
  dropId: number;
  onApply: (quantities: Record<number, number>) => void;
  disabled?: boolean;
}

/**
 * AI group assistant inside the drop join form (PRD F12). The backend parses
 * free text into strict filters and the deterministic engine suggests meals
 * and computes totals; the student applies the suggested quantities.
 */
export function GroupAssistantCard({
  dropId,
  onApply,
  disabled = false,
}: GroupAssistantCardProps) {
  const headingId = useId();
  const [prompt, setPrompt] = useState("");
  const [applied, setApplied] = useState<number | null>(null);
  const mutation = useMutation({
    mutationFn: (text: string) =>
      api.aiGroupPlan({ prompt: text, drop_id: dropId }),
    onSuccess: () => setApplied(null),
  });

  function submit(term: string) {
    const trimmed = term.trim();
    if (!trimmed || mutation.isPending) return;
    setPrompt(trimmed);
    mutation.mutate(trimmed);
  }

  function applySuggestions() {
    const result = mutation.data;
    if (!result || !result.feasible) return;
    const quantities: Record<number, number> = {};
    for (const item of result.suggestions) {
      if (item.quantity > 0) {
        quantities[item.meal_id] = Math.min(10, item.quantity);
      }
    }
    onApply(quantities);
    setApplied(result.suggestions.length);
  }

  function clearSuggestions() {
    onApply({});
    setApplied(null);
  }

  const result = mutation.data;

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-card border border-border bg-surface-2/60 p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={headingId} className="font-display text-lg font-semibold text-text">
            Group assistant
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            Describe your group in plain words. The assistant only parses it into
            filters; the deterministic engine picks meals and calculates totals.
          </p>
        </div>
        <SimulatedBadge label="Stub adapter" />
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <TextField
          className="min-w-[200px] flex-1"
          label="Who are you ordering for?"
          value={prompt}
          onChange={setPrompt}
          disabled={disabled || mutation.isPending}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submit(prompt);
            }
          }}
          hint="Try: 4 of us, 2 veg, under 150 each"
        />
        <Button
          type="button"
          variant="secondary"
          loading={mutation.isPending}
          disabled={disabled || !prompt.trim()}
          onClick={() => submit(prompt)}
        >
          Suggest meals
        </Button>
      </div>

      <div className="flex flex-wrap gap-2" aria-label="Assistant examples">
        {ASSISTANT_EXAMPLES.map((example) => (
          <Chip
            key={example}
            selected={prompt === example && mutation.data !== undefined}
            disabled={disabled || mutation.isPending}
            onClick={() => submit(example)}
          >
            {example}
          </Chip>
        ))}
      </div>

      {mutation.isPending ? (
        <div
          className="space-y-2 rounded-input border border-border bg-surface p-3"
          role="status"
          aria-label="Finding group meals"
          aria-busy="true"
        >
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-12 w-full" rounded="md" />
        </div>
      ) : mutation.isError ? (
        <ErrorState
          title="Couldn't plan group meals"
          message={describeError(mutation.error)}
          code={errorCode(mutation.error)}
          onRetry={() => submit(prompt)}
        />
      ) : result ? (
        <div
          className="space-y-3 rounded-input border border-border bg-surface p-3"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <SimulatedBadge
              label={result.mode === "ai_assisted" ? "AI-assisted" : "Rule-based"}
            />
            <Chip>{result.filters.party_size} people</Chip>
            <Chip>{result.filters.veg_count} veg</Chip>
            {result.filters.max_per_person_paise !== null ? (
              <Chip>
                Up to {formatPaise(result.filters.max_per_person_paise)} each
              </Chip>
            ) : (
              <Chip>No per-person cap</Chip>
            )}
          </div>

          {!result.feasible ? (
            <EmptyState
              title="No meal plan fits these filters"
              description={result.explanation}
            />
          ) : (
            <>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Suggested meals from {result.restaurant_name}
                </p>
                <ul className="mt-2 divide-y divide-border rounded-input border border-border">
                  {result.suggestions.map((item) => (
                    <li
                      key={item.meal_id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <DietDot
                          diet={item.is_veg ? "veg" : "nonveg"}
                          size="sm"
                        />
                        <span className="num min-w-0 font-medium text-text">
                          {item.quantity}× {item.meal_name}
                        </span>
                      </span>
                      <span className="num shrink-0 text-xs text-muted">
                        {formatPaise(item.unit_price_paise)} each ·{" "}
                        {formatPaise(item.subtotal_paise)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <dl className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Items total</dt>
                  <dd className="num font-medium text-text">
                    {formatPaise(result.item_total_paise)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Group tier discount</dt>
                  <dd className="num font-medium text-text">
                    −{formatPaise(result.discount_total_paise)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Delivery fee split</dt>
                  <dd className="num font-medium text-text">
                    {formatPaise(result.delivery_fee_paise)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border pt-1">
                  <dt className="font-medium text-text">Total payable</dt>
                  <dd className="num font-semibold text-text">
                    {formatPaise(result.total_payable_paise)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Highest share per person</dt>
                  <dd className="num font-medium text-text">
                    {formatPaise(result.per_person_paise)}
                  </dd>
                </div>
              </dl>

              <p className="text-xs leading-relaxed text-muted">
                {result.explanation}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={disabled}
                  onClick={applySuggestions}
                >
                  Apply suggested quantities
                </Button>
                {applied !== null && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={disabled}
                    onClick={clearSuggestions}
                  >
                    Clear assistant picks
                  </Button>
                )}
              </div>
              {applied !== null && (
                <p role="status" className="text-xs leading-relaxed text-muted">
                  Applied {applied} suggested line
                  {applied === 1 ? "" : "s"} to your join form. Items outside your
                  diet filter are still included in the review and join request.
                </p>
              )}
            </>
          )}

          <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
            Adapter result source:
            <SimulatedBadge
              label={result.adapter_source === "stub" ? "Stub" : result.adapter_source}
            />
            {result.simulated ? "Money and order flow simulated." : ""}
          </p>
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-muted">
          No suggestion yet. Enter the group size, how many are veg and a per-person
          budget to get a deterministic plan from this kitchen&apos;s menu.
        </p>
      )}
    </section>
  );
}
