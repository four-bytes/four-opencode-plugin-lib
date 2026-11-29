import { type JsonlLogger } from "./logger.js";
export type PluginStatusState = "ok" | "warn" | "error" | "busy";
export interface StatusProgress {
    current: number;
    total: number;
}
export interface ReportStatusInput {
    plugin: string;
    state: PluginStatusState;
    summary: string;
    /**
     * Plugin package version (build-time constant, e.g. "1.8.23"). Set once per
     * plugin: the reporter remembers it and attaches it to every later status.
     */
    version?: string;
    detail?: string;
    progress?: StatusProgress;
}
/** Published status — detail is deliberately not part of the bus payload. */
export interface PluginStatus {
    plugin: string;
    state: PluginStatusState;
    summary: string;
    version?: string;
    progress?: StatusProgress;
    ts: number;
}
export interface StatusCleared {
    plugin: string;
    cleared: true;
    ts: number;
}
export type StatusPayload = PluginStatus | StatusCleared;
export declare const STATUS_CHANNEL_PREFIX = "status/plugin";
export declare function statusChannel(plugin: string): string;
export interface StatusPublisher {
    publish(channel: string, payload: unknown): Promise<void> | void;
}
export interface StatusReporterOptions {
    publisher?: StatusPublisher | Promise<StatusPublisher>;
    /** Receives status detail and publish errors. Defaults to the plugin-status JSONL logger. */
    logger?: JsonlLogger;
    now?: () => number;
}
export interface StatusReporter {
    reportStatus(input: ReportStatusInput): Promise<void>;
    clearStatus(plugin: string): Promise<void>;
}
export declare function createStatusReporter(opts?: StatusReporterOptions): StatusReporter;
/** Report a status using the lazily created module-level default reporter. */
export declare function reportStatus(input: ReportStatusInput): Promise<void>;
/** Clear a plugin status using the lazily created module-level reporter. */
export declare function clearStatus(plugin: string): Promise<void>;
