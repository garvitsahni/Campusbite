import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ConfirmSheet } from "../components/ConfirmSheet";
import { EmptyState } from "../components/EmptyState";
import { ErrorState } from "../components/ErrorState";
import { ChevronRightIcon } from "../components/Icons";
import { SimulatedBadge } from "../components/SimulatedBadge";
import { Skeleton } from "../components/Skeleton";
import {
  api,
  type Drop,
  type DropStatus,
  type OpsHeldReview,
  type OpsOrdersPoint,
  type OpsPilotMetric,
  type OpsProviderRating,
} from "../lib/api";
import { cx } from "../lib/cx";
import {
  DROP_STATUS_CLASS,
  DROP_STATUS_LABEL,
  NEXT_DROP_STATUS,
} from "../lib/drops";
import { describeError, errorCode } from "../lib/errors";
import {
  formatIstDateTime,
  formatPaise,
  parseIsoDate,
  pluralize,
} from "../lib/format";

const STATUS_ORDER: Record<DropStatus, number> = {
  open: 0,
  locked: 1,
  ready: 2,
  collected: 3,
};

// Charts read the design tokens at render time, so light/dark themes stay in sync.
const CHART = {
  primary: "rgb(var(--cb-primary-rgb))",
  success: "rgb(var(--cb-success-rgb))",
  warning: "rgb(var(--cb-warning-rgb))",
  border: "rgb(var(--cb-border-rgb))",
  surface: "rgb(var(--cb-surface-rgb))",
  text: "rgb(var(--cb-text-rgb))",
  muted: "rgb(var(--cb-muted-rgb))",
} as const;

function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(
    parseIsoDate(iso),
  );
}

function formatDayLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(parseIsoDate(iso));
}

interface OrdersTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: OpsOrdersPoint }>;
}

function OrdersTooltip({ active, payload }: OrdersTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  const rows: Array<[string, number]> = [
    ["Orders placed", point.orders],
    ["Delivered", point.delivered],
    ["Skipped meals", point.skipped],
    ["Missed meals", point.missed],
  ];
  return (
    <div className="rounded-card border border-border bg-surface px-3 py-2 text-xs shadow-soft">
      <p className="font-semibold text-text">{formatDayLabel(point.date)}</p>
      <dl className="mt-1 space-y-0.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-4">
            <dt className="text-muted">{label}</dt>
            <dd className="num font-medium text-text">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ChartHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="min-w-0">
      <h2 className="text-lg font-semibold leading-snug text-text">{title}</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">{description}</p>
    </div>
  );
}

function formatPilotValue(metric: OpsPilotMetric): string {
  if (metric.format === "paise") return formatPaise(metric.value);
  if (metric.format === "percent") return `${metric.value.toFixed(1)}%`;
  return metric.value.toFixed(2);
}

