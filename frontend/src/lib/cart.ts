import { createContext, useContext } from "react";

import type { Meal, MealSlot } from "./api";

export const CART_STORAGE_KEY = "cb_cart";
export const MAX_CART_QTY = 10;

export interface CartItem {
  mealId: number;
  name: string;
  slot: MealSlot;
  pricePaise: number;
  imageUrl: string | null;
  qty: number;
}

export interface CartState {
  providerId: number;
  providerName: string;
  items: CartItem[];
}

export interface CartProviderRef {
  id: number;
  name: string;
}

export interface CartContextValue {
  cart: CartState | null;
  /** Total quantity across items (shown on the header cart badge). */
  itemCount: number;
  /** Add one of a meal; returns "conflict" when the cart holds another kitchen. */
  addMeal: (provider: CartProviderRef, meal: Meal) => "added" | "conflict";
  /** Replace the cart with one meal from a different kitchen (after confirmation). */
  replaceCart: (provider: CartProviderRef, meal: Meal) => void;
  setQty: (mealId: number, qty: number) => void;
  removeItem: (mealId: number) => void;
  clearCart: () => void;
}

export const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const value = useContext(CartContext);
  if (!value) {
    throw new Error("useCart must be used inside <CartProvider>");
  }
  return value;
}

export function mealToCartItem(meal: Meal, qty = 1): CartItem {
  return {
    mealId: meal.id,
    name: meal.name,
    slot: meal.slot,
    pricePaise: meal.price_paise,
    imageUrl: meal.image_url,
    qty,
  };
}

function isMealSlot(value: unknown): value is MealSlot {
  return value === "breakfast" || value === "lunch" || value === "snack" || value === "dinner";
}

/** Read the persisted cart, discarding anything malformed. */
export function readStoredCart(): CartState | null {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CartState> | null;
    if (
      !parsed ||
      typeof parsed.providerId !== "number" ||
      typeof parsed.providerName !== "string" ||
      !Array.isArray(parsed.items) ||
      parsed.items.length === 0
    ) {
      return null;
    }
    const items: CartItem[] = [];
    for (const rawItem of parsed.items as Array<Partial<CartItem> | null>) {
      if (
        !rawItem ||
        typeof rawItem.mealId !== "number" ||
        typeof rawItem.name !== "string" ||
        !isMealSlot(rawItem.slot) ||
        typeof rawItem.pricePaise !== "number" ||
        (rawItem.imageUrl !== null && typeof rawItem.imageUrl !== "string") ||
        typeof rawItem.qty !== "number" ||
        !Number.isInteger(rawItem.qty) ||
        rawItem.qty < 1 ||
        rawItem.qty > MAX_CART_QTY
      ) {
        continue;
      }
      items.push({
        mealId: rawItem.mealId,
        name: rawItem.name,
        slot: rawItem.slot,
        pricePaise: rawItem.pricePaise,
        imageUrl: rawItem.imageUrl ?? null,
        qty: rawItem.qty,
      });
    }
    if (items.length === 0) return null;
    return {
      providerId: parsed.providerId,
      providerName: parsed.providerName,
      items,
    };
  } catch {
    return null;
  }
}

export function storeCart(cart: CartState | null): void {
  try {
    if (!cart) {
      localStorage.removeItem(CART_STORAGE_KEY);
    } else {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    }
  } catch {
    /* ignore quota / privacy-mode errors */
  }
}
