/**
 * Integration tests for the plugin bus (Go binary path).
 *
 * These tests start the real Go bus binary and test the full HTTP+WebSocket path.
 *
 * NOTE: `BusTui.connect()` throws if the Go binary is not reachable.
 * Callers that explicitly want in-process mode should construct
 * `MemoryBusTui` (or `MemoryBusClient`) directly.
 */

import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import type { Subprocess } from "bun";
import { BusClient } from "../src/bus-client.js";
import { BusTui } from "../src/bus-tui.js";
import { startBus, stopBus } from "./bus-test-support.js";

describe("Plugin Bus Integration", () => {
  let busProcess: Subprocess | null = null;
  let busPort = 0;

  beforeAll(async () => {
    // Start our own bus and target its reported port (4099, or 4098 when the
    // host's live bus already holds 4099) so tests never share host bus state.
    const started = await startBus();
    busProcess = started.proc;
    busPort = started.port;
  }, 10000);

  afterAll(async () => {
    await stopBus(busProcess);
  });

  it("starts and reports healthy", async () => {
    const client = await BusClient.connect({ port: busPort });
    const healthy = await client.healthCheck();
    expect(healthy).toBe(true);
    expect(client.activePort).toBe(busPort);
  });

  it("publishes and receives via last-value cache", async () => {
    const client = await BusClient.connect({ port: busPort });

    // Publish a message
    await client.publish("test/integration", { hello: "world", count: 42 });

    // Connect BusTui and subscribe — should receive cached message
    const tui = await BusTui.connect(undefined, { port: busPort });

    const received: unknown[] = [];
    tui.subscribe("test/integration", (msg) => {
      received.push(msg.payload);
    });

    // Wait for message delivery (last-value cache delivers on subscribe)
    await new Promise((r) => setTimeout(r, 500));

    expect(received.length).toBe(1);
    expect((received[0] as any).hello).toBe("world");
    expect((received[0] as any).count).toBe(42);

    tui.close();
  });

  it("delivers real-time messages after subscription", async () => {
    const client = await BusClient.connect({ port: busPort });
    const tui = await BusTui.connect(undefined, { port: busPort });

    const received: unknown[] = [];
    tui.subscribe("test/realtime", (msg) => {
      received.push(msg.payload);
    });

    // Wait for subscription to register on the server
    await new Promise((r) => setTimeout(r, 200));

    // Publish after subscription
    await client.publish("test/realtime", { live: true });

    await new Promise((r) => setTimeout(r, 500));

    expect(received.length).toBe(1);
    expect((received[0] as any).live).toBe(true);

    tui.close();
  });

  it("supports wildcard channel matching", async () => {
    const client = await BusClient.connect({ port: busPort });
    const tui = await BusTui.connect(undefined, { port: busPort });

    const received: unknown[] = [];
    tui.subscribe("test/+/wildcard", (msg) => {
      received.push({ channel: msg.channel, payload: msg.payload });
    });

    await new Promise((r) => setTimeout(r, 200));

    await client.publish("test/foo/wildcard", { id: 1 });
    await client.publish("test/bar/wildcard", { id: 2 });
    await client.publish("test/baz/other", { id: 3 }); // should NOT match

    await new Promise((r) => setTimeout(r, 500));

    expect(received.length).toBe(2);
    expect((received[0] as any).payload.id).toBe(1);
    expect((received[1] as any).payload.id).toBe(2);

    tui.close();
  });

  it("handles unsubscription", async () => {
    const client = await BusClient.connect({ port: busPort });
    const tui = await BusTui.connect(undefined, { port: busPort });

    const received: unknown[] = [];
    const unsub = tui.subscribe("test/unsub", (msg) => {
      received.push(msg.payload);
    });

    await new Promise((r) => setTimeout(r, 200));

    // First publish — should be received
    await client.publish("test/unsub", { n: 1 });
    await new Promise((r) => setTimeout(r, 200));

    // Unsubscribe
    unsub();
    await new Promise((r) => setTimeout(r, 200));

    // Second publish — should NOT be received
    await client.publish("test/unsub", { n: 2 });
    await new Promise((r) => setTimeout(r, 200));

    expect(received.length).toBe(1);
    expect((received[0] as any).n).toBe(1);

    tui.close();
  });
});
