import type { PluginInput } from "@opencode-ai/plugin";
export type ToastVariant = "info" | "success" | "warning" | "error";
/** Minimal structural shape of a TUI plugin api's `ui.toast`. */
export interface TuiToastTarget {
    ui: {
        toast(input: {
            message: string;
            variant?: ToastVariant;
            title?: string;
        }): void;
    };
}
/** Minimal structural shape of a server plugin client's `tui.showToast`. */
export interface ServerToastTarget {
    tui: {
        showToast(input: {
            body: {
                message: string;
                variant?: ToastVariant;
                title?: string;
            };
        }): Promise<unknown> | unknown;
    };
}
/**
 * A server plugin client (`PluginInput["client"]`) or a TUI plugin api
 * (whose `ui.toast` is used). Structural members keep test stubs cheap.
 */
export type ToastTarget = PluginInput["client"] | ServerToastTarget | TuiToastTarget;
/**
 * Create a toast helper bound to a specific plugin.
 * Works with both the server plugin client and a TUI plugin api.
 * Silently handles all errors — never breaks plugin operation on UI failure.
 *
 * @example
 * ```ts
 * const toast = createToast(client, "Brain 🧠");
 * toast("Indexed 42 files", "success");
 * toast("Ingest failed", "error");
 * ```
 */
export declare function createToast(target: ToastTarget, defaultTitle: string): (message: string, variant?: ToastVariant, title?: string) => void;
