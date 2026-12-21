import type { Meal } from "../lib/api";
import { SLOT_LABEL } from "../lib/calendar";
import { MAX_CART_QTY } from "../lib/cart";
import { DIET_LABEL } from "../lib/catalog";
import { cx } from "../lib/cx";
import { Button } from "./Button";
import { Card } from "./Card";
import { DietDot } from "./DietDot";
import { CheckIcon, MinusIcon, PlusIcon } from "./Icons";
import { NutritionRow } from "./NutritionRow";
import { PriceTag } from "./PriceTag";

export interface MealCardProps {
  meal: Meal;
  /** Show the slot line (turn off when meals are already grouped by slot). */
  showSlot?: boolean;
  /** Show an "Add to cart" action; the cart quantity switches it to a stepper. */
  onAdd?: () => void;
  cartQty?: number;
  onIncrement?: () => void;
  onDecrement?: () => void;
  className?: string;
}

/** A menu meal: food photo, name, price, diet tag and nutrition with its source label. */
export function MealCard({
  meal,
  showSlot = true,
  onAdd,
  cartQty = 0,
  onIncrement,
  onDecrement,
  className,
}: MealCardProps) {
  const inCart = cartQty > 0 && onIncrement && onDecrement;

  return (
    <Card
      padded={false}
      className={cx(
        "group flex h-full flex-col overflow-hidden transition-all duration-200 hover:border-primary/60 hover:shadow-soft",
        className,
      )}
    >
      <div className="relative h-32 w-full overflow-hidden bg-surface-2">
        {meal.image_url ? (
          <img
            src={meal.image_url}
            alt={meal.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-primary/10 font-display text-2xl font-semibold text-text">
            {meal.name.trim().charAt(0).toUpperCase() || "?"}
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h4 className="font-sans text-base font-semibold leading-snug text-text">
              {meal.name}
            </h4>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <DietDot diet={meal.diet} size="sm" />
                <span className="text-text">{DIET_LABEL[meal.diet]}</span>
              </span>
              {showSlot && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{SLOT_LABEL[meal.slot]}</span>
                </>
              )}
            </div>
          </div>
          <PriceTag paise={meal.price_paise} className="shrink-0" />
        </div>

        <div className="mt-auto space-y-3">
          <NutritionRow
            calories={meal.calories}
            proteinG={meal.protein_g}
            carbsG={meal.carbs_g}
            fatG={meal.fat_g}
            source={meal.nutrition_source}
          />

          {onAdd &&
            (inCart ? (
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-text">
                  <CheckIcon className="h-3.5 w-3.5 text-primary" />
                  In cart
                </span>
                <div className="inline-flex items-center rounded-full border border-border bg-surface">
                  <button
                    type="button"
                    aria-label={`Remove one ${meal.name}`}
                    onClick={onDecrement}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-text transition-colors hover:bg-surface-2"
                  >
                    <MinusIcon />
                  </button>
                  <span
                    aria-live="polite"
                    aria-label={`${cartQty} in cart`}
                    className="num min-w-[1.5rem] text-center text-sm font-semibold text-text"
                  >
                    {cartQty}
                  </span>
                  <button
                    type="button"
                    aria-label={`Add one more ${meal.name}`}
                    onClick={onIncrement}
                    disabled={cartQty >= MAX_CART_QTY}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-text transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <PlusIcon />
                  </button>
                </div>
              </div>
            ) : (
              <Button type="button" variant="secondary" size="sm" fullWidth onClick={onAdd}>
                <PlusIcon />
                Add to cart
              </Button>
            ))}
        </div>
      </div>
    </Card>
  );
}
