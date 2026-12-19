import { useId, useState, type ReactNode } from "react";

import { AiModeBadge } from "../components/AiModeBadge";
import { Button } from "../components/Button";
import { CalendarStrip, type CalendarStripDay } from "../components/CalendarStrip";
import { Card } from "../components/Card";
import { Chip, type ChipTone } from "../components/Chip";
import { ConfirmSheet } from "../components/ConfirmSheet";
import { DietDot } from "../components/DietDot";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { MessCalendar, type MessCalendarEntry } from "../components/MessCalendar";
import { NutritionRow } from "../components/NutritionRow";
import { PriceTag } from "../components/PriceTag";
import { ProgressTiers } from "../components/ProgressTiers";
import { QRCard } from "../components/QRCard";
import { RatingBadge } from "../components/RatingBadge";
import { RatingInput, type RatingLabels } from "../components/RatingInput";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import { SourceBadge } from "../components/SourceBadge";
import { TextField } from "../components/TextField";
import { ThemeToggle } from "../components/ThemeToggle";
import type { DropProgress, Rating, Tier } from "../lib/api";
import { SLOT_LABEL } from "../lib/calendar";
import {
  addDaysIso,
  formatBps,
  formatCalendarDay,
  formatCalendarDayFull,
  formatIstDate,
  formatIstDateTime,
  formatPaise,
  formatPaiseDelta,
  formatProteinPerRupee,
  mondayFirstWeekday,
} from "../lib/format";

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="scroll-mt-20 space-y-3 border-t border-border pt-6 first:border-t-0 first:pt-0"
    >
      <div>
        <h2 id={id} className="font-display text-xl font-semibold text-text">
          {title}
        </h2>
        {note && <p className="mt-1 text-sm leading-relaxed text-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Label({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-wide text-muted">{children}</p>
  );
}

const TOKENS = [
  "primary",
  "primary-ink",
  "bg",
  "surface",
  "surface-2",
  "text",
  "muted",
  "border",
  "success",
  "warning",
  "danger",
  "veg",
  "nonveg",
];

const TIERS: Tier[] = [
  { min_participants: 3, discount_paise: 1000 },
  { min_participants: 6, discount_paise: 2000 },
  { min_participants: 10, discount_paise: 3500 },
];

const PROGRESS_STATES: Array<{ label: string; participants: number; progress: DropProgress }> = [
  {
    label: "No tier unlocked yet (2 joined)",
    participants: 2,
    progress: { current_tier_paise: 0, next_tier_paise: 1000, participants_needed: 1 },
  },
  {
    label: "Tier 2 next (6 joined)",
    participants: 6,
    progress: { current_tier_paise: 2000, next_tier_paise: 3500, participants_needed: 4 },
  },
  {
    label: "All tiers unlocked (10 joined)",
    participants: 10,
    progress: { current_tier_paise: 3500, next_tier_paise: null, participants_needed: 0 },
  },
];

const STRIP_DATES = Array.from({ length: 7 }, (_, index) => addDaysIso("2026-12-21", index));

const STRIP_DAYS: CalendarStripDay[] = [
  {
    date: STRIP_DATES[0],
    entries: [
      { slot: "lunch", status: "delivered" },
      { slot: "dinner", status: "scheduled" },
    ],
  },
  {
    date: STRIP_DATES[1],
    entries: [
      { slot: "lunch", status: "skipped" },
      { slot: "dinner", status: "scheduled" },
    ],
  },
  {
    date: STRIP_DATES[2],
    entries: [
      { slot: "lunch", status: "paused" },
      { slot: "dinner", status: "paused" },
    ],
  },
  {
    date: STRIP_DATES[3],
    entries: [
      { slot: "lunch", status: "delivered" },
      { slot: "dinner", status: "delivered" },
    ],
  },
  {
    date: STRIP_DATES[4],
    entries: [
      { slot: "lunch", status: "missed" },
      { slot: "dinner", status: "scheduled" },
    ],
  },
  { date: STRIP_DATES[5], entries: [] },
  { date: STRIP_DATES[6], entries: [{ slot: "lunch", status: "scheduled" }] },
];

