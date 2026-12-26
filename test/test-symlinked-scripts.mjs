// The plugin's scripts must also run when their folder is reached through a symbolic link or has a space in its name.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
for (const [script, args, want] of [
  ["install/skill-tool.mjs", ["tree-hash", join(root, "skills/bridge-medic")], /^[0-9a-f]{64}/],
  ["install/docs-check.mjs", ["--nope"], /unknown option/],
  ["install/bridge-check.mjs", ["run"], /bridge-check: missing --plan/],
]) test(`${script} runs through a link`, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "allye link-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  symlinkSync(root, join(dir, "plugin"));
  const r = spawnSync(process.execPath, [join(dir, "plugin", script), ...args], { encoding: "utf8" });
  assert.match(r.stdout + r.stderr, want);
});
