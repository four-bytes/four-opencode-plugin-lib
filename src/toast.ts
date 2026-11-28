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
      body: { message: string; variant?: ToastVariant; title?: string };
    }): Promise<unknown> | unknown;
  };
}

/**
 * A server plugin client (`PluginInput["client"]`) or a TUI plugin api
 * (whose `ui.toast` is used). Structural members keep test stubs cheap.
 */
export type ToastTarget =
  | PluginInput["client"]
  | ServerToastTarget
  | TuiToastTarget;

function isTuiToastTarget(target: ToastTarget): target is TuiToastTarget {
  const ui = (target as TuiToastTarget).ui;
  return !!ui && typeof ui.toast === "function";
}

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
export function createToast(
  target: ToastTarget,
  defaultTitle: string,
): (message: string, variant?: ToastVariant, title?: string) => void {
  return (message: string, variant: ToastVariant = "info", title?: string): void => {
    const resolvedTitle = title || defaultTitle;
    try {
      if (isTuiToastTarget(target)) {
        target.ui.toast({ message, variant, title: resolvedTitle });
        return;
      }

      const result = target.tui.showToast({
        body: { message, variant, title: resolvedTitle },
      }) as Promise<unknown> | void;

      if (result && typeof (result as Promise<unknown>).then === "function") {
        (result as Promise<unknown>).catch(() => {});
      }
    } catch {
      // Never let UI errors break plugin operation
    }
  };
}
