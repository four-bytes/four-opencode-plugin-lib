import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJsonlLogger } from "../src/logger";

describe("createJsonlLogger", () => {
  let home: string;
  const originalHome = process.env.HOME;
  const originalDebug = process.env.CC_DEBUG;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "jsonl-logger-"));
    process.env.HOME = home;
    process.env.CC_DEBUG = "true";
  });

  afterEach(() => {
    if (originalHome === undefined) delete process.env.HOME;
    else process.env.HOME = originalHome;
    if (originalDebug === undefined) delete process.env.CC_DEBUG;
    else process.env.CC_DEBUG = originalDebug;
    rmSync(home, { recursive: true, force: true });
  });

  const logDir = (plugin = "demo") => join(home, ".cache", "opencode", plugin);
  const today = () => new Date().toISOString().split("T")[0];

  function lastEvent(path: string) {
    const lines = readFileSync(path, "utf-8").trim().split("\n");
    return JSON.parse(lines[lines.length - 1]);
  }

  it("is a no-op when CC_DEBUG is not true", () => {
    delete process.env.CC_DEBUG;
    createJsonlLogger("demo")("noop", { a: 1 });
    expect(existsSync(logDir())).toBe(false);
  });

  it("writes the flat daily file without a scope", () => {
    createJsonlLogger("demo")("evt", { foo: "bar" });
    const path = join(logDir(), `debug-${today()}.jsonl`);
    expect(existsSync(path)).toBe(true);
    const event = lastEvent(path);
    expect(event.type).toBe("evt");
    expect(event.foo).toBe("bar");
    expect(typeof event.ts).toBe("number");
  });

  it("appends the scope suffix and evaluates it per write", () => {
    let scope = "sess-a";
    const log = createJsonlLogger("demo", { scope: () => scope });
    log("first", {});
    scope = "sess-b";
    log("second", {});
    expect(lastEvent(join(logDir(), `debug-sess-a-${today()}.jsonl`)).type).toBe("first");
    expect(lastEvent(join(logDir(), `debug-sess-b-${today()}.jsonl`)).type).toBe("second");
  });

  it("sanitizes unsafe scope characters", () => {
    createJsonlLogger("demo", { scope: () => "../bad/id" })("evt", {});
    expect(existsSync(join(logDir(), `debug-.._bad_id-${today()}.jsonl`))).toBe(true);
  });
});
