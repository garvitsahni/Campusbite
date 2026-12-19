import type { Diet } from "./api";

/** Human labels for API enum values (no invented data — only display text). */

export const DIET_LABEL: Record<Diet, string> = {
  veg: "Veg",
  egg: "Egg",
  nonveg: "Non-veg",
};

export const DIET_OPTIONS: Diet[] = ["veg", "egg", "nonveg"];

export const PROVIDER_KIND_LABEL: Record<string, string> = {
  tiffin: "Tiffin service",
  mess: "Mess & tiffin",
  cloud_kitchen: "Cloud kitchen",
  restaurant: "Restaurant",
};

export function providerKindLabel(kind: string): string {
  return PROVIDER_KIND_LABEL[kind] ?? kind.replace(/_/g, " ");
}