const CALENDAR_ENTRIES: MessCalendarEntry[] = [
  { id: 1, date: "2026-12-21", slot: "lunch", mealName: "Dal Tadka Thali", status: "delivered" },
  {
    id: 2,
    date: "2026-12-21",
    slot: "dinner",
    mealName: "Mix Veg Roti Combo",
    status: "scheduled",
    canSkip: true,
  },
  {
    id: 3,
    date: "2026-12-22",
    slot: "lunch",
    mealName: "Dal Tadka Thali",
    status: "skipped",
    creditPaise: 8100,
  },
  {
    id: 4,
    date: "2026-12-22",
    slot: "dinner",
    mealName: "Mix Veg Roti Combo",
    status: "scheduled",
    canSkip: true,
  },
  { id: 5, date: "2026-12-23", slot: "lunch", mealName: "Dal Tadka Thali", status: "paused" },
  { id: 6, date: "2026-12-23", slot: "dinner", mealName: "Mix Veg Roti Combo", status: "paused" },
  { id: 7, date: "2026-12-24", slot: "lunch", mealName: "Dal Tadka Thali", status: "delivered" },
  { id: 8, date: "2026-12-24", slot: "dinner", mealName: "Mix Veg Roti Combo", status: "missed" },
  {
    id: 9,
    date: "2026-12-25",
    slot: "lunch",
    mealName: "Dal Tadka Thali",
    status: "scheduled",
    canSkip: false,
  },
  {
    id: 10,
    date: "2026-12-25",
    slot: "dinner",
    mealName: "Mix Veg Roti Combo",
    status: "scheduled",
    canSkip: false,
  },
];

const RATED: Rating = { display: "3.8", score: 3.82, review_count: 15, is_new: false };
const NEW_RATING: Rating = { display: "New", score: null, review_count: 2, is_new: true };

const TASTE_LABELS: RatingLabels = ["Bland", "Could be better", "Decent", "Tasty", "Delicious"];
const PORTION_LABELS: RatingLabels = ["Too small", "Small", "Okay", "Filling", "Very filling"];
const VALUE_LABELS: RatingLabels = ["Overpriced", "Pricey", "Fair", "Good value", "Great value"];

