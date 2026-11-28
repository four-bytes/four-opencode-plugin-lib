// AC #73: a fresh consumer imports the tui-components subpath and type-checks
// against the shipped dist declarations — without any tsconfig `paths` override.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixtureDir = join(repoRoot, "fixtures", "tui-components-consumer");
const distEntry = join(repoRoot, "dist", "tui-components", "index.js");
const distTypes = join(repoRoot, "dist", "tui-components", "index.d.ts");

for (const file of [distEntry, distTypes]) {
  if (!existsSync(file)) {
    console.error(`Missing ${file} — run \`bun run build\` first.`);
    process.exit(1);
  }
}

const work = mkdtempSync(join(tmpdir(), "plugin-lib-tui-consumer-"));
try {
  cpSync(fixtureDir, work, { recursive: true });

  // Mimic an installed consumer: only the package itself is linked in.
  const scopeDir = join(work, "node_modules", "@four-bytes");
  mkdirSync(scopeDir, { recursive: true });
  symlinkSync(repoRoot, join(scopeDir, "opencode-plugin-lib"), "dir");

  const tsc = join(repoRoot, "node_modules", "typescript", "bin", "tsc");
  const result = spawnSync(process.execPath, [tsc, "--noEmit", "-p", work], {
    cwd: work,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    console.error("❌ tui-components consumer type-check failed");
    process.exit(result.status ?? 1);
  }
  console.log("✅ tui-components consumer type-checks without a paths override");
} finally {
  rmSync(work, { recursive: true, force: true });
}
