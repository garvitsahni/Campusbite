import type { MealInstanceStatus, MealSlot } from "./api";

/**
 * Shared labels and literal Tailwind classes for meal-instance states.
 * Keeping full class names here lets Tailwind's JIT pick them up.
 */

export const SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  snack: "Snack",
  dinner: "Dinner",
};

export const SLOT_ORDER: Record<MealSlot, number> = {
  breakfast: 0,
  lunch: 1,
  snack: 2,
  dinner: 3,
};

export const STATUS_LABEL: Record<MealInstanceStatus, string> = {
  scheduled: "Scheduled",
  skipped: "Skipped",
  paused: "Paused",
  delivered: "Delivered",
  missed: "Missed",
};

export const STATUS_DOT: Record<MealInstanceStatus, string> = {
  scheduled: "bg-primary",
  skipped: "bg-warning",
  paused: "bg-muted",
  delivered: "bg-success",
  missed: "bg-danger",
};

export const STATUS_CHIP: Record<MealInstanceStatus, string> = {
  scheduled: "border-primary/40 bg-primary/10",
  skipped: "border-warning/50 bg-warning/10",
  paused: "border-border bg-surface-2",
  delivered: "border-success/50 bg-success/10",
  missed: "border-danger/50 bg-danger/10",
};

export const CALENDAR_STATUSES: MealInstanceStatus[] = [
  "scheduled",
  "delivered",
  "skipped",
  "paused",
  "missed",
];
