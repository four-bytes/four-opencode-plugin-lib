export { BusTui } from "./bus-tui.js";
export { MemoryBusTui } from "./bus-tui.js";
export { useServiceBus } from "./tui-hooks.js";
export type { BusEnvelope, BusHealth, PortInfo, BusCallback, Unsubscribe, } from "./types.js";
export { deriveProjectId } from "./derive-project-id.js";
export { createStatusController, createSlotStatusBridge, createSharedSlotStatusBridge, startStatusSubscription, usePluginStatuses, useSlotStatusBridge, } from "./status-hook.js";
export type { SlotRendererLike, SlotStatusBridge, SlotStatusBridgeConfig, SlotStatusBridgeOptions, StatusConnect, StatusController, StatusControllerOptions, StatusSubscriptionOptions, } from "./status-hook.js";
export type { PluginStatus, PluginStatusState, StatusProgress, ReportStatusInput, StatusCleared, StatusPayload, } from "./status.js";
export type { StatusSource } from "./status-view.js";
export type { StatusToast } from "./status-toast.js";
/**
 * Project-scoped reactive bus subscription.
 * Derives a stable project ID from the directory path and delegates to useServiceBus.
 * Use when status is meaningful at project level (ingest, brain health, token budget).
 */
export declare function useProjectBus(service: string, directory: string, channel: string, onMessage: (payload: unknown) => void): void;