function PilotMetricsCard({ metrics }: { metrics: OpsPilotMetric[] }) {
  return (
    <Card className="min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <ChartHeading
            title="Pilot metrics"
            description="Seeded demo data, not live transactions. Each value is derived only from database rows and shows its formula and underlying counts."
          />
        </div>
        <SimulatedBadge />
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <li
            key={metric.key}
            className="flex min-w-0 flex-col rounded-card border border-border bg-surface-2/40 p-3.5"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              {metric.label}
            </p>
            <p className="num mt-2 break-words font-display text-[28px] font-semibold leading-none text-text">
              {formatPilotValue(metric)}
            </p>
            <p className="mt-1 text-[11px] text-muted">{metric.unit}</p>
            <p className="mt-3 break-words text-[11px] leading-relaxed text-muted">
              <span className="font-medium text-text">Formula:</span> {metric.formula}
            </p>
            <dl className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted">
              {Object.entries(metric.counts).map(([key, value]) => (
                <div key={key} className="flex min-w-0 items-center gap-1">
                  <dt className="break-all">{key}</dt>
                  <dd className="num font-medium text-text">{value}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function GaugeCard({
  label,
  value,
  hint,
  color,
}: {
  label: string;
  value: number;
  hint: string;
  color: string;
}) {
  const data = [{ name: label, value }];
  return (
    <Card className="flex min-w-0 flex-col">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <div
        className="relative mx-auto mt-2 h-36 w-full max-w-[190px]"
        role="img"
        aria-label={`${label}: ${value.toFixed(1)}%`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            data={data}
            innerRadius="74%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
          >
            <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
            <RadialBar
              dataKey="value"
              cornerRadius={10}
              fill={color}
              background={{ fill: CHART.border }}
              isAnimationActive={false}
            />
          </RadialBarChart>
        </ResponsiveContainer>
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          aria-hidden="true"
        >
          <span className="num font-display text-[26px] font-semibold leading-none text-text">
            {value.toFixed(1)}%
          </span>
        </div>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted">{hint}</p>
    </Card>
  );
}

function DropsSkeleton() {
  return (
    <div className="space-y-2" role="status" aria-label="Loading drops" aria-busy="true">
      {[0, 1, 2, 3].map((key) => (
        <div
          key={key}
          className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-4"
        >
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-11 w-32" rounded="full" />
        </div>
      ))}
    </div>
  );
}

function ModerationSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading moderation queue" aria-busy="true">
      {[0, 1, 2].map((key) => (
        <div key={key} className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-5 w-24" rounded="full" />
          </div>
          <Skeleton className="mt-3 h-3 w-full" />
          <Skeleton className="mt-2 h-3 w-2/3" />
        </div>
      ))}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading ops metrics" aria-busy="true">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="rounded-card border border-border bg-surface p-4">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="mx-auto mt-4 h-28 w-28" rounded="full" />
            <Skeleton className="mt-4 h-3 w-full" />
            <Skeleton className="mt-2 h-3 w-2/3" />
          </div>
        ))}
      </div>
      <div className="rounded-card border border-border bg-surface p-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-4 h-56 w-full" rounded="card" />
      </div>
    </div>
  );
}

function HeldReviewItem({ review }: { review: OpsHeldReview }) {
  return (
    <li className="rounded-card border border-warning/40 bg-warning/5 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium leading-snug text-text">{review.meal_name}</p>
          <p className="mt-0.5 text-xs text-muted">
            {review.provider_name} <span aria-hidden="true">·</span> {review.student_name}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-warning/50 bg-surface px-2.5 py-0.5 text-[11px] font-medium text-text">
          Held for safety
        </span>
      </div>
      {review.text && <p className="mt-2 text-sm leading-relaxed text-text">{review.text}</p>}
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Report: {review.report_reason ?? "Awaiting moderator triage"}
        {review.reported_at ? ` · ${formatIstDateTime(review.reported_at)}` : ""}
      </p>
      <p className="num mt-1.5 text-xs leading-relaxed text-muted">
        Taste {review.taste}/5 <span aria-hidden="true">·</span> Portion {review.portion}/5{" "}
        <span aria-hidden="true">·</span> Value {review.value}/5 <span aria-hidden="true">·</span>{" "}
        Submitted {formatIstDateTime(review.created_at)}
      </p>
    </li>
  );
}

/** Ops page: read-only pilot metrics, moderation queue and simulated drop controls. */
export default function OpsPage() {
  const queryClient = useQueryClient();
  const [pendingDrop, setPendingDrop] = useState<Drop | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const metricsQuery = useQuery({
    queryKey: ["ops", "metrics"],
    queryFn: ({ signal }) => api.getOpsMetrics(signal),
  });

  const moderationQuery = useQuery({
    queryKey: ["ops", "moderation"],
    queryFn: ({ signal }) => api.getOpsModeration(signal),
  });

  const dropsQuery = useQuery({
    queryKey: ["ops", "drops"],
    queryFn: ({ signal }) => api.getDrops({}, signal),
  });

  const advanceMutation = useMutation({
    mutationFn: (dropId: number) => api.advanceDrop(dropId),
    onSuccess: (updated) => {
      setPendingDrop(null);
      setFeedback({
        tone: "success",
        text: `Drop #${updated.id} (${updated.provider_name}) is now ${DROP_STATUS_LABEL[updated.status].toLowerCase()}. This status change is simulated.`,
      });
      queryClient.setQueryData<Drop[]>(["ops", "drops"], (current) =>
        current?.map((drop) => (drop.id === updated.id ? updated : drop)),
      );
      void queryClient.invalidateQueries({ queryKey: ["drops"] });
      void queryClient.invalidateQueries({ queryKey: ["drop", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["ops", "metrics"] });
      void queryClient.invalidateQueries({ queryKey: ["ops", "moderation"] });
    },
    onError: (error) => {
      setPendingDrop(null);
      setFeedback({
        tone: "error",
        text: [errorCode(error), describeError(error)].filter(Boolean).join(": "),
      });
      void queryClient.invalidateQueries({ queryKey: ["ops", "drops"] });
    },
  });

  const drops = [...(dropsQuery.data ?? [])].sort((a, b) => {
    const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (byStatus !== 0) return byStatus;
    return a.cutoff_at.localeCompare(b.cutoff_at) || a.id - b.id;
  });

  const metrics = metricsQuery.data;
  const moderation = moderationQuery.data;
  const ratedProviders = [...(metrics?.average_rating_by_provider ?? [])]
    .filter((provider): provider is OpsProviderRating & { rating: number } =>
      provider.rating !== null,
    )
    .sort((a, b) => b.rating - a.rating || a.provider_id - b.provider_id);
  const unratedProviders = (metrics?.average_rating_by_provider ?? []).filter(
    (provider) => provider.rating === null,
  );

  const nextStatus = pendingDrop ? NEXT_DROP_STATUS[pendingDrop.status] : null;

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Pilot operations
          </p>
          <h1 className="font-display text-[32px] font-semibold leading-tight text-text">
            Ops dashboard
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            Read-only pilot metrics from seeded campus history, plus the food-safety
            moderation queue and simulated drop status controls.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-muted">
          Admin only
        </span>
      </header>

      {feedback && (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={cx(
            "flex items-start justify-between gap-3 rounded-card border px-4 py-3 text-sm leading-relaxed text-text",
            feedback.tone === "success"
              ? "border-success/40 bg-success/5"
              : "border-danger/40 bg-danger/5",
          )}
        >
          <p className="min-w-0">{feedback.text}</p>
          <button
            type="button"
            onClick={() => setFeedback(null)}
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
        </div>
      )}

      {metricsQuery.isPending ? (
        <DashboardSkeleton />
      ) : metricsQuery.isError ? (
        <ErrorState
          title="Couldn't load ops metrics"
          message={describeError(metricsQuery.error)}
          code={errorCode(metricsQuery.error)}
          onRetry={() => void metricsQuery.refetch()}
        />
      ) : metrics ? (
        <div className="space-y-4">
          <PilotMetricsCard metrics={metrics.pilot.metrics} />

          {metrics.orders_per_day.length === 0 ? (
            <EmptyState
              title="No history yet"
              description="Re-seed the database to generate 30 days of orders and subscription history."
            />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <GaugeCard
                  label="Subscription utilization"
                  value={metrics.subscription_utilization_pct}
                  color={CHART.success}
                  hint="Delivered meal instances as a share of completed subscription meals (delivered, skipped, missed or paused)."
                />
                <GaugeCard
                  label="Skip rate"
                  value={metrics.skip_rate_pct}
                  color={CHART.warning}
                  hint="Skipped meal instances as a share of the same completed subscription meals."
                />
                <GaugeCard
                  label="Drop fill rate"
                  value={metrics.drop_fill_rate_pct}
                  color={CHART.primary}
                  hint="Group drops that reached at least the first participant discount tier."
                />
                <Card className="flex min-w-0 flex-col justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Held for safety
                  </p>
                  <div className="py-5 text-center">
                    <p className="num font-display text-[56px] font-semibold leading-none text-text">
                      {metrics.held_reviews_count}
                    </p>
                    <p className="mt-2 text-xs text-muted">
                      {pluralize(metrics.held_reviews_count, "review")} in the moderation queue
                    </p>
                  </div>
                  <p className="text-xs leading-relaxed text-muted">
                    Safety-flagged reviews are never published or counted in provider ratings
                    until triaged.
                  </p>
                </Card>
              </div>

              <Card className="min-w-0">
                <ChartHeading
                  title="Orders per day"
                  description={`Orders placed per calendar day over the last ${metrics.orders_per_day.length} days. Hover a bar for delivered, skipped and missed counts.`}
                />
                <div className="mt-4 h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={metrics.orders_per_day}
                      margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={CHART.border}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatShortDate}
                        tick={{ fill: CHART.muted, fontSize: 11 }}
                        tickLine={false}
                        axisLine={{ stroke: CHART.border }}
                        interval="preserveStartEnd"
                        minTickGap={28}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: CHART.muted, fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                        width={40}
                      />
                      <Tooltip
                        content={<OrdersTooltip />}
                        cursor={{ fill: CHART.border, fillOpacity: 0.35 }}
                      />
                      <Bar
                        dataKey="orders"
                        name="Orders"
                        fill={CHART.primary}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={24}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <div className="grid gap-4 lg:grid-cols-5">
                <Card className="min-w-0 lg:col-span-3">
                  <ChartHeading
                    title="Average Bayesian rating by provider"
                    description="Published student reviews only, shrunk toward the campus mean. Providers under 3 published reviews show as New and are not charted."
                  />
                  {ratedProviders.length === 0 ? (
                    <EmptyState
                      className="mt-4"
                      title="No rated providers yet"
                      description="Providers need at least 3 published reviews before they appear on this chart."
                    />
                  ) : (
                    <div className="mt-4 h-[400px] w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={ratedProviders}
                          layout="vertical"
                          margin={{ top: 4, right: 28, bottom: 4, left: 8 }}
                          barCategoryGap="26%"
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={CHART.border}
                            horizontal={false}
                          />
                          <XAxis
                            type="number"
                            domain={[0, 5]}
                            ticks={[0, 1, 2, 3, 4, 5]}
                            tick={{ fill: CHART.muted, fontSize: 11 }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            type="category"
                            dataKey="provider_name"
                            width={165}
                            tick={{ fill: CHART.text, fontSize: 11 }}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={(value: string) =>
                              value.length > 22 ? `${value.slice(0, 21)}…` : value
                            }
                          />
                          <Tooltip
                            cursor={{ fill: CHART.border, fillOpacity: 0.35 }}
                            contentStyle={{
                              backgroundColor: CHART.surface,
                              borderColor: CHART.border,
                              borderRadius: 12,
                              fontSize: 12,
                            }}
                            labelStyle={{ color: CHART.text, fontWeight: 600 }}
                            itemStyle={{ color: CHART.text }}
                            formatter={(value) => [
                              `${Number(value).toFixed(2)} / 5`,
                              "Bayesian rating",
                            ]}
                          />
                          <Bar
                            dataKey="rating"
                            name="Bayesian rating"
                            fill={CHART.primary}
                            radius={[0, 6, 6, 0]}
                            maxBarSize={16}
                            isAnimationActive={false}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                  {unratedProviders.length > 0 && (
                    <div className="mt-4 rounded-card border border-dashed border-border bg-surface-2/50 px-3 py-2.5">
                      <p className="text-xs font-medium text-text">New providers (not charted)</p>
                      <ul className="mt-1 space-y-1">
                        {unratedProviders.map((provider) => (
                          <li
                            key={provider.provider_id}
                            className="flex items-center justify-between gap-3 text-xs text-muted"
                          >
                            <span className="truncate">{provider.provider_name}</span>
                            <span className="num shrink-0">
                              {pluralize(provider.review_count, "review")}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Card>

                <Card className="min-w-0 lg:col-span-2">
                  <ChartHeading
                    title="Pilot snapshot"
                    description="Row counts across the seeded database, all campuses."
                  />
                  <dl className="mt-4 grid grid-cols-2 gap-3">
                    {(
                      [
                        ["Students", metrics.totals.students],
                        ["Providers", metrics.totals.providers],
                        ["Subscriptions", metrics.totals.subscriptions],
                        ["Orders", metrics.totals.orders],
                        ["Meal instances", metrics.totals.meal_instances],
                      ] as Array<[string, number]>
                    ).map(([label, value]) => (
                      <div
                        key={label}
                        className="rounded-card border border-border bg-surface-2/40 px-3 py-2.5"
                      >
                        <dt className="text-xs text-muted">{label}</dt>
                        <dd className="num mt-0.5 font-display text-2xl font-semibold leading-none text-text">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-4 text-xs leading-relaxed text-muted">
                    Metrics come from 30 days of seeded orders, subscription meal instances and
                    group drops. No live users or real transactions.
                  </p>
                </Card>
              </div>
            </>
          )}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="moderation-heading" className="min-w-0">
          <Card padded={false} className="flex h-full flex-col overflow-hidden">
            <div className="border-b border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2
                    id="moderation-heading"
                    className="text-lg font-semibold leading-snug text-text"
                  >
                    Moderation queue
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Reviews held for safety, newest first. They stay out of public listings and
                    provider ratings.
                  </p>
                </div>
                {moderation && (
                  <span className="num shrink-0 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-xs font-medium text-text">
                    {pluralize(moderation.length, "held review")}
                  </span>
                )}
              </div>
            </div>
            <div className="flex-1 p-4">
              {moderationQuery.isPending ? (
                <ModerationSkeleton />
              ) : moderationQuery.isError ? (
                <ErrorState
                  title="Couldn't load the moderation queue"
                  message={describeError(moderationQuery.error)}
                  code={errorCode(moderationQuery.error)}
                  onRetry={() => void moderationQuery.refetch()}
                />
              ) : !moderation || moderation.length === 0 ? (
                <EmptyState
                  title="No reviews held for safety"
                  description="Safety-flagged reviews appear here for moderation instead of being published."
                />
              ) : (
                <ul className="space-y-3">
                  {moderation.map((review) => (
                    <HeldReviewItem key={review.review_id} review={review} />
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </section>

        <section aria-labelledby="drops-heading" className="min-w-0">
          <Card padded={false} className="flex h-full flex-col overflow-hidden">
            <div className="border-b border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2
                    id="drops-heading"
                    className="text-lg font-semibold leading-snug text-text"
                  >
                    Group drop status
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Advance a drop through its simulated lifecycle: open → locked → ready →
                    collected. Collecting a drop marks its join orders as delivered so students
                    can review them.
                  </p>
                </div>
                <SimulatedBadge />
              </div>
            </div>
            <div className="flex-1 p-4">
              {dropsQuery.isPending ? (
                <DropsSkeleton />
              ) : dropsQuery.isError ? (
                <ErrorState
                  title="Couldn't load drops"
                  message={describeError(dropsQuery.error)}
                  code={errorCode(dropsQuery.error)}
                  onRetry={() => void dropsQuery.refetch()}
                />
              ) : drops.length === 0 ? (
                <EmptyState
                  title="No drops yet"
                  description="Create a drop or re-seed the database to see drop lifecycle controls."
                />
              ) : (
                <ul className="divide-y divide-border">
                  {drops.map((drop) => {
                    const next = NEXT_DROP_STATUS[drop.status];
                    return (
                      <li
                        key={drop.id}
                        className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cx(
                                "shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium text-text",
                                DROP_STATUS_CLASS[drop.status],
                              )}
                            >
                              {DROP_STATUS_LABEL[drop.status]}
                            </span>
                            <Link
                              to={`/drops/${drop.id}`}
                              className="inline-flex min-h-[44px] min-w-0 items-center gap-1 text-left font-medium text-text hover:text-primary"
                            >
                              <span className="break-words">
                                Drop #{drop.id} · {drop.provider_name}
                              </span>
                              <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" />
                            </Link>
                          </div>
                          <p className="mt-0.5 text-xs leading-relaxed text-muted">
                            {drop.pickup_point_name} · Campus {drop.campus_id} ·{" "}
                            <span className="num">
                              {pluralize(drop.participants_count, "student")}
                            </span>{" "}
                            · Cutoff {formatIstDateTime(drop.cutoff_at)}
                          </p>
                        </div>
                        {next ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            fullWidth
                            className="sm:w-auto sm:shrink-0"
                            onClick={() => {
                              setFeedback(null);
                              setPendingDrop(drop);
                            }}
                          >
                            Advance to {DROP_STATUS_LABEL[next].toLowerCase()}
                          </Button>
                        ) : (
                          <span className="px-2 text-xs text-muted">Final state</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Card>
        </section>
      </div>

      <ConfirmSheet
        open={pendingDrop !== null && nextStatus !== null}
        title={
          pendingDrop && nextStatus
            ? `Advance Drop #${pendingDrop.id} to ${DROP_STATUS_LABEL[nextStatus].toLowerCase()}?`
            : "Advance drop?"
        }
        description={
          pendingDrop && nextStatus
            ? nextStatus === "collected"
              ? `${pendingDrop.provider_name} at ${pendingDrop.pickup_point_name} will be marked collected and its join orders marked delivered. This status change is simulated.`
              : `${pendingDrop.provider_name} at ${pendingDrop.pickup_point_name} will move from ${DROP_STATUS_LABEL[pendingDrop.status].toLowerCase()} to ${DROP_STATUS_LABEL[nextStatus].toLowerCase()}. This status change is simulated.`
            : ""
        }
        confirmLabel={advanceMutation.isPending ? "Advancing…" : "Advance status"}
        cancelLabel="Cancel"
        destructive={false}
        loading={advanceMutation.isPending}
        onConfirm={() => {
          if (pendingDrop) advanceMutation.mutate(pendingDrop.id);
        }}
        onCancel={() => {
          if (!advanceMutation.isPending) setPendingDrop(null);
        }}
      />
    </section>
  );
}
