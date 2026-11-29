// ---------------------------------------------------------------------------
// Solid hook: retained plugin statuses from the `status/plugin/+` channel.
// ---------------------------------------------------------------------------

import { createSignal } from "./opentui-runtime.js";
import { useServiceBus } from "./tui-hooks.js";
import { StatusStore } from "./status-store.js";
import { sortStatuses } from "./status-view.js";
import {
  forgetStatusToasts,
  notifyStatus,
  type StatusToast,
} from "./status-toast.js";
import type { PluginStatus } from "./status.js";

export interface StatusController {
  /** Retained, severity-sorted status list. */
  statuses: () => PluginStatus[];
  /** Apply one bus payload (status or cleared). */
  apply: (payload: unknown) => void;
  /** Drop all retained state (used when the transport is replaced). */
  reset: () => void;
}

/**
 * Core of `usePluginStatuses`, split out so the toast wiring and store→signal
 * updates are testable without a Solid root or a live bus.
 */
export function createStatusController(toast?: StatusToast): StatusController {
  const store = new StatusStore();
  const [statuses, setStatuses] = createSignal<PluginStatus[]>([]);

  function apply(payload: unknown): void {
    const update = store.apply(payload);
    if (!update) return;

    if (update.kind === "status") {
      notifyStatus(toast, update.status);
    } else {
      forgetStatusToasts(update.plugin);
    }

    setStatuses(sortStatuses(store.list()));
  }

  function reset(): void {
    store.clear();
    setStatuses([]);
  }

  return { statuses, apply, reset };
}

/**
 * Subscribe to all plugin statuses. Returns a reactive accessor yielding the
 * retained, severity-sorted list. Warn/error transitions fire a toast once
 * (when a toast is provided); clearing a plugin forgets its toast keys. When
 * the bus transport is replaced, retained state from the old one is dropped.
 */
export function usePluginStatuses(
  opts?: { toast?: StatusToast },
): () => PluginStatus[] {
  const controller = createStatusController(opts?.toast);

  useServiceBus("status", () => "plugin", "+", controller.apply, {
    onResubscribe: controller.reset,
  });

  return controller.statuses;
}

// ---------------------------------------------------------------------------
// Slot-safe status bridge for opencode 1.19.6+ TUI slot renderers.
//
// A slot's content is rendered once and then updated through host-owned
// reactive primitives. Hooks created in a detached `createRoot` never
// subscribe, and a plugin-owned signal is a snapshot in some host versions.
// `useSlotStatusBridge` must therefore be called from a component that the
// slot renderer mounts (never from the slot renderer function itself). It
// keeps the signal in that renderer-owned root and asks the host renderer for
// the next frame after every update.
// ---------------------------------------------------------------------------

/** Minimal structural shape of `api.renderer` (avoids an @opentui/core dep). */
export interface SlotRendererLike {
  requestRender?: () => void;
}

export interface SlotStatusBridge {
  /** Reactive, retained, severity-sorted statuses. Pass it to a component. */
  statuses: () => PluginStatus[];
  /** Apply one bus payload (status or cleared). */
  apply: (payload: unknown) => void;
  /** Drop all retained state (used when the transport is replaced). */
  reset: () => void;
}

function requestRepaint(renderer?: SlotRendererLike): void {
  try {
    renderer?.requestRender?.();
  } catch {
    // A destroyed renderer must never break status publication or the TUI.
  }
}

/**
 * The reactive core of the slot bridge, split out so it is testable without a
 * bus. Create it inside a renderer-owned component, not in a detached root.
 */
export function createSlotStatusBridge(
  renderer?: SlotRendererLike,
): SlotStatusBridge {
  const controller = createStatusController();

  return {
    statuses: controller.statuses,
    apply(payload: unknown): void {
      controller.apply(payload);
      // Host-owned repaint path: plugin signals alone do not always schedule a
      // frame inside a slot, so ask the renderer explicitly.
      requestRepaint(renderer);
    },
    reset(): void {
      controller.reset();
      requestRepaint(renderer);
    },
  };
}

/**
 * Slot-safe status bridge. Call ONCE inside a component mounted by the slot
 * renderer:
 *
 *   const Home = () => {
 *     const bridge = useSlotStatusBridge(api.renderer);
 *     return <StatusPanel statuses={bridge.statuses} />;
 *   };
 *   api.slots.register({ slots: { home_bottom: () => <Home /> } });
 *
 * Never call it in the slot renderer function itself or in a detached
 * `createRoot` — its effects would not be owned by the host renderer.
 */
export function useSlotStatusBridge(
  renderer?: SlotRendererLike,
): SlotStatusBridge {
  const bridge = createSlotStatusBridge(renderer);
  useServiceBus("status", () => "plugin", "+", bridge.apply, {
    onResubscribe: bridge.reset,
  });
  return bridge;
}
