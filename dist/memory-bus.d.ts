import type { BusCallback, Unsubscribe } from "./types.js";
/**
 * In-memory fallback for BusClient and BusTui.
 *
 * Works within the same process only — no cross-process IPC. Wildcard
 * patterns (`+`) are supported and the latest envelope per channel is
 * replayed to new subscribers (retained), matching the Go bus closely
 * enough for status subscriptions.
 */
declare class MemoryBus {
    private static instance;
    private listeners;
    private latest;
    static getInstance(): MemoryBus;
    publish(channel: string, payload: unknown): void;
    subscribe(pattern: string, callback: BusCallback): Unsubscribe;
    clear(): void;
}
export declare const memoryBus: MemoryBus;
export {};
