import { build } from "bun";
import { readFileSync, readdirSync, rmSync } from "node:fs";

// Clear stale artifacts (e.g. old untranspiled .jsx copies) before rebuilding
rmSync("dist", { recursive: true, force: true });

const result = await build({
  entrypoints: ["src/index.ts"],
  outdir: "dist",
  target: "bun",
  format: "esm",
  minify: true,
  external: ["@opencode-ai/plugin"],
});

if (!result.success) {
  console.error("Build failed:", result.logs);
  process.exit(1);
}

// Build TUI entry point (separate bundle for opencode TUI plugins). Solid must
// resolve through the host runtime module exactly like tui-components: a second
// `solid-js` instance creates signals that the host's effects never observe, so
// a StatusPanel would stay frozen. `solid-js` stays external on purpose so an
// accidental direct import remains visible to the build guard below instead of
// being bundled into a second runtime.
const tuiResult = await build({
  entrypoints: ["src/tui.ts"],
  outdir: "dist",
  target: "bun",
  format: "esm",
  external: [
    "solid-js",
    "opentui:runtime-module:solid-js",
    "opentui:runtime-module:%40opentui%2Fsolid%2Fjsx-runtime",
    "@opentui/solid",
  ],
});
if (!tuiResult.success) {
  console.error("TUI build failed:", tuiResult.logs);
  process.exit(1);
}

// TUI components subpath. The components use no JSX, but they do import the
// `opentui:runtime-module:*` virtual ids that only exist inside the OpenCode
// TUI process, so those stay external. Ship compiled JS plus the declarations
// from tsc below instead of the raw TypeScript sources: consumers must never
// type-check (or transpile) library internals.
//
// One bundle serves both hosts. The V2 host resolves `opentui:runtime-module:*`
// even for code under `node_modules` (verified in an isolated V2 host: this
// bundle loaded, rendered and shared one Solid instance), so a second bundle
// against plain `@opentui/solid` is unnecessary — and it crashes the host with
// "No renderer found" (go-meter). Never add one back.
const componentsResult = await build({
  entrypoints: ["src/tui-components/index.ts"],
  outdir: "dist",
  target: "bun",
  format: "esm",
  naming: { entry: "tui-components/index.js" },
  external: [
    "opentui:runtime-module:solid-js",
    "opentui:runtime-module:%40opentui%2Fsolid%2Fjsx-runtime",
    "@opentui/core",
  ],
});
if (!componentsResult.success) {
  console.error("TUI components build failed:", componentsResult.logs);
  process.exit(1);
}

// AC #79: the shipped TUI bundles must share the host's single Solid runtime.
// StatusPanel/StatusLine effects only observe signals created by the module the
// host provides (`opentui:runtime-module:solid-js`); a plain `solid-js` import in
// any TUI bundle silently reintroduces the two-runtime bug.
const HOST_SOLID = "opentui:runtime-module:solid-js";
const PLAIN_SOLID_IMPORT = /(?:\bfrom\s+|\bimport\s+)["']solid-js["']/;
const tuiBundles = [
  "dist/tui.js",
  ...readdirSync("dist/tui-components")
    .filter((name) => name.endsWith(".js"))
    .map((name) => `dist/tui-components/${name}`),
];
const offenders = tuiBundles.filter((file) =>
  PLAIN_SOLID_IMPORT.test(readFileSync(file, "utf8")),
);
if (offenders.length > 0) {
  console.error(
    `TUI bundles must import Solid from "${HOST_SOLID}", not plain "solid-js":\n` +
      offenders.map((file) => `  - ${file}`).join("\n"),
  );
  process.exit(1);
}
if (!readFileSync("dist/tui.js", "utf8").includes(HOST_SOLID)) {
  console.error(`dist/tui.js does not import "${HOST_SOLID}".`);
  process.exit(1);
}
// The one shipped components bundle must keep the virtual ids: a rewrite to
// plain `solid-js` / `@opentui/solid` is exactly the two-runtime bug the guards
// above prevent.
if (!readFileSync("dist/tui-components/index.js", "utf8").includes(HOST_SOLID)) {
  console.error(
    `dist/tui-components/index.js does not import "${HOST_SOLID}" — it must resolve Solid through the host runtime.`,
  );
  process.exit(1);
}

// Generate declarations with tsc
const { spawnSync } = await import("child_process");
const tsc = spawnSync("npx", ["tsc", "--emitDeclarationOnly", "--declaration"], {
  stdio: "inherit",
  cwd: process.cwd(),
});
if (tsc.status !== 0) {
  console.error("TSC declaration generation failed");
  process.exit(1);
}

console.log("✅ Built @four-bytes/opencode-plugin-lib");
