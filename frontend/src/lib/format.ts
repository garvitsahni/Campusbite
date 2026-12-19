/**
 * Formatting helpers. Money arrives from the API in integer paise and is only
 * converted to rupees here, in the UI layer (AGENTS.md rule 7).
 */

const CAMPUS_TIME_ZONE = "Asia/Kolkata";

const rupee0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** Format integer paise as an Indian-rupee string, e.g. 9000 -> "₹90", 9550 -> "₹95.50". */
export function formatPaise(paise: number, options: { showDecimals?: boolean } = {}): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(Math.round(paise));
  const hasPaise = abs % 100 !== 0;
  const withDecimals = options.showDecimals ?? hasPaise;
  const whole = Math.floor(abs / 100);
  const fraction = abs % 100;
  const number = withDecimals
    ? `${rupee0.format(whole)}.${String(fraction).padStart(2, "0")}`
    : rupee0.format(whole);
  return `${sign}₹${number}`;
}

/** Signed delta for before/after money breakdowns, e.g. -1000 -> "−₹10". */
export function formatPaiseDelta(paise: number): string {
  if (paise === 0) return formatPaise(0);
  return `${paise > 0 ? "+" : "−"}${formatPaise(Math.abs(paise))}`;
}

/** Convert paise to a plain rupee number (for inputs only). */
export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

/** Format protein-per-rupee, e.g. 0.4 -> "0.40 g/₹". Never call with null. */
export function formatProteinPerRupee(value: number): string {
  return `${value.toFixed(2)} g/₹`;
}

/** Seeded walking distance to campus, e.g. 350 -> "350 m", 1200 -> "1.2 km". */
export function formatDistance(distanceM: number): string {
  if (distanceM < 1000) return `${distanceM} m`;
  return `${(distanceM / 1000).toFixed(1)} km`;
}

/** Basis points to a friendly percent: 1000 -> "10%", 500 -> "5%". */
export function formatBps(bps: number): string {
  const percent = bps / 100;
  return `${Number.isInteger(percent) ? percent : percent.toFixed(1)}%`;
}

/**
 * The API stores naive UTC timestamps ("2026-12-19T16:19:04"). `new Date()`
 * would treat those as local time, so attach the Z explicitly before parsing.
 */
export function parseApiDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  // Date-only strings are calendar dates, not timestamps: pin to UTC midnight
  // so campus-time formatting (Asia/Kolkata) keeps the same calendar day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00Z`);
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(value);
  return new Date(hasZone ? value : `${value}Z`);
}

function istFormatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-IN", { timeZone: CAMPUS_TIME_ZONE, ...options });
}

/** "Sat, 19 Dec" in campus time. */
export function formatIstDate(value: string | Date, options: { year?: boolean } = {}): string {
  return istFormatter({
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(options.year ? { year: "numeric" } : {}),
  }).format(parseApiDate(value));
}

/** "20:00" -> "8:00 pm" style time in campus time. */
export function formatIstTime(value: string | Date): string {
  const parts = istFormatter({
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(parseApiDate(value));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")} ${get("dayPeriod").toLowerCase()}`;
}

/** "Sat, 19 Dec · 8:00 pm" in campus time. */
export function formatIstDateTime(value: string | Date, options: { year?: boolean } = {}): string {
  return `${formatIstDate(value, options)} · ${formatIstTime(value)}`;
}

const WEEKDAYS_LONG = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export function weekdayName(weekday: number): string {
  return WEEKDAYS_LONG[((weekday % 7) + 7) % 7];
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}

/** Parse a YYYY-MM-DD date string without timezone drift. */
export function parseIsoDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

/** YYYY-MM-DD for a local Date. */
export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Add days to a YYYY-MM-DD calendar date without timezone drift. */
export function addDaysIso(value: string, days: number): string {
  const date = parseIsoDate(value);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetweenIso(from: string, to: string): number {
  const ms = parseIsoDate(to).getTime() - parseIsoDate(from).getTime();
  return Math.round(ms / 86_400_000);
}

/** Monday-first weekday index: Monday = 0 … Sunday = 6 (matches the API). */
export function mondayFirstWeekday(value: string): number {
  return (parseIsoDate(value).getDay() + 6) % 7;
}

/** Calendar day labels for YYYY-MM-DD dates, rendered in the viewer's locale. */
export function formatCalendarDay(value: string): { weekday: string; day: string } {
  const date = parseIsoDate(value);
  return {
    weekday: new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(date),
    day: String(date.getDate()),
  };
}

/** Today's YYYY-MM-DD calendar date in campus time (Asia/Kolkata), not the browser's zone. */
export function campusTodayIso(): string {
  const parts = istFormatter({ year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(
    new Date(),
  );
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** "December 2026" for a YYYY-MM-DD date (used in pause-limit copy). */
export function formatMonthYear(value: string): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(
    parseIsoDate(value),
  );
}

/** "Monday, 21 December" for a YYYY-MM-DD calendar date. */
export function formatCalendarDayFull(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(parseIsoDate(value));
}
