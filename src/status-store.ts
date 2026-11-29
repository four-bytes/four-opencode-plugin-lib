// ---------------------------------------------------------------------------
// Pure retained-status registry. No solid imports, no node imports.
// Consumes bus payloads (or envelopes) and keeps the latest status per plugin.
// ---------------------------------------------------------------------------

import type { PluginStatus, PluginStatusState, StatusProgress } from "./status.js";

export type StatusUpdate =
  | { kind: "status"; status: PluginStatus }
  | { kind: "cleared"; plugin: string }
  | null;

const STATES: ReadonlySet<string> = new Set([
  "ok",
  "warn",
  "error",
  "busy",
]);

function isState(value: unknown): value is PluginStatusState {
  return typeof value === "string" && STATES.has(value);
}

function unwrap(raw: unknown): unknown {
  if (raw && typeof raw === "object" && "payload" in raw) {
    return (raw as { payload: unknown }).payload;
  }
  return raw;
}

function normalizeProgress(raw: unknown): StatusProgress | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { current, total } = raw as Record<string, unknown>;
  if (typeof current !== "number" || typeof total !== "number") return undefined;
  if (!Number.isFinite(current) || !Number.isFinite(total)) return undefined;
  if (!(total > 0)) return undefined;
  // Clamp so out-of-range values cannot render labels above 100% or below 0%.
  return { current: Math.min(Math.max(current, 0), total), total };
}

function validPlugin(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** Plugin id of a status/cleared payload (or envelope), without mutating state. */
export function statusPluginOf(raw: unknown): string | undefined {
  const payload = unwrap(raw);
  if (!payload || typeof payload !== "object") return undefined;
  const plugin = (payload as Record<string, unknown>).plugin;
  return validPlugin(plugin) ? plugin : undefined;
}

/** True when a status payload carries a progress object (throttle candidate). */
export function statusPayloadHasProgress(raw: unknown): boolean {
  const payload = unwrap(raw);
  if (!payload || typeof payload !== "object") return false;
  const progress = (payload as Record<string, unknown>).progress;
  return !!progress && typeof progress === "object";
}

export class StatusStore {
  private readonly byPlugin = new Map<string, PluginStatus>();

  apply(raw: unknown): StatusUpdate {
    const payload = unwrap(raw);
    if (!payload || typeof payload !== "object") return null;

    const data = payload as Record<string, unknown>;

    if (data.cleared === true) {
      if (!validPlugin(data.plugin)) return null;
      this.byPlugin.delete(data.plugin);
      return { kind: "cleared", plugin: data.plugin };
    }

    if (!validPlugin(data.plugin)) return null;
    if (!isState(data.state)) return null;
    if (typeof data.summary !== "string") return null;

    const version =
      typeof data.version === "string" && data.version.trim().length > 0
        ? data.version.trim()
        : undefined;

    const status: PluginStatus = {
      plugin: data.plugin,
      state: data.state,
      // Collapse whitespace so a multi-line error message cannot break the
      // one-line-per-plugin layout.
      summary: data.summary.replace(/\s+/g, " ").trim(),
      ...(version ? { version } : {}),
      ts:
        typeof data.ts === "number" && Number.isFinite(data.ts)
          ? data.ts
          : Date.now(),
    };

    const progress = normalizeProgress(data.progress);
    if (progress) status.progress = progress;

    this.byPlugin.set(status.plugin, status);
    return { kind: "status", status };
  }

  list(): PluginStatus[] {
    return [...this.byPlugin.values()];
  }

  get(plugin: string): PluginStatus | undefined {
    return this.byPlugin.get(plugin);
  }

  clear(): void {
    this.byPlugin.clear();
  }
}
