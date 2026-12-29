// Structure of crew/models.json and crew/harnesses.json (ALY-314: AC-11, AC-14, BR-05, BR-06).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const load = (name) => JSON.parse(readFileSync(new URL(`../crew/${name}.json`, import.meta.url), "utf8"));
const ROWS = ["coordinator", "planner", "builder", "reviewer", "security", "navigator", "searches"];
const RETIRED = { architect: "pathfinder", strategist: "pathfinder", pilot: "engineer", copilot: "engineer", medic: "inspector", watcher: "inspector",
  optimizer: "inspector", dispatcher: "commander", recon: "scout", armorer: "scout" };
const COMPANIES = ["anthropic", "openai", "google", "xai", "meta", "deepseek", "zai", "moonshot", "qwen", "mistral"];
const STRENGTHS = ["strong", "balanced", "fast"], EFFORTS = ["low", "medium", "high", "xhigh", "max"];

/** Every problem of a model table. A change that loses a field, adds a role or empties a strength is listed. */
function problems(t) {
  const out = [];
  const same = (a, b) => [...a].sort().join() === [...b].sort().join();
  if (!same(Object.keys(t.roles ?? {}), ROWS)) out.push("roles");
  for (const [name, row] of Object.entries(t.roles ?? {}))
    if (!STRENGTHS.includes(row.strength) || !EFFORTS.includes(row.effort) || !row.up) out.push(`role ${name}`);
  if (!same(Object.keys(t.retired ?? {}), Object.keys(RETIRED)) || Object.entries(RETIRED).some(([k, v]) => t.retired?.[k] !== v)) out.push("retired");
  if ("classic" in t) out.push("classic");
  if (!same(Object.keys(t.names ?? {}), ROWS)) out.push("names");
  const shown = Object.entries(t.names ?? {}).map(([row, n]) => [row, String(n.name).toLowerCase()]);
  for (const [row, n] of Object.entries(t.names ?? {})) if (!/^[A-Z][a-z]+$/.test(n.name ?? "") || !n.does) out.push(`name of ${row}`);
  if (new Set(shown.map(([, n]) => n)).size !== shown.length) out.push("names are not unique");
  // A name that is a key of another role would change what that key means.
  for (const [row, n] of shown) if ((ROWS.includes(n) && n !== row) || n in RETIRED || n === "all") out.push(`name of ${row} is taken`);
  if (!same(t.protected ?? [], ["planner", "reviewer", "security"])) out.push("protected");
  if (!same(Object.keys(t.companies ?? {}), COMPANIES)) out.push("companies");
  for (const [name, c] of Object.entries(t.companies ?? {})) {
    if (!/^https:\/\//.test(c.source ?? "")) out.push(`${name} source`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.reviewed ?? "")) out.push(`${name} reviewed`);
    if (!c.names?.length) out.push(`${name} names`);
    for (const s of STRENGTHS) {
      if (!c[s]?.length) out.push(`${name} ${s} is empty`);
      for (const m of c[s] ?? []) if (!(m.direct || m.openrouter) || !Array.isArray(m.efforts) || m.efforts.some((e) => !EFFORTS.includes(e))) out.push(`${name} ${s} entry`);
    }
  }
  return out;
}

test("the model table is complete", () => assert.deepEqual(problems(load("models")), []));

test("a missing field, an unknown role or an empty strength fails", () => {
  for (const [change, expected] of [
    [(t) => delete t.companies.openai.source, "openai source"],
    [(t) => delete t.companies.zai.reviewed, "zai reviewed"],
    [(t) => (t.roles.tester = { ...t.roles.builder }), "roles"],
    [(t) => delete t.retired.copilot, "retired"],
    [(t) => (t.retired.medic = "engineer"), "retired"],
    [(t) => (t.classic = {}), "classic"],
    [(t) => t.protected.push("copilot"), "protected"],
    [(t) => delete t.names.builder, "names"],
    [(t) => delete t.names.builder.does, "name of builder"],
    [(t) => (t.names.builder.name = "Scout"), "names are not unique"],
    [(t) => (t.names.builder.name = "Navigator"), "name of builder is taken"],
    [(t) => (t.names.builder.name = "Medic"), "name of builder is taken"],
    [(t) => (t.companies.meta.fast = []), "meta fast is empty"],
  ]) {
    const table = load("models");
    change(table);
    assert.ok(problems(table).includes(expected), expected);
  }
});

test("the table says where strengths come from and that companies differ (BR-06)", () => {
  const t = load("models");
  assert.match(t.note, /public descriptions and prices, not (from )?a benchmark/);
  assert.match(t.note, /same strength does not mean the same quality/i);
  assert.match(t.openrouterList, /^https:\/\/openrouter\.ai\//);
  assert.deepEqual(t.companies.google.balanced.map((m) => m.direct), ["gemini-helium", "gemini-4-hydrogen"]);
});

test("the harness texts name no role that is gone", () => {
  const gone = new RegExp(`\\b(${Object.keys(RETIRED).join("|")}|classic)\\b`, "i");
  // The one place: OpenCode settings under an old agent id still count (ALY-359).
  const OLD_IDS = "In OpenCode 1 an entry under an old id (agent.bridge- with architect, pilot, watcher, navigator or recon) counts for pathfinder, engineer, inspector, archivist or scout, in that order; a model under the new id wins. In OpenCode 2 the model and limits under an old id do not count: tell the user to rename it. ";
  const { harnesses } = load("harnesses");
  assert.equal(harnesses.opencode.check.split(OLD_IDS).length, 2);
  for (const [name, h] of Object.entries(harnesses)) assert.doesNotMatch(JSON.stringify(h).replace(name === "opencode" ? OLD_IDS : "", ""), gone, name);
});

test("ALY-355 AC-08: OpenCode gets the tool and the settings key of the running version", () => {
  const { opencode } = load("harnesses").harnesses;
  assert.equal(opencode.effortAt, "the agent.bridge-* (OpenCode 1) or agents.bridge-* (OpenCode 2) entries of its settings");
  assert.match(opencode.check, /^Before a dispatch read the effective model: agent\.bridge-\*\.model in OpenCode 1, agents\.bridge-\*\.model in OpenCode 2, which also reads the agent\.\* of version 1; with both for one id, only agents\.\* counts\. /);
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.ok(read("skills/bridge/flow.md").includes(" OpenCode 1: `task`, 2: `subagent`. "));
  const models = read("docs/bridge-models.md");
  for (const part of ["| 1 | `agent.bridge-engineer.model` | `task` |", "| 2 | `agents.bridge-engineer.model` | `subagent` |"]) assert.ok(models.includes(part), part);
});

test("Claude Code: the check names everything that can redirect an alias (R-02)", () => {
  const { check } = load("harnesses").harnesses["claude-code"];
  for (const part of ["Always pass model to an allye:bridge-* agent.", "ANTHROPIC_DEFAULT_OPUS_MODEL", "ANTHROPIC_DEFAULT_SONNET_MODEL",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL", "ANTHROPIC_DEFAULT_FABLE_MODEL", "ANTHROPIC_BASE_URL", "a cloud provider switch is set, never print values",
    "resolve again with --remapped-aliases.", "Ask the user first when CLAUDE_CODE_SUBAGENT_MODEL_FORCE is on."])
    assert.ok(check.includes(part), part);
});

test("the harness table covers every harness with a way, a source and a status (AC-11)", () => {
  const { harnesses } = load("harnesses");
  assert.deepEqual(Object.keys(harnesses).sort(), ["antigravity", "claude-code", "codex", "cursor", "gemini-cli", "omo", "omp", "openbot", "opencode", "pi", "windsurf-devin"]);
  for (const [name, h] of Object.entries(harnesses)) {
    assert.ok(["per-call", "per-agent", "level", "none"].includes(h.way), `${name} way`);
    assert.ok(["per-call", "user-only", "settings", "none"].includes(h.effort), `${name} effort`);
    assert.ok(h.source, `${name} source`);
    assert.ok(h.list === null || typeof h.list === "string", `${name} list`);
    assert.ok(h.check, `${name} check`);
    assert.equal(h.status, name === "claude-code" ? "verified" : "documented", name);
    if (h.way === "level") assert.ok(h.levels?.length, `${name} levels`);
  }
  const claude = harnesses["claude-code"];
  assert.match(claude.observed, /2026-12-27.*2\.1\.358.*[Nn]ot observed.*agent file/s);
  assert.match(claude.observed, /--agent ran on the alias of its agent file without --model, and on the --model one with it\. Not observed: the effort of an agent file\./);
  assert.deepEqual(claude.aliases, { strong: "opus", balanced: "sonnet", fast: "haiku" });
  assert.deepEqual(["codex", "pi", "omp", "opencode", "openbot"].map((n) => harnesses[n].list), ["codex debug models", "pi --list-models", "omp models", "opencode models", "list_models"]);
  assert.match(harnesses.omo.source, /^https:\/\/github\.com\/code-yeongyu\/oh-my-openagent/);
  assert.deepEqual(harnesses.antigravity.levels, ["inherit", "flash", "pro"]);
});

/** Every problem of the entries about helpers at the same time (ALY-328: AC-05, AC-10, D-10). */
function parallelProblems(harnesses) {
  const out = [];
  for (const [name, { parallel: p }] of Object.entries(harnesses)) {
    if (!p) continue; // unknown: one Engineer
    if (!["observed", "documented", "not possible"].includes(p.status)) out.push(`${name} status`);
    if (!p.note) out.push(`${name} note`);
    if (p.status === "not possible") { if ("limit" in p) out.push(`${name} limit`); continue; }
    if (!(p.limit === null || (Number.isInteger(p.limit) && p.limit > 0))) out.push(`${name} limit`);
    if (p.status === "observed" && !/\d{4}-\d{2}-\d{2}/.test(p.note ?? "")) out.push(`${name} is observed without a date`);
    if (p.status === "documented" && !(/^https:\/\//.test(p.source ?? "") && /Not observed\.$/.test(p.note ?? ""))) out.push(`${name} is documented without a source, or claims more`);
  }
  return out;
}
test("ALY-328 D-10: every supported harness says whether several helpers run at once, and only what was seen is observed", () => {
  const { harnesses } = load("harnesses");
  assert.deepEqual(parallelProblems(harnesses), []);
  const status = Object.fromEntries(Object.entries(harnesses).map(([n, h]) => [n, h.parallel?.status]));
  assert.deepEqual(status, { "claude-code": "observed", codex: "documented", opencode: "documented", pi: "not possible", omp: "documented", openbot: "observed",
    omo: undefined, cursor: undefined, "windsurf-devin": undefined, antigravity: undefined, "gemini-cli": undefined });
  for (const [change, expected] of [
    [(h) => (h.codex.parallel.status = "yes"), "codex status"],
    [(h) => (h.omp.parallel.limit = 0), "omp limit"],
    [(h) => delete h.codex.parallel.source, "codex is documented without a source, or claims more"],
    [(h) => (h.openbot.parallel.note = "seen"), "openbot is observed without a date"],
    [(h) => (h.pi.parallel.limit = 1), "pi limit"],
    [(h) => delete h.opencode.parallel.note, "opencode note"],
  ]) {
    const copy = load("harnesses").harnesses;
    change(copy);
    assert.ok(parallelProblems(copy).includes(expected), expected);
  }
});
