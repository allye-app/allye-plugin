// Temporary home folders for the tests of the guided setup (ALY-329).
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after } from "node:test";

export const root = resolve(import.meta.dirname, "..");
export const read = (path) => readFileSync(join(root, path), "utf8");
export const TOOLS = ["claude-code", "codex", "opencode", "pi", "omp"];
export const ADDRESS = "https://mcp.allye.app/mcp";
export const KEY = "PLANTED-FALSE-KEY";
export const CONFIG = ".config/opencode/opencode.json";

const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
export const home = () => { const d = mkdtempSync(join(tmpdir(), "allye-tools-")); made.push(d); return d; };
export const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof text === "string" ? text : JSON.stringify(text)); return file; };
export const command = (h, name, text) => chmodSync(put(join(h, "bin", name), `#!/bin/sh\n${text}\n`), 0o755);
