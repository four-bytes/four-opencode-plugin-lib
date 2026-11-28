import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { memoryBus } from "../src/memory-bus";
import type { BusEnvelope } from "../src/types";

describe("memoryBus", () => {
  beforeEach(() => memoryBus.clear());
  afterEach(() => memoryBus.clear());

  it("keeps two registrations of the same callback independent", () => {
    const seen: string[] = [];
    const callback = (envelope: BusEnvelope) => {
      seen.push(String((envelope.payload as { n: number }).n));
    };

    const unsubFirst = memoryBus.subscribe("t/dup", callback);
    const unsubSecond = memoryBus.subscribe("t/dup", callback);

    memoryBus.publish("t/dup", { n: 1 });
    expect(seen).toEqual(["1", "1"]);

    unsubFirst();
    memoryBus.publish("t/dup", { n: 2 });
    expect(seen).toEqual(["1", "1", "2"]);

    unsubSecond();
    memoryBus.publish("t/dup", { n: 3 });
    expect(seen).toEqual(["1", "1", "2"]);
  });

  it("isolates a throwing subscriber from the others", () => {
    const seen: string[] = [];
    const unsubBad = memoryBus.subscribe("t/iso", () => {
      throw new Error("boom");
    });
    const unsubGood = memoryBus.subscribe("t/iso", (envelope) => {
      seen.push(String((envelope.payload as { n: number }).n));
    });

    expect(() => memoryBus.publish("t/iso", { n: 1 })).not.toThrow();
    expect(seen).toEqual(["1"]);

    unsubBad();
    unsubGood();
  });

  it("isolates a throwing retained replay and still returns an unsubscribe", () => {
    memoryBus.publish("t/replay", { n: 1 });

    let calls = 0;
    const unsub = memoryBus.subscribe("t/replay", () => {
      calls += 1;
      if (calls === 1) throw new Error("replay boom");
    });

    expect(calls).toBe(1);
    expect(typeof unsub).toBe("function");

    memoryBus.publish("t/replay", { n: 2 });
    expect(calls).toBe(2);

    unsub();
    memoryBus.publish("t/replay", { n: 3 });
    expect(calls).toBe(2);
  });
});
