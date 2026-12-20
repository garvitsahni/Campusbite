import type { DropStatus } from "./api";

export const DROP_STATUS_LABEL: Record<DropStatus, string> = {
  open: "Open",
  locked: "Locked",
  ready: "Ready",
  collected: "Collected",
};

export const DROP_STATUS_CLASS: Record<DropStatus, string> = {
  open: "border-primary/40 bg-primary/10",
  locked: "border-warning/40 bg-warning/10",
  ready: "border-success/40 bg-success/10",
  collected: "border-border bg-surface-2",
};

export const DROP_STATUS_ORDER: Record<DropStatus, number> = {
  open: 0,
  locked: 1,
  ready: 2,
  collected: 3,
};

export const NEXT_DROP_STATUS: Record<DropStatus, DropStatus | null> = {
  open: "locked",
  locked: "ready",
  ready: "collected",
  collected: null,
};
