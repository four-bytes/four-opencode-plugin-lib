/**
 * Regression test for P1 bug #10:
 *   ScopedBusTui.close() / ScopedBusClient.close() must NOT tear down
 *   the shared parent bus connection.
 *
 * Starts its own Go bus binary so it is hermetic — does not depend on
 * the integration test fixture or any pre-running bus.
 */

import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import type { Subprocess } from "bun";
import { BusClient } from "../src/bus-client.js";
import { BusTui } from "../src/bus-tui.js";
import { startBus, stopBus } from "./bus-test-support.js";

describe("Scoped bus close (P1 bug #10)", () => {
  let busProcess: Subprocess | null = null;
  let busPort = 0;

  beforeAll(async () => {
    const started = await startBus();
    busProcess = started.proc;
    busPort = started.port;
  }, 10000);

  afterAll(async () => {
    await stopBus(busProcess);
  });

  it("ScopedBusTui.close() does not close the parent bus", async () => {
    const tui = await BusTui.connect(undefined, { port: busPort });
    const scopedA = tui.forService("pluginA");
    const scopedB = tui.forService("pluginB");

    const receivedA: unknown[] = [];
    const receivedB: unknown[] = [];
    scopedA.subscribe("status", (msg) => receivedA.push(msg.payload));
    scopedB.subscribe("status", (msg) => receivedB.push(msg.payload));

    await new Promise((r) => setTimeout(r, 200));

    // The bug: this used to call inner.close() and kill the shared bus
    scopedA.close();
    await new Promise((r) => setTimeout(r, 100));

    // scopedB and the parent bus must still receive messages
    const client = await BusClient.connect({ port: busPort });
    await client.publish("pluginB/status", { ok: true });
    await new Promise((r) => setTimeout(r, 500));

    expect(receivedB.length).toBe(1);
    expect((receivedB[0] as any).ok).toBe(true);

    tui.close();
  });

  it("ScopedBusClient.close() is a no-op (defense in depth)", async () => {
    const client = await BusClient.connect({ port: busPort });
    const scopedC = client.forService("pluginC");

    // Should be safe to call — and must not break the parent
    scopedC.close();

    // Parent client must still work
    await expect(
      client.publish("pluginC/status", { after: "scopedC.close()" }),
    ).resolves.toBeUndefined();
  });

  it("scoped close can be called multiple times safely", async () => {
    const tui = await BusTui.connect(undefined, { port: busPort });
    const scoped = tui.forService("pluginD");

    // Idempotent — multiple scoped.close() must not compound
    scoped.close();
    scoped.close();
    scoped.close();

    // Parent still healthy
    const client = await BusClient.connect({ port: busPort });
    await expect(
      client.publish("pluginD/status", { n: 1 }),
    ).resolves.toBeUndefined();

    tui.close();
  });
});
