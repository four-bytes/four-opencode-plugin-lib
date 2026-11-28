// ---------------------------------------------------------------------------
// Toast-once policy for warn/error statuses. Pure — no solid/node imports.
// The "already toasted" set lives on globalThis so duplicate module copies
// and multiple plugin instances share it.
// ---------------------------------------------------------------------------

import type { ToastVariant } from "./toast.js";
import type { PluginStatus, PluginStatusState } from "./status.js";

export type StatusToast = (
  message: string,
  variant?: ToastVariant,
  title?: string,
) => void;

const REGISTRY_KEY = Symbol.for(
  "@four-bytes/opencode-plugin-lib/status-toast",
);

type GlobalWithRegistry = Record<PropertyKey, unknown>;

function registry(): Set<string> {
  const globalStore = globalThis as unknown as GlobalWithRegistry;
  let set = globalStore[REGISTRY_KEY] as Set<string> | undefined;
  if (!set) {
    set = new Set<string>();
    globalStore[REGISTRY_KEY] = set;
  }
  return set;
}

export function statusToastKey(status: PluginStatus): string {
  return `${status.plugin}\u0000${status.state}\u0000${status.summary}`;
}

function isToastingState(state: PluginStatusState): boolean {
  return state === "warn" || state === "error";
}

/**
 * Returns true only the first time a warn/error key is seen. ok/busy never
 * toast. Mutates the shared registry, so callers must not use it as a pure
 * predicate.
 */
export function shouldToastStatus(status: PluginStatus): boolean {
  if (!isToastingState(status.state)) return false;
  const set = registry();
  const key = statusToastKey(status);
  if (set.has(key)) return false;
  set.add(key);
  return true;
}

export function notifyStatus(
  toast: StatusToast | undefined,
  status: PluginStatus,
): void {
  if (!toast) return;
  if (!shouldToastStatus(status)) return;
  const variant: ToastVariant =
    status.state === "error" ? "error" : "warning";
  try {
    toast(`${status.plugin}: ${status.summary}`, variant);
  } catch {
    // A failing toast must never break status handling.
  }
}

export function forgetStatusToasts(plugin: string): void {
  const set = registry();
  const prefix = `${plugin}\u0000`;
  for (const key of [...set]) {
    if (key.startsWith(prefix)) set.delete(key);
  }
}

export function resetStatusToastState(): void {
  registry().clear();
}