export default function StyleguidePage() {
  const [dietFilter, setDietFilter] = useState<"veg" | "egg" | "nonveg">("veg");
  const [mealFilter, setMealFilter] = useState<string | null>("lunch");
  const [stripDate, setStripDate] = useState<string>("2026-12-22");
  const [calendarDate, setCalendarDate] = useState<string>("2026-12-22");
  const [taste, setTaste] = useState(4);
  const [portion, setPortion] = useState(0);
  const [value, setValue] = useState(0);
  const [name, setName] = useState("Aarav Sharma");
  const [email, setEmail] = useState("aarav@gmail.com");
  const [retryCount, setRetryCount] = useState(0);
  const [pendingSkip, setPendingSkip] = useState<MessCalendarEntry | null>(null);
  const [sheetPreviewOpen, setSheetPreviewOpen] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get("sheet") === "1",
  );

  const sheetOpen = pendingSkip !== null || sheetPreviewOpen;
  const sheetTitle = pendingSkip
    ? `Skip ${SLOT_LABEL[pendingSkip.slot].toLowerCase()} on ${formatCalendarDayFull(pendingSkip.date)}?`
    : "Skip lunch on Tue 22 Dec?";
  const sheetDescription = pendingSkip
    ? `You're about to skip "${pendingSkip.mealName}". In the real flow this sheet shows the exact wallet credit returned by the backend before you confirm; here it is a styleguide preview.`
    : "Skip lunch on Tue 22 Dec: you'll get ₹81 wallet credit. The credit is decided by the skip rule on the backend, never by the frontend.";

  function closeSheet() {
    setPendingSkip(null);
    setSheetPreviewOpen(false);
  }

  const dietTones: Array<{ tone: ChipTone; label: string; value: "veg" | "egg" | "nonveg" }> = [
    { tone: "veg", label: "Veg", value: "veg" },
    { tone: "egg", label: "Egg", value: "egg" },
    { tone: "nonveg", label: "Non-veg", value: "nonveg" },
  ];

  return (
    <div className="space-y-8 pb-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Temporary review page
        </p>
        <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
          Styleguide
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          Every core component in every state, laid out for 390px. The AppShell wraps this page
          (header wordmark, bottom tab bar on mobile, footer disclaimer). Use the toggle in the
          header — Auto → Light → Dark — to review both themes.
        </p>
        <div className="flex items-center gap-2 pt-1">
          <ThemeToggle showLabel />
          <SimulatedBadge />
          <AiModeBadge mode="rule_based" />
        </div>
      </header>

      <Section
        title="Colour tokens"
        note="CSS variables --cb-* (hex values from DESIGN_SYSTEM.md) mirrored as RGB triplets for Tailwind opacity modifiers. Dark mode follows prefers-color-scheme unless overridden by data-theme."
      >
        <ul className="grid grid-cols-3 gap-2">
          {TOKENS.map((token) => (
            <li key={token} className="rounded-input border border-border bg-surface p-2">
              <div
                className="h-8 w-full rounded-[6px] border border-border"
                style={{ backgroundColor: `var(--cb-${token})` }}
              />
              <p className="mt-1.5 text-[11px] font-medium text-text">--cb-{token}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Typography"
        note="Fraunces 600 for display headings, Inter 400/500/600 for UI and body; prices and nutrition use tabular numerals (.num). Scale: 12 / 14 / 16 / 20 / 24 / 32."
      >
        <div className="space-y-2 rounded-card border border-border bg-surface p-4">
          <p className="font-display text-[32px] font-semibold leading-tight text-text">
            Eat well, spend less
          </p>
          <p className="font-display text-2xl font-semibold text-text">Virtual mess, real savings</p>
          <p className="font-display text-xl font-semibold text-text">Campus Drops</p>
          <p className="text-base text-text">Body text at 16px for comfortable reading on a phone.</p>
          <p className="text-sm text-muted">
            Secondary text at 14px explains the detail behind a decision.
          </p>
          <p className="text-xs text-muted">Caption text at 12px for labels and fine print.</p>
          <p className="num text-base font-semibold text-text">
            ₹90.00 · 32 g protein · 520 kcal · 0.40 g/₹
          </p>
        </div>
      </Section>

      <Section title="Buttons" note="Variants × sizes, loading and disabled. Every size keeps a 44px minimum tap target.">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button loading>Loading</Button>
            <Button variant="secondary" loading>
              Loading
            </Button>
            <Button disabled>Disabled</Button>
          </div>
          <Button fullWidth>Full width primary</Button>
        </div>
      </Section>

      <Section title="Cards" note="Radius 12, 1px border, optional soft shadow on raised surfaces.">
        <Card>
          <p className="text-sm font-medium text-text">Default card</p>
          <p className="mt-1 text-sm text-muted">Surface with 16px padding and a subtle border.</p>
        </Card>
        <Card raised>
          <p className="text-sm font-medium text-text">Raised card</p>
          <p className="mt-1 text-sm text-muted">Adds the soft shadow for emphasis.</p>
        </Card>
        <Card padded={false} className="px-4 py-2">
          <p className="text-sm text-muted">Card without default padding.</p>
        </Card>
      </Section>

      <Section
        title="Chips & diet dots"
        note="Static tags, filter chips (aria-pressed, 44px tall), diet chips with a colour dot (never colour alone — the label is text), and the square-dot diet icon with an accessible label."
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Chip>North Indian</Chip>
            <Chip>High protein</Chip>
            <Chip>Under ₹100</Chip>
            <Chip tone="veg">Veg</Chip>
            <Chip tone="nonveg">Non-veg</Chip>
            <Chip tone="egg">Egg</Chip>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {dietTones.map((item) => (
              <Chip
                key={item.value}
                tone={item.tone}
                selected={dietFilter === item.value}
                onClick={() => setDietFilter(item.value)}
              >
                {item.label}
              </Chip>
            ))}
            <Chip
              selected={mealFilter === "lunch"}
              onClick={() => setMealFilter(mealFilter === "lunch" ? null : "lunch")}
            >
              Lunch only
            </Chip>
            <Chip disabled>Disabled chip</Chip>
          </div>
          <div className="flex flex-wrap items-center gap-4 rounded-card border border-border bg-surface p-3">
            <DietDot diet="veg" />
            <DietDot diet="veg" withLabel />
            <DietDot diet="egg" size="sm" />
            <DietDot diet="egg" withLabel />
            <DietDot diet="nonveg" />
            <DietDot diet="nonveg" withLabel />
          </div>
        </div>
      </Section>

      <Section
        title="PriceTag"
        note="Formats integer paise to ₹ in the UI layer with tabular numerals. Sizes, muted, struck-through original price and explicit decimals."
      >
        <div className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface p-4">
          <PriceTag paise={9000} size="sm" />
          <PriceTag paise={9550} />
          <PriceTag paise={18050} size="lg" />
          <PriceTag paise={12000} muted strikeThrough />
          <PriceTag paise={9000} showDecimals />
        </div>
        <Card className="flex items-baseline justify-between gap-2">
          <span className="text-sm text-muted">Mix Veg Roti Combo</span>
          <span className="flex items-baseline gap-2">
            <PriceTag paise={9500} muted strikeThrough size="sm" />
            <PriceTag paise={8550} size="md" />
          </span>
        </Card>
      </Section>

      <Section
        title="NutritionRow & SourceBadge"
        note="Calories / protein / carbs / fat with an explicit source label. Null protein renders as an em dash — never guessed. Estimates are visibly marked."
      >
        <Card className="space-y-2">
          <Label>Provider data, protein known</Label>
          <NutritionRow calories={520} proteinG={32} carbsG={60} fatG={16} source="provider" />
        </Card>
        <Card className="space-y-2">
          <Label>Estimated, protein known</Label>
          <NutritionRow calories={420} proteinG={14} carbsG={58} fatG={12} source="estimate" />
        </Card>
        <Card className="space-y-2">
          <Label>Protein unknown (null)</Label>
          <NutritionRow calories={180} proteinG={null} carbsG={34} fatG={4} source="estimate" />
        </Card>
        <div className="flex flex-wrap items-center gap-2">
          <SourceBadge source="provider" />
          <SourceBadge source="estimate" />
        </div>
      </Section>

      <Section
        title="RatingBadge"
        note="Bayesian campus rating, or “New” when a provider has fewer than 3 published reviews. The accessible label spells out the score and count."
      >
        <div className="flex flex-wrap items-center gap-2">
          <RatingBadge rating={RATED} />
          <RatingBadge rating={RATED} size="sm" />
          <RatingBadge rating={RATED} showCount={false} />
          <RatingBadge rating={NEW_RATING} />
          <RatingBadge rating={{ display: "New", score: null, review_count: 0, is_new: true }} />
          <RatingBadge rating={null} />
        </div>
      </Section>

      <Section
        title="RatingInput"
        note="1–5 tap stars with labels (tap target 44×44, radiogroup with arrow keys). Shown untouched, selected, in error and disabled."
      >
        <Card className="space-y-4">
          <RatingInput
            label="Taste"
            value={taste}
            onChange={setTaste}
            labels={TASTE_LABELS}
            hint="Selected state — tap another star or use the arrow keys."
            required
          />
          <RatingInput
            label="Portion"
            value={portion}
            onChange={setPortion}
            labels={PORTION_LABELS}
            hint="Untouched state."
          />
          <RatingInput
            label="Value"
            value={value}
            onChange={setValue}
            labels={VALUE_LABELS}
            error="Choose a value rating (1–5)."
          />
          <RatingInput
            label="Taste (disabled)"
            value={3}
            onChange={() => undefined}
            labels={TASTE_LABELS}
            hint="Locked after the review is submitted."
            disabled
          />
        </Card>
      </Section>

      <Section
        title="ProgressTiers"
        note="Drop unlock progress with tier markers. Current tier, next tier and participants-needed all come from the engine via the API."
      >
        {PROGRESS_STATES.map((state) => (
          <Card key={state.label} className="space-y-3">
            <Label>{state.label}</Label>
            <ProgressTiers
              participantsCount={state.participants}
              tiers={TIERS}
              progress={state.progress}
            />
          </Card>
        ))}
      </Section>

      <Section
        title="CalendarStrip"
        note="One column per day: weekday, date and a coloured dot per meal. Statuses shown: scheduled, skipped, paused, delivered, missed and a day with no meals. Colour is backed by the accessible label."
      >
        <Card className="space-y-3">
          <CalendarStrip days={STRIP_DAYS} selectedDate={stripDate} onSelectDate={setStripDate} />
          <p className="text-xs text-muted">
            Selected: <span className="font-medium text-text">{formatCalendarDayFull(stripDate)}</span>{" "}
            (pressed state has an outline and tint, not just colour).
          </p>
        </Card>
      </Section>

      <Section
        title="MessCalendar"
        note="Term calendar with scheduled, skipped, paused, delivered and missed meals. Selecting a day lists its meals; a skipped meal shows the backend's credit, and a scheduled meal offers Skip (which opens the confirm sheet here)."
      >
        <MessCalendar
          title="21 – 26 December"
          entries={CALENDAR_ENTRIES}
          selectedDate={calendarDate}
          onSelectDate={setCalendarDate}
          onSkip={(entry) => setPendingSkip(entry)}
        />
        <div className="space-y-2">
          <Label>Empty state</Label>
          <MessCalendar entries={[]} />
        </div>
      </Section>

      <Section
        title="Badges"
        note="SimulatedBadge marks any simulated flow (payments, delivery, verification). AiModeBadge shows whether an AI feature used Gemini or the deterministic rule-based fallback."
      >
        <div className="flex flex-wrap items-center gap-2">
          <SimulatedBadge />
          <SimulatedBadge label="Simulated payment" />
          <AiModeBadge mode="ai_assisted" />
          <AiModeBadge mode="rule_based" />
        </div>
        <Card className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-text">Drop delivery status</span>
          <span className="flex items-center gap-2">
            <span className="rounded-full border border-border bg-surface-2 px-2.5 py-1 text-xs font-medium text-text">
              Ready for pickup
            </span>
            <SimulatedBadge />
          </span>
        </Card>
      </Section>

      <Section
        title="Loading, empty and error states"
        note="Every data view implements all four: loading skeleton, empty state, error state with retry, and loaded content."
      >
        <div className="space-y-2">
          <Label>Loading — skeletons</Label>
          <Card className="space-y-3" aria-busy="true" aria-label="Loading example">
            <div className="flex items-center gap-3">
              <Skeleton className="h-12 w-12" rounded="full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
            <Skeleton className="h-20 w-full" rounded="card" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </Card>
        </div>

        <div className="space-y-2">
          <Label>Empty — with call to action</Label>
          <EmptyState
            title="No meals saved yet"
            description="When you build a plan or join a drop, your meals will show up here."
            action={
              <Button size="sm" variant="secondary">
                Browse providers
              </Button>
            }
          />
          <EmptyState title="Nothing here yet" />
        </div>

        <div className="space-y-2">
          <Label>Error — with retry</Label>
          <ErrorState onRetry={() => setRetryCount((count) => count + 1)} />
          <ErrorState
            title="Couldn't load this drop"
            message="This drop may have closed. Refresh to see the latest status."
            code="DROP_CLOSED"
            onRetry={() => setRetryCount((count) => count + 1)}
            retryLabel="Refresh"
          />
          {retryCount > 0 && (
            <p className="text-xs text-muted" role="status">
              Retry tapped {retryCount} {retryCount === 1 ? "time" : "times"}.
            </p>
          )}
        </div>
      </Section>

      <Section
        title="QRCard"
        note="Client-side QR for drop collection (no server image). The tile stays white with dark modules so it scans in dark mode."
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <Label>Collection pass</Label>
          <SimulatedBadge />
        </div>
        <QRCard
          value="campusbite://collect/drop/2/student/1"
          title="Drop collection pass"
          subtitle="Spice Route Cloud Kitchen · Main Gate Pickup Desk"
          caption="Show this at the pickup desk. Collection is simulated in this prototype."
        />
        <div className="space-y-2">
          <Label>No code yet</Label>
          <QRCard value="" title="Drop collection pass" />
        </div>
      </Section>

      <Section
        title="Text fields"
        note="Visible labels, helper text and inline errors with aria-invalid — never placeholder-only."
      >
        <Card className="space-y-4">
          <TextField
            label="Full name"
            value={name}
            onChange={setName}
            hint="Shown on your reviews and drop orders."
            required
          />
          <TextField
            label="College email"
            type="email"
            value={email}
            onChange={setEmail}
            error="Use your college email ending in @dronacharya.edu.example."
          />
          <TextField
            label="Campus"
            value="Dronacharya College of Engineering"
            onChange={() => undefined}
            hint="Disabled example."
            disabled
          />
        </Card>
      </Section>

      <Section
        title="ConfirmSheet"
        note="Bottom-sheet confirmation for destructive actions (skip, pause). It traps focus, closes on Escape or backdrop, and restores focus to the trigger. The description must state the exact consequence before confirming."
      >
        <Card className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setSheetPreviewOpen(true)}>
            Open confirm sheet
          </Button>
          <span className="text-xs text-muted">Also opened by the Skip button in MessCalendar.</span>
        </Card>
      </Section>

      <Section
        title="ThemeToggle"
        note="Cycles Auto (follow the system) → Light → Dark and persists the choice."
      >
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <ThemeToggle showLabel />
        </div>
      </Section>

      <Section
        title="Formatters"
        note="All money values arrive from the API in integer paise and are formatted only here. API timestamps are naive UTC, rendered in campus time (Asia/Kolkata)."
      >
        <Card>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            {[
              ["formatPaise(9000)", formatPaise(9000)],
              ["formatPaise(9550)", formatPaise(9550)],
              ["formatPaise(18050, { showDecimals: true })", formatPaise(18050, { showDecimals: true })],
              ["formatPaiseDelta(-1000)", formatPaiseDelta(-1000)],
              ["formatProteinPerRupee(0.4)", formatProteinPerRupee(0.4)],
              ["formatBps(1000)", formatBps(1000)],
              ["formatBps(500)", formatBps(500)],
              ["formatCalendarDay('2026-12-21')", `${formatCalendarDay("2026-12-21").weekday} ${formatCalendarDay("2026-12-21").day}`],
              ["mondayFirstWeekday('2026-12-21')", String(mondayFirstWeekday("2026-12-21"))],
              ["formatIstDate('2026-12-19T16:19:04')", formatIstDate("2026-12-19T16:19:04")],
              ["formatIstDateTime('2026-12-19T16:19:04')", formatIstDateTime("2026-12-19T16:19:04")],
            ].map(([call, result]) => (
              <div key={call} className="contents">
                <dt className="font-mono text-xs text-muted">{call}</dt>
                <dd className="num text-right text-sm font-medium text-text">{result}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </Section>

      <ConfirmSheet
        open={sheetOpen}
        title={sheetTitle}
        description={sheetDescription}
        breakdown={[
          { label: "Wallet credit", value: "+₹81", tone: "positive" },
          { label: "Wallet after skip", value: "₹162" },
        ]}
        confirmLabel="Skip meal"
        cancelLabel="Keep meal"
        onConfirm={closeSheet}
        onCancel={closeSheet}
      />
    </div>
  );
}
