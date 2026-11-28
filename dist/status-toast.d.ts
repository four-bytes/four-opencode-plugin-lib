import type { ToastVariant } from "./toast.js";
import type { PluginStatus } from "./status.js";
export type StatusToast = (message: string, variant?: ToastVariant, title?: string) => void;
/** JSON-encode the tuple so distinct (plugin, state, summary) values never collide. */
export declare function statusToastKey(status: PluginStatus): string;
/**
 * Returns true only the first time a warn/error key is seen. ok/busy never
 * toast. Mutates the shared registry, so callers must not use it as a pure
 * predicate.
 */
export declare function shouldToastStatus(status: PluginStatus): boolean;
export declare function notifyStatus(toast: StatusToast | undefined, status: PluginStatus): void;
export declare function forgetStatusToasts(plugin: string): void;
export declare function resetStatusToastState(): void;
