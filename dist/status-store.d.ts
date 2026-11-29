import type { PluginStatus } from "./status.js";
export type StatusUpdate = {
    kind: "status";
    status: PluginStatus;
} | {
    kind: "cleared";
    plugin: string;
} | null;
/** Plugin id of a status/cleared payload (or envelope), without mutating state. */
export declare function statusPluginOf(raw: unknown): string | undefined;
/** True when a status payload carries a progress object (throttle candidate). */
export declare function statusPayloadHasProgress(raw: unknown): boolean;
export declare class StatusStore {
    private readonly byPlugin;
    apply(raw: unknown): StatusUpdate;
    list(): PluginStatus[];
    get(plugin: string): PluginStatus | undefined;
    clear(): void;
}
