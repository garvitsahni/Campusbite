import type { DropProgress, Tier } from "../lib/api";
import { cx } from "../lib/cx";
import { formatPaise, pluralize } from "../lib/format";

export interface ProgressTiersProps {
  /** Students currently in the drop (engine count, never computed here). */
  participantsCount: number;
  /** Tiers from the API, each `{ min_participants, discount_paise }`. */
  tiers: Tier[];
  /** Engine-computed progress: current/next tier discount and participants needed. */
  progress: DropProgress;
  className?: string;
}

/**
 * Drop unlock progress with tier markers. Every number (current tier, next
 * tier, how many more students) comes from the API/engine; this component only
 * renders it.
 */
export function ProgressTiers({
  participantsCount,
  tiers,
  progress,
  className,
}: ProgressTiersProps) {
  const sorted = [...tiers].sort((a, b) => a.min_participants - b.min_participants);
  const maxParticipants = Math.max(1, sorted[sorted.length - 1]?.min_participants ?? 1);
  const fillPercent = Math.min(100, Math.max(0, (participantsCount / maxParticipants) * 100));
  const allUnlocked = progress.next_tier_paise === null;
  const currentTier = progress.current_tier_paise;

  const unlockVerb = progress.participants_needed === 1 ? "unlocks" : "unlock";
  const progressText = allUnlocked
    ? `${participantsCount} students joined. All tiers unlocked, ${formatPaise(currentTier)} off each bill.`
    : `${participantsCount} of ${maxParticipants} students joined. ${pluralize(progress.participants_needed, "more student")} ${unlockVerb} ${formatPaise(progress.next_tier_paise ?? 0)} off.`;

  return (
    <div className={cx("space-y-3", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <p className="text-sm font-medium text-text">
          <span className="num">{pluralize(participantsCount, "student")}</span> joined
        </p>
        <p className="text-xs text-muted">
          {currentTier > 0 ? (
            <>
              <span className="num font-medium text-text">{formatPaise(currentTier)} off</span> unlocked
            </>
          ) : (
            "No discount yet"
          )}
        </p>
      </div>

      {sorted.length === 0 ? (
        <p className="text-sm text-muted">No group discount tiers for this drop.</p>
      ) : (
        <>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={maxParticipants}
            aria-valuenow={Math.min(participantsCount, maxParticipants)}
            aria-valuetext={progressText}
            className="relative h-2.5 rounded-full bg-surface-2"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out"
              style={{ width: `${fillPercent}%` }}
            />
            {sorted.map((tier) => {
              const unlocked = participantsCount >= tier.min_participants;
              const left = Math.min(100, (tier.min_participants / maxParticipants) * 100);
              return (
                <span
                  key={tier.min_participants}
                  aria-hidden="true"
                  style={{ left: `${left}%` }}
                  className={cx(
                    "absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2",
                    unlocked ? "border-primary bg-primary" : "border-border bg-surface",
                  )}
                />
              );
            })}
          </div>

          <div
            className={cx(
              "flex items-start gap-2 rounded-input px-3 py-2 text-sm",
              allUnlocked ? "bg-success/10 text-text" : "bg-surface-2 text-text",
            )}
          >
            <span
              aria-hidden="true"
              className={cx(
                "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                allUnlocked ? "bg-success" : "bg-primary",
              )}
            />
            <p className="leading-snug">
              {allUnlocked
                ? `All tiers unlocked — ${formatPaise(currentTier)} off each bill.`
                : `${pluralize(progress.participants_needed, "more student")} ${unlockVerb} ${formatPaise(progress.next_tier_paise ?? 0)} off`}
            </p>
          </div>

          <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
            {sorted.map((tier) => {
              const unlocked = participantsCount >= tier.min_participants;
              return (
                <li key={tier.min_participants} className="flex items-center gap-1.5 text-xs">
                  {unlocked ? (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      className="h-3.5 w-3.5 shrink-0 text-success"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M3 8.5 6.5 12 13 4.5" />
                    </svg>
                  ) : (
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full border border-muted" />
                  )}
                  <span className="num font-medium text-text">
                    {formatPaise(tier.discount_paise)} off
                  </span>
                  <span className="text-muted">
                    · {pluralize(tier.min_participants, "student")}
                  </span>
                  <span className="sr-only">{unlocked ? " (unlocked)" : " (locked)"}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
