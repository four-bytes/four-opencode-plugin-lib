import type { PluginStatus } from "./status.js";
export type StatusUpdate = {
    kind: "status";
    status: PluginStatus;
} | {
    kind: "cleared";
    plugin: string;
} | null;
export declare class StatusStore {
    private readonly byPlugin;
    apply(raw: unknown): StatusUpdate;
    list(): PluginStatus[];
    get(plugin: string): PluginStatus | undefined;
    clear(): void;
}
