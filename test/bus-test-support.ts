/**
 * Shared helper for bus-backed tests.
 *
 * `four-local-bus` binds the fixed port 4099 and falls back to 4098 when that
 * port is taken (no flags/env to steer it). It prints `{"port":N}` on stdout
 * once bound, so tests can target the bus they spawned instead of the host's
 * live bus. That keeps the suite deterministic whether or not a real bus is
 * already running, and avoids polluting the host bus' retained last-value cache.
 *
 * Note: default `bun test` runs test files serially. The bus exposes only two
 * fixed ports (4099, 4098), so spawning one bus per file assumes that serial
 * execution; `--max-concurrency` with many bus files would exhaust them.
 */

import { spawn, type Subprocess } from "bun";
import { homedir } from "node:os";
import { join } from "node:path";

const BUS_BINARY = join(homedir(), ".local", "bin", "four-local-bus");

export interface StartedBus {
  proc: Subprocess;
  /** Port the spawned bus bound to (4099, or 4098 when the host bus holds 4099). */
  port: number;
}

export async function startBus(timeoutMs = 5000): Promise<StartedBus> {
  const proc = spawn([BUS_BINARY], { stdio: ["ignore", "pipe", "ignore"] });
  try {
    const port = await readReportedPort(proc, timeoutMs);
    return { proc, port };
  } catch (err) {
    proc.kill();
    throw err;
  }
}

export async function stopBus(proc: Subprocess | null): Promise<void> {
  if (proc) {
    proc.kill();
    await proc.exited;
  }
}

/** Read the single `{"port":N}` line the bus prints after binding. */
function readReportedPort(proc: Subprocess, timeoutMs: number): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn();
    };

    timer = setTimeout(
      () =>
        settle(() =>
          reject(new Error(`bus did not report a port within ${timeoutMs}ms`)),
        ),
      timeoutMs,
    );

    const stdout = proc.stdout;
    if (!stdout) {
      settle(() => reject(new Error("bus stdout is not piped")));
      return;
    }

    const reader = stdout.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    void (async () => {
      try {
        while (!settled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const info = JSON.parse(trimmed) as { port?: unknown };
              if (typeof info.port === "number" && info.port > 0) {
                settle(() => resolve(info.port as number));
                // One line is all the bus prints; release the pipe so a stray
                // later write can never block the child on backpressure.
                void reader.cancel().catch(() => {});
                return;
              }
            } catch {
              // not JSON yet — keep reading
            }
          }
        }
        settle(() =>
          reject(
            new Error(
              "bus exited before reporting a port (are ports 4099 and 4098 already in use?)",
            ),
          ),
        );
      } catch (err) {
        settle(() =>
          reject(err instanceof Error ? err : new Error(String(err))),
        );
      } finally {
        reader.releaseLock();
      }
    })();
  });
}
