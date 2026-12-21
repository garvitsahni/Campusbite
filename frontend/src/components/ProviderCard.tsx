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
 * Shows a food photo header with a monogram fallback.
 */
export function ProviderCard({ provider, className }: ProviderCardProps) {
  const monogram = provider.name.trim().charAt(0).toUpperCase() || "?";
  const mealLabel = `${provider.meal_count} ${provider.meal_count === 1 ? "meal" : "meals"}`;

  return (
    <Link
      to={`/providers/${provider.id}`}
      className={cx(
        "group flex h-full flex-col overflow-hidden rounded-card border border-border bg-surface transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-soft active:translate-y-0 active:brightness-95",
        className,
      )}
    >
      <div className="relative h-36 w-full overflow-hidden bg-surface-2">
        {provider.image_url ? (
          <img
            src={provider.image_url}
            alt={provider.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-primary/10 font-display text-3xl font-semibold text-text">
            {monogram}
          </div>
        )}
        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-surface/95 px-2.5 py-1 text-[11px] font-medium text-text shadow-soft backdrop-blur">
          {mealLabel}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start gap-3">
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
          <ChevronRightIcon className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5" />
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
        </div>
      </div>
    </Link>
  );
}