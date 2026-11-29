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

export const STATUS_CHANNEL_PREFIX = "status/plugin";

export function statusChannel(plugin: string): string {
  // Encode the plugin segment so distinct ids (`a/b` vs `a_b`) never share a
  // retained channel. encodeURIComponent is reversible and leaves `-_.!~*'()`.
  return `${STATUS_CHANNEL_PREFIX}/${encodeURIComponent(plugin)}`;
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

const FALLBACK_RETRY_MS = 30_000;

let cachedPublisher: Promise<StatusPublisher> | null = null;
let cachedIsFallback = false;
let fallbackRetryAt = 0;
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
  if (cachedPublisher) {
    // Cache a real bus client for the process lifetime, but re-resolve a
    // process-local fallback after a short delay so a transient spawn race
    // (e.g. another instance starting the Go bus) can recover.
    if (!cachedIsFallback || Date.now() < fallbackRetryAt) {
      return cachedPublisher;
    }
    cachedPublisher = null;
  }

  let attempt: Promise<StatusPublisher>;
  attempt = BusClient.connect({ onWarn: () => {} })
    .then((client) => {
      cachedIsFallback = client.activePort === 0;
      if (cachedIsFallback) fallbackRetryAt = Date.now() + FALLBACK_RETRY_MS;
      return client as StatusPublisher;
    })
    .catch((error) => {
      if (cachedPublisher === attempt) cachedPublisher = null;
      throw error;
    });

  cachedPublisher = attempt;
  return attempt;
}

export function createStatusReporter(
  opts: StatusReporterOptions = {},
): StatusReporter {
  const now = opts.now ?? (() => Date.now());
  const logger = opts.logger ?? getDefaultLogger();
  // Version is set once per plugin and then retained on every later status.
  const versions = new Map<string, string>();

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

  // Serialize publishes so concurrent calls cannot arrive out of order and
  // leave the retained channel on an older state (or resurrect a cleared one).
  let publishChain: Promise<void> = Promise.resolve();

  function enqueue(task: () => Promise<void>): Promise<void> {
    const run = publishChain.then(task, task);
    publishChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  function publish(
    channel: string,
    payload: StatusPayload,
    logger: JsonlLogger,
  ): Promise<void> {
    return enqueue(async () => {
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
    });
  }

  async function reportStatus(input: ReportStatusInput): Promise<void> {
    const ts = timestamp();

    const providedVersion = input.version?.trim();
    if (providedVersion) versions.set(input.plugin, providedVersion);
    const version = providedVersion || versions.get(input.plugin);

    const status: PluginStatus = {
      plugin: input.plugin,
      state: input.state,
      summary: input.summary,
      ...(version ? { version } : {}),
      ...(input.progress ? { progress: input.progress } : {}),
      ts,
    };

    safeLog(logger, "status", {
      plugin: input.plugin,
      state: input.state,
      summary: input.summary,
      version,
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
