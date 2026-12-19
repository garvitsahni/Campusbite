import { cx } from "../lib/cx";
import { SourceBadge } from "./SourceBadge";

export interface NutritionRowProps {
  calories: number;
  /** Null means unknown — rendered as an em dash, never guessed. */
  proteinG: number | null;
  carbsG: number;
  fatG: number;
  source: "provider" | "estimate";
  className?: string;
}

/** Calories / protein / carbs / fat with an explicit source label. */
export function NutritionRow({
  calories,
  proteinG,
  carbsG,
  fatG,
  source,
  className,
}: NutritionRowProps) {
  const stats: Array<{ label: string; value: string; unknown?: boolean }> = [
    { label: "Calories", value: `${calories} kcal` },
    {
      label: "Protein",
      value: proteinG === null ? "—" : `${proteinG} g`,
      unknown: proteinG === null,
    },
    { label: "Carbs", value: `${carbsG} g` },
    { label: "Fat", value: `${fatG} g` },
  ];

  return (
    <div className={cx("space-y-2", className)}>
      <dl className="grid grid-cols-4 gap-2">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-input bg-surface-2 px-2 py-1.5">
            <dt className="text-[11px] font-medium text-muted">{stat.label}</dt>
            <dd
              className={cx("num text-sm font-semibold text-text", stat.unknown && "text-muted")}
              title={stat.unknown ? "Protein not provided" : undefined}
            >
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        <SourceBadge source={source} />
        {source === "estimate" && (
          <span className="text-[11px] text-muted">Not exact — check with the kitchen.</span>
        )}
      </div>
    </div>
  );
}
