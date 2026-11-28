// ---------------------------------------------------------------------------
// Public plugin status API — publish state to the bus, log locally.
// No solid imports, no stdout/stderr, never throws on publish.
// ---------------------------------------------------------------------------

import { BusClient } from "./bus-client.js";
import { createJsonlLogger, type JsonlLogger } from "./logger.js";

export type PluginStatusState = "ok" | "warn" | "error" | "busy";

export interface StatusProgress {
  current: number;
  total: number;
}

export interface ReportStatusInput {
  plugin: string;
  state: PluginStatusState;
  summary: string;
  detail?: string;
  progress?: StatusProgress;
}

/** Published status — detail is deliberately not part of the bus payload. */
export interface PluginStatus {
  plugin: string;
  state: PluginStatusState;
  summary: string;
  progress?: StatusProgress;
  ts: number;
}

export interface StatusCleared {
  plugin: string;
  cleared: true;
  ts: number;
}

export type StatusPayload = PluginStatus | StatusCleared;

export const STATUS_CHANNEL_PREFIX = "status/plugin";

export function statusChannel(plugin: string): string {
  return `${STATUS_CHANNEL_PREFIX}/${plugin.replace(/\//g, "_")}`;
}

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

const DEFAULT_LOGGER_NAME = "plugin-status";

let cachedPublisher: Promise<StatusPublisher> | null = null;
let cachedDefaultLogger: JsonlLogger | null = null;

function getDefaultLogger(): JsonlLogger {
  if (!cachedDefaultLogger) {
    cachedDefaultLogger = createJsonlLogger(DEFAULT_LOGGER_NAME);
  }
  return cachedDefaultLogger;
}

/**
 * Lazy default publisher. `onWarn` is a no-op on purpose so no connection
 * warnings ever reach stderr/console. BusClient itself falls back to an
 * in-memory client when the Go bus binary is unavailable.
 */
function getDefaultPublisher(): Promise<StatusPublisher> {
  if (!cachedPublisher) {
    cachedPublisher = BusClient.connect({ onWarn: () => {} })
      .then((client) => client as StatusPublisher)
      .catch((error) => {
        cachedPublisher = null;
        throw error;
      });
  }
  return cachedPublisher;
}

export function createStatusReporter(
  opts: StatusReporterOptions = {},
): StatusReporter {
  const now = opts.now ?? (() => Date.now());
  const logger = opts.logger ?? getDefaultLogger();

  async function publisher(): Promise<StatusPublisher> {
    if (opts.publisher) return await opts.publisher;
    return getDefaultPublisher();
  }

  function safeLog(
    logger: JsonlLogger,
    type: string,
    payload: Record<string, unknown>,
  ): void {
    try {
      logger(type, payload);
    } catch {
      // Logging must never surface to the caller.
    }
  }

  function timestamp(): number {
    try {
      return now();
    } catch {
      return Date.now();
    }
  }

  async function publish(
    channel: string,
    payload: StatusPayload,
    logger: JsonlLogger,
  ): Promise<void> {
    try {
      const pub = await publisher();
      await pub.publish(channel, payload);
    } catch (error) {
      safeLog(logger, "status-publish-error", {
        plugin: payload.plugin,
        error: error instanceof Error ? error.message : String(error),
        ts: timestamp(),
      });
    }
  }

  async function reportStatus(input: ReportStatusInput): Promise<void> {
    const ts = timestamp();

    const status: PluginStatus = {
      plugin: input.plugin,
      state: input.state,
      summary: input.summary,
      ...(input.progress ? { progress: input.progress } : {}),
      ts,
    };

    safeLog(logger, "status", {
      plugin: input.plugin,
      state: input.state,
      summary: input.summary,
      detail: input.detail,
      progress: input.progress,
      ts,
    });

    await publish(statusChannel(input.plugin), status, logger);
  }

  async function clearStatus(plugin: string): Promise<void> {
    const ts = timestamp();

    safeLog(logger, "status-clear", { plugin, ts });

    const cleared: StatusCleared = { plugin, cleared: true, ts };
    await publish(statusChannel(plugin), cleared, logger);
  }

  return { reportStatus, clearStatus };
}

let moduleReporter: StatusReporter | null = null;

function getModuleReporter(): StatusReporter {
  if (!moduleReporter) moduleReporter = createStatusReporter();
  return moduleReporter;
}

/** Report a status using the lazily created module-level default reporter. */
export function reportStatus(input: ReportStatusInput): Promise<void> {
  return getModuleReporter().reportStatus(input);
}

/** Clear a plugin status using the lazily created module-level reporter. */
export function clearStatus(plugin: string): Promise<void> {
  return getModuleReporter().clearStatus(plugin);
}
