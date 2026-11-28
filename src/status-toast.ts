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

/** Upper bound so a stream of changing summaries cannot grow memory forever. */
const MAX_TRACKED_TOASTS = 1000;

/** JSON-encode the tuple so distinct (plugin, state, summary) values never collide. */
export function statusToastKey(status: PluginStatus): string {
  return JSON.stringify([status.plugin, status.state, status.summary]);
}

function isToastingState(state: PluginStatusState): boolean {
  return state === "warn" || state === "error";
}

function remember(key: string): void {
  const set = registry();
  if (set.size >= MAX_TRACKED_TOASTS) {
    const oldest = set.values().next().value;
    if (oldest !== undefined) set.delete(oldest);
  }
  set.add(key);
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
  remember(key);
  return true;
}

export function notifyStatus(
  toast: StatusToast | undefined,
  status: PluginStatus,
): void {
  // ok re-arms warn/error toasts so a recovery followed by a fresh failure
  // with the same summary can toast again. clearStatus forgets them too.
  if (status.state === "ok") {
    forgetStatusToasts(status.plugin);
    return;
  }
  if (!toast) return;
  if (!isToastingState(status.state)) return;
  const set = registry();
  const key = statusToastKey(status);
  if (set.has(key)) return;

  const variant: ToastVariant =
    status.state === "error" ? "error" : "warning";
  try {
    toast(`${status.plugin}: ${status.summary}`, variant);
  } catch {
    // Do not remember a failed toast — a later update may succeed.
    return;
  }
  remember(key);
}

export function forgetStatusToasts(plugin: string): void {
  const set = registry();
  for (const key of [...set]) {
    try {
      const parsed = JSON.parse(key) as unknown;
      if (Array.isArray(parsed) && parsed[0] === plugin) set.delete(key);
    } catch {
      // Ignore keys not written by statusToastKey.
    }
  }
}

export function resetStatusToastState(): void {
  registry().clear();
}
