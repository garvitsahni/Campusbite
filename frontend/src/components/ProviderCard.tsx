import { Link } from "react-router-dom";

import type { Provider } from "../lib/api";
import { DIET_LABEL, providerKindLabel } from "../lib/catalog";
import { cx } from "../lib/cx";
import { formatDistance, formatPaise } from "../lib/format";
import { Chip } from "./Chip";
import { ChevronRightIcon } from "./Icons";
import { RatingBadge } from "./RatingBadge";

export interface ProviderCardProps {
  provider: Provider;
  className?: string;
}

/**
 * Campus kitchen summary card: seeded name/kind/distance, Bayesian rating (or
 * "New"), diet tags, price range and meal count — all straight from the API.
 * Shows a food-representative image at the top, with monogram fallback.
 */
export function ProviderCard({ provider, className }: ProviderCardProps) {
  const monogram = provider.name.trim().charAt(0).toUpperCase() || "?";
  const mealLabel = `${provider.meal_count} ${provider.meal_count === 1 ? "meal" : "meals"}`;

  // Use the first meal's image_url for a food visual, fall back to monogram styling
  const firstMealImage = provider.meals?.[0]?.image_url;

  return (
    <Link
      to={`/providers/${provider.id}`}
      className={cx(
        "group flex h-full flex-col rounded-card border border-bg bg-surface/20 p-4 transition-all duration-200 hover:border-primary hover:bg-surface-2/40 hover:shadow-soft group-hover:shadow-md",
        className,
      )}>
      {/* Food image banner — absolute, covers the top rounded portion */}
      {firstMealImage && (
        <div
          className="absolute inset-0 rounded-t-md overflow-hidden group-hover:opacity-90 transition-opacity duration-200"
        >
          <img
            src={firstMealImage}
            alt={provider.name}
            className="w-full h-40 object-cover transition-transform duration-200 group-hover:scale-105"
            style={{ objectFit: "cover" }}
          />
        </div>
      )}

      <div className="flex items-start gap-3 pt-6">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card bg-primary/10 font-display text-lg font-semibold text-text"
        >
          {monogram}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-semibold leading-snug text-text">
            {provider.name}
          </h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
            <span>{providerKindLabel(provider.kind)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDistance(provider.distance_m)} from campus</span>
          </p>
        </div>
        <ChevronRightIcon className="mt-2 h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5" />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <RatingBadge rating={provider.rating} size="sm" />
        {provider.diet_tags.map((diet) => (
          <Chip key={diet} tone={diet}>
            {DIET_LABEL[diet]}
          </Chip>
        ))}
      </div>

      <div className="mt-auto flex items-end justify-between gap-3 pt-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">Price range</p>
          <p className="num mt-0.5 text-sm font-semibold text-text">
            {formatPaise(provider.price_min_paise)} – {formatPaise(provider.price_max_paise)}
          </p>
        </div>
        <p className="num shrink-0 text-xs text-muted">{mealLabel}</p>
      </div>
    </Link>
  );
}