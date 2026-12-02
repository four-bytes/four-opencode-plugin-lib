import { build } from "bun";
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";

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

// V2 components subpath: the same sources, but bound to plain `solid-js` and
// `@opentui/solid` because a V2 host exposes those directly. The build plugin
// rewrites the components' single `opentui-runtime.js` indirection to
// `opentui-runtime-v2.ts`, so no source file has to know which host it runs on.
const componentsV2Result = await build({
  entrypoints: ["src/tui-components/index.ts"],
  outdir: "dist",
  target: "bun",
  format: "esm",
  naming: { entry: "tui-components-v2/index.js" },
  external: ["solid-js", "@opentui/solid", "@opentui/core"],
  plugins: [
    {
      name: "v2-runtime",
      setup(b) {
        // Exact relative specifier only: the components import
        // `../opentui-runtime.js`. A bare or third-party module that happens to
        // be named `opentui-runtime.js` must not be rewritten.
        b.onResolve({ filter: /^\.\.\/opentui-runtime\.js$/ }, (args) => {
          // Keep the import relative to the importer, only swap the file name:
          // the importer lives in `src/tui-components/`, the runtime in `src/`.
          const resolved = resolve(dirname(args.importer), args.path);
          return { path: resolved.replace(/opentui-runtime\.js$/, "opentui-runtime-v2.ts") };
        });
      },
    },
  ],
});
if (!componentsV2Result.success) {
  console.error("TUI components V2 build failed:", componentsV2Result.logs);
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

// V2 guard: the same sources built for a V2 host must not carry any V1 virtual
// id (the rewrite plugin maps them to `solid-js` / `@opentui/solid` instead).
const V2_DIR = "dist/tui-components-v2";
const v2Bundles = readdirSync(V2_DIR)
  .filter((name) => name.endsWith(".js"))
  .map((name) => `${V2_DIR}/${name}`);
const v2Offenders = v2Bundles.filter((file) =>
  readFileSync(file, "utf8").includes("opentui:runtime-module:"),
);
if (v2Offenders.length > 0) {
  console.error(
    `V2 bundles must not reference the V1 virtual runtime ids:\n` +
      v2Offenders.map((file) => `  - ${file}`).join("\n"),
  );
  process.exit(1);
}
// Match the emitted import statement, not any occurrence of the package name:
// a comment or an unrelated string literal must not satisfy this guard.
const V2_SOLID_IMPORT =
  /(?:^|\n)\s*import\b[^;]*?\bfrom\s*["']@opentui\/solid\/jsx-runtime["']/;
if (!V2_SOLID_IMPORT.test(readFileSync(`${V2_DIR}/index.js`, "utf8"))) {
  console.error(
    `${V2_DIR}/index.js does not import "@opentui/solid/jsx-runtime" — the runtime rewrite to opentui-runtime-v2.ts did not apply.`,
  );
  process.exit(1);
}
// The V1 bundle must keep the virtual ids: a silent rewrite to the V2 runtime
// is exactly the two-runtime bug the guard above prevents.
if (!readFileSync("dist/tui-components/index.js", "utf8").includes(HOST_SOLID)) {
  console.error(
    `dist/tui-components/index.js no longer imports "${HOST_SOLID}" — the V2 runtime rewrite leaked into the V1 build.`,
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
