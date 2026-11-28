export interface DebugEvent {
    ts: number;
    type: string;
    [key: string]: unknown;
}
export interface JsonlLoggerOptions {
    /**
     * Optional scope evaluated on every write (e.g. a session id).
     * Omitted → `debug-YYYY-MM-DD.jsonl`;
     * returned → `debug-<scope>-YYYY-MM-DD.jsonl`.
     * Characters outside `[A-Za-z0-9._-]` are replaced with `_`.
     */
    scope?: () => string | undefined;
}
/**
 * Create a JSONL debug logger for an opencode plugin.
 *
 * Writes one JSON line per event to ~/.cache/opencode/<plugin>/debug-YYYY-MM-DD.jsonl.
 * No-op unless CC_DEBUG=true env var is set. Never throws.
 *
 * @example
 * ```ts
 * const log = createJsonlLogger("my-plugin");
 * log("init", { version: "1.0" });
 *
 * // per-session file: debug-<sessionId>-YYYY-MM-DD.jsonl
 * const slog = createJsonlLogger("my-plugin", { scope: () => process.env.SESSION_ID });
 * ```
 */
export declare function createJsonlLogger(pluginName: string, options?: JsonlLoggerOptions): (type: string, payload?: Record<string, unknown>) => void;
export type JsonlLogger = ReturnType<typeof createJsonlLogger>;
