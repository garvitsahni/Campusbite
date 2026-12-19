import { useState } from "react";

import type { MealInstanceStatus, MealSlot } from "../lib/api";
import {
  CALENDAR_STATUSES,
  SLOT_LABEL,
  SLOT_ORDER,
  STATUS_CHIP,
  STATUS_DOT,
  STATUS_LABEL,
} from "../lib/calendar";
import { cx } from "../lib/cx";
import {
  addDaysIso,
  daysBetweenIso,
  formatCalendarDay,
  formatCalendarDayFull,
  formatPaise,
  mondayFirstWeekday,
  pluralize,
} from "../lib/format";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";

export interface MessCalendarEntry {
  id: number;
  /** Calendar date, YYYY-MM-DD. */
  date: string;
  slot: MealSlot;
  mealName: string;
  status: MealInstanceStatus;
  /** Credit returned by the backend for skipped meals (paise). */
  creditPaise?: number;
  /** Set false when a scheduled meal can no longer be skipped. */
  canSkip?: boolean;
}

export interface MessCalendarProps {
  entries: MessCalendarEntry[];
  /** e.g. "21 – 27 December" */
  title?: string;
  /** Controlled selected day (YYYY-MM-DD); omit to manage selection internally. */
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
  /** Called when the student taps Skip on a scheduled meal. Parent opens the confirm sheet. */
  onSkip?: (entry: MessCalendarEntry) => void;
  emptyMessage?: string;
  className?: string;
}

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Month/term calendar for My Mess. Grid cells carry a status dot per meal and
 * the selected day expands into a list of meals with their state
 * (scheduled, skipped, paused, delivered, missed) and any skip credit.
 * The calendar only displays states and credits supplied by the backend.
 */
export function MessCalendar({
  entries,
  title,
  selectedDate,
  onSelectDate,
  onSkip,
  emptyMessage,
  className,
}: MessCalendarProps) {
  const [internalSelected, setInternalSelected] = useState<string>(() => {
    const first = [...entries].sort((a, b) => a.date.localeCompare(b.date))[0];
    return first?.date ?? "";
  });

  if (entries.length === 0) {
    return (
      <EmptyState
        title="No meals on the calendar yet"
        description={
          emptyMessage ?? "Build a plan and your scheduled, skipped and delivered meals will show up here."
        }
        className={className}
      />
    );
  }

  const sortedDates = entries.map((entry) => entry.date).sort();
  const firstDate = sortedDates[0];
  const lastDate = sortedDates[sortedDates.length - 1];
  const gridStart = addDaysIso(firstDate, -mondayFirstWeekday(firstDate));
  const gridEnd = addDaysIso(lastDate, 6 - mondayFirstWeekday(lastDate));
  const totalDays = daysBetweenIso(gridStart, gridEnd) + 1;
  const gridDates = Array.from({ length: totalDays }, (_, index) => addDaysIso(gridStart, index));

  const entriesByDate = new Map<string, MessCalendarEntry[]>();
  for (const entry of entries) {
    const list = entriesByDate.get(entry.date) ?? [];
    list.push(entry);
    entriesByDate.set(entry.date, list);
  }
  for (const list of entriesByDate.values()) {
    list.sort((a, b) => SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot] || a.id - b.id);
  }

  const activeDate = selectedDate ?? internalSelected;
  const activeEntries = entriesByDate.get(activeDate) ?? [];

  function selectDate(date: string) {
    if (selectedDate === undefined) setInternalSelected(date);
    onSelectDate?.(date);
  }

  return (
    <section
      aria-label={title ? `Mess calendar: ${title}` : "Mess calendar"}
      className={cx("rounded-card border border-border bg-surface p-4", className)}
    >
      {title && (
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-text">{title}</h2>
          <span className="text-xs text-muted">{pluralize(entries.length, "meal")}</span>
        </div>
      )}

      <ul className="mb-3 flex flex-wrap gap-x-3 gap-y-1.5" aria-label="Calendar legend">
        {CALENDAR_STATUSES.map((status) => (
          <li key={status} className="flex items-center gap-1.5 text-xs text-text">
            <span aria-hidden="true" className={cx("h-2 w-2 rounded-full", STATUS_DOT[status])} />
            {STATUS_LABEL[status]}
          </li>
        ))}
      </ul>

      <div aria-hidden="true" className="grid grid-cols-7 gap-1">
        {WEEKDAY_HEADERS.map((day) => (
          <span
            key={day}
            className="pb-1 text-center text-[11px] font-medium uppercase tracking-wide text-muted"
          >
            {day}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {gridDates.map((date) => {
          const dayEntries = entriesByDate.get(date) ?? [];
          const outsideTerm = date < firstDate || date > lastDate;
          const { day } = formatCalendarDay(date);
          const selected = date === activeDate;
          const label = `${formatCalendarDayFull(date)}: ${
            dayEntries.length === 0
              ? "no meals"
              : dayEntries
                  .map((entry) => `${SLOT_LABEL[entry.slot]} ${STATUS_LABEL[entry.status].toLowerCase()}`)
                  .join(", ")
          }`;
          return (
            <button
              key={date}
              type="button"
              aria-pressed={selected}
              aria-label={label}
              onClick={() => selectDate(date)}
              className={cx(
                "flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-input border text-sm transition-colors duration-150",
                selected
                  ? "border-primary bg-primary/10 text-text"
                  : "border-transparent text-text hover:border-border hover:bg-surface-2",
                (dayEntries.length === 0 || outsideTerm) && !selected && "text-muted",
              )}
            >
              <span className={cx("num leading-none", selected && "font-semibold")}>{day}</span>
              <span aria-hidden="true" className="flex h-1.5 items-center justify-center gap-0.5">
                {dayEntries.map((entry) => (
                  <span
                    key={entry.id}
                    className={cx("h-1.5 w-1.5 rounded-full", STATUS_DOT[entry.status])}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 border-t border-border pt-4">
        <h3 className="font-display text-base font-semibold text-text">
          {activeDate ? formatCalendarDayFull(activeDate) : "Pick a day"}
        </h3>
        {activeEntries.length === 0 ? (
          <p className="mt-1 text-sm text-muted">No meals scheduled on this day.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {activeEntries.map((entry) => {
              const canSkip = Boolean(onSkip) && entry.status === "scheduled" && entry.canSkip !== false;
              return (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-input border border-border bg-bg px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                      {SLOT_LABEL[entry.slot]}
                    </p>
                    <p className="truncate text-sm font-medium text-text">{entry.mealName}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span
                        className={cx(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 text-text",
                          STATUS_CHIP[entry.status],
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cx("h-1.5 w-1.5 rounded-full", STATUS_DOT[entry.status])}
                        />
                        {STATUS_LABEL[entry.status]}
                      </span>
                      {entry.status === "skipped" && entry.creditPaise !== undefined && (
                        <span className="num text-xs text-muted">
                          {entry.creditPaise > 0
                            ? `${formatPaise(entry.creditPaise)} wallet credit`
                            : `${formatPaise(0)} credit — cutoff passed`}
                        </span>
                      )}
                    </div>
                  </div>
                  {canSkip && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onSkip?.(entry)}
                      aria-label={`Skip ${SLOT_LABEL[entry.slot].toLowerCase()}: ${entry.mealName}`}
                    >
                      Skip
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
