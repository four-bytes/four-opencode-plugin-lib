/**
 * Fallback and recovery flow tests for the plugin bus.
 *
 * Tests the BusTui/MemoryBusTui fallback behaviour that underpins the
 * useServiceBus hook (src/tui-hooks.ts):
 *   - BusTui.connect() throws when Go bus unavailable → MemoryBusTui fallback
 *   - Recovery: once Go bus starts, BusTui.connect() succeeds
 *   - ScopedBusTui.forService().forProject() chaining works correctly
 *
 * Each test starts its own bus process (hermetic) so tests can run in any order.
 */

import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import type { Subprocess } from "bun";
import { createServer as createTcpServer, type AddressInfo } from "node:net";
import { BusClient } from "../src/bus-client.js";
import { BusTui, MemoryBusTui } from "../src/bus-tui.js";
import { startBus, stopBus } from "./bus-test-support.js";

/**
 * Reserve an ephemeral loopback port, then release it. The returned port has
 * no listener, so a WebSocket connect to it is refused deterministically.
 * Purely in-process — no host process is inspected or signalled.
 */
async function reserveClosedPort(): Promise<number> {
  const server = createTcpServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

/**
 * In-process TCP stub that accepts a connection and immediately closes it, so
 * the WebSocket handshake is refused. Bound to an ephemeral loopback port —
 * never the host's real bus, and never a host process.
 */
async function startRefusingStub(): Promise<{
  port: number;
  close: () => Promise<void>;
}> {
  const server = createTcpServer((socket) => socket.destroy());
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe("Bus fallback and recovery flow", () => {
  // ═══════════════════════════════════════════════════════════════════
  // Test 1: MemoryBusTui works as in-process fallback
  // ═══════════════════════════════════════════════════════════════════
  describe("MemoryBusTui fallback", () => {
    it("subscribes and receives published messages in-process", async () => {
      // This is the fallback path useServiceBus takes when BusTui.connect() fails
      const tui = new MemoryBusTui();

      const received: unknown[] = [];
      tui.subscribe("fallback/test", (msg) => {
        received.push(msg.payload);
      });

      // Publish via a second MemoryBusTui instance (same MemoryBus singleton)
      const tui2 = new MemoryBusTui();
      tui2.publish("fallback/test", { inMemory: true, value: 42 });

      await new Promise((r) => setTimeout(r, 100));

      expect(received.length).toBe(1);
      expect((received[0] as any).inMemory).toBe(true);
      expect((received[0] as any).value).toBe(42);

      tui.close();
      tui2.close();
    });

    it("forService().forSession() prefixes channels correctly", () => {
      const tui = new MemoryBusTui();

      const received: unknown[] = [];
      tui.forService("myplugin").forSession("ses_123").subscribe("event", (msg) => {
        received.push(msg.payload);
      });

      // Publish from another MemoryBusTui with the same prefix structure
      const tui2 = new MemoryBusTui();
      tui2
        .forService("myplugin")
        .forSession("ses_123")
        .publish("event", { sessionMsg: true });

      expect(received.length).toBe(1);
      expect((received[0] as any).sessionMsg).toBe(true);

      tui.close();
      tui2.close();
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  // Test 2: BusTui.connect() throws when the endpoint is unavailable
  //
  // The endpoint is injected (closed port / refusing stub), so these tests
  // never inspect or signal a host process and are deterministic whether or
  // not a real four-local-bus is already running on port 4099.
  // ═══════════════════════════════════════════════════════════════════
  describe("BusTui.connect() throws without Go bus", () => {
    it("throws when the injected port has no listener", async () => {
      const port = await reserveClosedPort();
      await expect(BusTui.connect(1000, { port })).rejects.toThrow();
    });

    it("throws when a stub endpoint refuses the WebSocket handshake", async () => {
      const stub = await startRefusingStub();
      try {
        await expect(
          BusTui.connect(1000, { port: stub.port }),
        ).rejects.toThrow();
      } finally {
        await stub.close();
      }
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  // Test 3: Go bus recovery — connect fails → bus starts → connect succeeds
  // ═══════════════════════════════════════════════════════════════════
  describe("Go bus recovery", () => {
    it("BusTui.connect() succeeds after bus starts", async () => {
      // Start bus
      const { proc, port } = await startBus();

      try {
        // Now BusTui.connect() should succeed
        const tui = await BusTui.connect(5000, { port });

        const received: unknown[] = [];
        tui.subscribe("recovery/test", (msg) => received.push(msg.payload));

        await new Promise((r) => setTimeout(r, 200));

        const client = await BusClient.connect({ port });
        await client.publish("recovery/test", { recovered: true });

        await new Promise((r) => setTimeout(r, 500));

        expect(received.length).toBe(1);
        expect((received[0] as any).recovered).toBe(true);

        tui.close();
      } finally {
        await stopBus(proc);
      }
    });

    it("messages published before subscribe arrive via last-value cache", async () => {
      const { proc, port } = await startBus();

      try {
        const client = await BusClient.connect({ port });
        await client.publish("recovery/cached", { cached: true });

        await new Promise((r) => setTimeout(r, 100));

        const tui = await BusTui.connect(undefined, { port });
        const received: unknown[] = [];
        tui.subscribe("recovery/cached", (msg) => received.push(msg.payload));

        await new Promise((r) => setTimeout(r, 500));

        // BusTui last-value cache delivers cached message on subscribe
        expect(received.length).toBe(1);
        expect((received[0] as any).cached).toBe(true);

        tui.close();
      } finally {
        await stopBus(proc);
      }
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  // Test 4: ScopedBusTui.forProject() regression (P1 bug #10)
  // ═══════════════════════════════════════════════════════════════════
  describe("ScopedBusTui.forProject() chaining (P1 bug #10 regression)", () => {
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

    it("forService().forProject().publish() delivers to correct channel", async () => {
      const tui = await BusTui.connect(undefined, { port: busPort });

      const received: unknown[] = [];
      // Subscribe to the fully-scoped channel
      tui.subscribe("test/abc/status", (msg) => received.push(msg.payload));

      await new Promise((r) => setTimeout(r, 200));

      // Publish using scoped chain
      tui.forService("test").forProject("abc").publish("status", { x: 1 });

      await new Promise((r) => setTimeout(r, 500));

      expect(received.length).toBe(1);
      expect((received[0] as any).x).toBe(1);

      tui.close();
    });

    it("forService().forProject() composes with BusClient correctly", async () => {
      const tui = await BusTui.connect(undefined, { port: busPort });

      const received: unknown[] = [];
      tui.subscribe("svc/proj_99/event", (msg) => received.push(msg.payload));

      await new Promise((r) => setTimeout(r, 200));

      const client = await BusClient.connect({ port: busPort });
      await client.forService("svc").forProject("proj_99").publish("event", {
        composed: true,
      });

      await new Promise((r) => setTimeout(r, 500));

      expect(received.length).toBe(1);
      expect((received[0] as any).composed).toBe(true);

      tui.close();
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  // Test 5: useServiceBus recovery simulation
  //         (BusTui.connect() fails → MemoryBusTui → retry → real bus)
  // ═══════════════════════════════════════════════════════════════════
  describe("useServiceBus recovery simulation", () => {
    it("after MemoryBusTui fallback, retry picks up real BusTui", async () => {
      // Step 1: No bus running — BusTui.connect() would fail
      // (MemoryBusTui fallback handles this)

      // Simulate useServiceBus behaviour: catch connect() failure,
      // fall back to MemoryBusTui, then retry after bus starts
      let activeBus: BusTui = new MemoryBusTui();

      const receivedMemory: unknown[] = [];
      activeBus.subscribe("retry/channel", (msg) => receivedMemory.push(msg.payload));

      // Step 2: Start bus in background (simulates 5s retry timer firing)
      const { proc, port } = await startBus();

      try {
        // Step 3: Retry connect() — should now succeed with real BusTui
        let connectSucceeded = false;
        try {
          const realBus = await BusTui.connect(5000, { port });
          activeBus.close(); // close MemoryBusTui
          activeBus = realBus;
          connectSucceeded = true;
        } catch {
          // still failed — bus may not have written port yet
        }

        expect(connectSucceeded).toBe(true);

        // Step 4: Real BusTui should receive messages
        const receivedReal: unknown[] = [];
        activeBus.subscribe("retry/channel", (msg) => receivedReal.push(msg.payload));

        await new Promise((r) => setTimeout(r, 200));

        const client = await BusClient.connect({ port });
        await client.publish("retry/channel", { viaRealBus: true });

        await new Promise((r) => setTimeout(r, 500));

        // MemoryBusTui should NOT have received the new message (it was closed)
        // Real BusTui should have received it
        expect(receivedMemory.length).toBe(0);
        expect(receivedReal.length).toBe(1);
        expect((receivedReal[0] as any).viaRealBus).toBe(true);
      } finally {
        activeBus.close();
        await stopBus(proc);
      }
    });

    it("MemoryBusTui close does not affect real BusTui (isolation)", async () => {
      const { proc, port } = await startBus();

      try {
        const memoryTui = new MemoryBusTui();
        const realTui = await BusTui.connect(undefined, { port });

        // Publish to both busses
        memoryTui.publish("isolation/test", { from: "memory" });
        realTui.subscribe("isolation/test", () => {});

        await new Promise((r) => setTimeout(r, 100));

        // Closing memory bus must not close real bus
        memoryTui.close();

        // Real bus should still be functional
        const received: unknown[] = [];
        realTui.subscribe("isolation/test", (msg) => received.push(msg.payload));

        await new Promise((r) => setTimeout(r, 200));

        const client = await BusClient.connect({ port });
        await client.publish("isolation/test", { stillAlive: true });

        await new Promise((r) => setTimeout(r, 500));

        expect(received.length).toBe(1);
        expect((received[0] as any).stillAlive).toBe(true);

        realTui.close();
      } finally {
        await stopBus(proc);
      }
    });
  });
});
