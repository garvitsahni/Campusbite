import type { MealInstanceStatus, MealSlot } from "../lib/api";
import { SLOT_LABEL, STATUS_DOT, STATUS_LABEL } from "../lib/calendar";
import { cx } from "../lib/cx";
import { formatCalendarDay, formatCalendarDayFull } from "../lib/format";

export interface CalendarStripEntry {
  slot: MealSlot;
  status: MealInstanceStatus;
}

export interface CalendarStripDay {
  /** Calendar date, YYYY-MM-DD. */
  date: string;
  entries: CalendarStripEntry[];
}

export interface CalendarStripProps {
  /** Seven days (or any small set) to show side by side. */
  days: CalendarStripDay[];
  /** Selected day (YYYY-MM-DD). Leave undefined to let the strip stay uncontrolled. */
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
  ariaLabel?: string;
  className?: string;
}

function dayAriaLabel(day: CalendarStripDay): string {
  const date = formatCalendarDayFull(day.date);
  if (day.entries.length === 0) return `${date}: no meals`;
  const meals = day.entries
    .map((entry) => `${SLOT_LABEL[entry.slot]} ${STATUS_LABEL[entry.status].toLowerCase()}`)
    .join(", ");
  return `${date}: ${meals}`;
}

/**
 * Compact day strip for My Mess: one column per day with a coloured dot per
 * meal (scheduled / skipped / paused / delivered / missed) and a dash for days
 * with no meals. Status is also spoken in the button's accessible label, so
 * colour is never the only signal.
 */
export function CalendarStrip({
  days,
  selectedDate,
  onSelectDate,
  ariaLabel = "Week of meals",
  className,
}: CalendarStripProps) {
  return (
    <div role="group" aria-label={ariaLabel} className={cx("grid grid-cols-7 gap-1.5", className)}>
      {days.map((day) => {
        const { weekday, day: dayNumber } = formatCalendarDay(day.date);
        const selected = selectedDate === day.date;
        return (
          <button
            key={day.date}
            type="button"
            aria-pressed={selected}
            aria-label={dayAriaLabel(day)}
            onClick={() => onSelectDate?.(day.date)}
            className={cx(
              "flex min-h-[68px] min-w-0 flex-col items-center justify-center gap-1 rounded-card border px-0.5 py-2 transition-colors duration-150",
              selected
                ? "border-primary bg-primary/10 ring-2 ring-primary/30 ring-offset-1 ring-offset-bg"
                : "border-border bg-surface hover:bg-surface-2",
            )}
          >
            <span className="text-[11px] font-medium uppercase leading-none tracking-wide text-muted">
              {weekday}
            </span>
            <span className="num text-sm font-semibold leading-none text-text">{dayNumber}</span>
            <span aria-hidden="true" className="flex h-2 items-center justify-center gap-0.5">
              {day.entries.length === 0 ? (
                <span className="h-px w-3 bg-border" />
              ) : (
                day.entries.map((entry, index) => (
                  <span
                    key={`${entry.slot}-${index}`}
                    className={cx("h-1.5 w-1.5 rounded-full", STATUS_DOT[entry.status])}
                  />
                ))
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
