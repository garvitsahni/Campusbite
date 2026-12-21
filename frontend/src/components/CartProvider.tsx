import { useCallback, useMemo, useState, type ReactNode } from "react";

import {
  CartContext,
  MAX_CART_QTY,
  mealToCartItem,
  readStoredCart,
  storeCart,
  type CartContextValue,
  type CartItem,
  type CartProviderRef,
  type CartState,
} from "../lib/cart";
import type { Meal } from "../lib/api";

/**
 * Cart state for single-meal orders. One kitchen per cart; quantities are
 * capped client-side at MAX_CART_QTY and prices are always re-read from the
 * API preview at checkout, never trusted from this snapshot.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartState | null>(() => readStoredCart());

  const commit = useCallback((next: CartState | null) => {
    storeCart(next);
    setCart(next);
  }, []);

  const addMeal = useCallback(
    (provider: CartProviderRef, meal: Meal): "added" | "conflict" => {
      if (cart && cart.providerId !== provider.id) return "conflict";
      const existing = cart?.items.find((item) => item.mealId === meal.id);
      let next: CartState;
      if (cart && existing) {
        next = {
          ...cart,
          items: cart.items.map((item) =>
            item.mealId === meal.id
              ? { ...item, qty: Math.min(item.qty + 1, MAX_CART_QTY) }
              : item,
          ),
        };
      } else if (cart) {
        next = { ...cart, items: [...cart.items, mealToCartItem(meal)] };
      } else {
        next = {
          providerId: provider.id,
          providerName: provider.name,
          items: [mealToCartItem(meal)],
        };
      }
      commit(next);
      return "added";
    },
    [cart, commit],
  );

  const replaceCart = useCallback(
    (provider: CartProviderRef, meal: Meal) => {
      commit({
        providerId: provider.id,
        providerName: provider.name,
        items: [mealToCartItem(meal)],
      });
    },
    [commit],
  );

  const setQty = useCallback(
    (mealId: number, qty: number) => {
      if (!cart) return;
      const clamped = Math.min(Math.max(Math.trunc(qty), 1), MAX_CART_QTY);
      commit({
        ...cart,
        items: cart.items.map((item) =>
          item.mealId === mealId ? { ...item, qty: clamped } : item,
        ),
      });
    },
    [cart, commit],
  );

  const removeItem = useCallback(
    (mealId: number) => {
      if (!cart) return;
      const remaining: CartItem[] = cart.items.filter((item) => item.mealId !== mealId);
      commit(remaining.length === 0 ? null : { ...cart, items: remaining });
    },
    [cart, commit],
  );

  const clearCart = useCallback(() => commit(null), [commit]);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      itemCount: cart ? cart.items.reduce((total, item) => total + item.qty, 0) : 0,
      addMeal,
      replaceCart,
      setQty,
      removeItem,
      clearCart,
    }),
    [cart, addMeal, replaceCart, setQty, removeItem, clearCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
