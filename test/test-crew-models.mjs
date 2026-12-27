// The model resolver (ALY-314: AC-01 to AC-06, AC-08, AC-10, AC-12, AC-15, BR-01 to BR-04, NFR-01).
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const SCRIPT = join(root, "install/crew-models.mjs");
const TABLE = JSON.parse(readFileSync(join(root, "crew/models.json"), "utf8"));

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "allye-models-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const write = (dir, name, data) => {
  const path = join(dir, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof data === "string" ? data : JSON.stringify(data));
  return path;
};
const cli = (args, input, env) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", input, env: env ?? process.env });

/** Runs the resolver with files made from plain values. */
function run(t, { harness = "codex", current = "anthropic/claude-sonnet-5-6", available, project, user, set = [], remapped, classic = true } = {}) {
  const dir = temp(t), args = ["--harness", harness, "--current", current];
  if (available) args.push("--available", write(dir, "available.txt", available.join("\n")));
  if (project !== undefined) args.push("--project", write(dir, "project.json", project));
  if (user !== undefined) args.push("--user", write(dir, "user.json", user));
  for (const s of set) args.push("--set", s);
  if (remapped) args.push("--remapped-aliases");
  if (classic) args.push("--classic");
  const r = cli(args);
  assert.equal(r.status, 0, r.stderr);
  return { ...JSON.parse(r.stdout), stdout: r.stdout, dir };
}
const roles = (entries) => ({ version: 1, models: { roles: entries } });

const A = ["anthropic/claude-opus-5-6", "anthropic/claude-sonnet-5-6", "anthropic/claude-haiku-5-5"];
const OR = ["openrouter/anthropic/claude-opus-5.6", "openrouter/anthropic/claude-sonnet-5.6", "openrouter/anthropic/claude-haiku-5.5",
  "openrouter/openai/gpt-6.3-astra", "openrouter/openai/gpt-6.2-sol"];
const ALL_ROLES = [...Object.keys(TABLE.roles), ...Object.keys(TABLE.classic)];

// --- recommendation ---------------------------------------------------------

test("every role gets the model of its strength (AC-02)", (t) => {
  const r = run(t, { available: A });
  assert.deepEqual(Object.keys(r.roles).sort(), [...ALL_ROLES].sort());
  const got = Object.fromEntries(Object.entries(r.roles).map(([k, v]) => [k, `${v.model.split("/")[1]} ${v.effort} ${v.from}`]));
  for (const k of ["planner", "security", "architect", "strategist", "shield"]) assert.equal(got[k], "claude-opus-5-6 high recommended", k);
  assert.equal(got.coordinator, "claude-sonnet-5-6 null recommended", "nothing sets the effort of the main conversation");
  for (const k of ["builder", "reviewer", "navigator", "dispatcher", "pilot", "copilot", "medic", "watcher", "optimizer"]) assert.equal(got[k], "claude-sonnet-5-6 medium recommended", k);
  for (const k of ["searches", "recon", "armorer"]) assert.equal(got[k], "claude-haiku-5-5 medium recommended", k);
  assert.equal(r.roles.planner.pass, "anthropic/claude-opus-5-6");
  assert.equal(r.roles.builder.pass, "anthropic/claude-sonnet-5-6", "the current model is passed too (AC-08)");
});

// Expected ids by hand, from the facts the table was written from: [company segment, current, strong, balanced, fast].
const DIRECT = [
  ["anthropic", "claude-sonnet-5-6", "claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"],
  ["openai", "gpt-6.2-sol", "gpt-6.3-astra", "gpt-6.2-sol", "gpt-6-luna"],
  ["google", "gemini-helium", "gemini-4-carbon", "gemini-helium", "gemini-3.5-flash-lite"],
  ["x-ai", "grok-4.7", "grok-4.7", "grok-4.7", "grok-4.3"],
  ["meta", "muse-spark-1.3", "muse-wonder-1.0", "muse-spark-1.3", "muse-ember-1.1"],
  ["deepseek", "deepseek-flash", "deepseek-v4-pro", "deepseek-flash", "deepseek-flash"],
  ["z-ai", "glm-5.3", "glm-5.4", "glm-5.3", "glm-5.3-flash"],
  ["moonshot", "kimi-k3.1-pro", "kimi-k3.1-pro", "kimi-k3.1-pro", null],
  ["qwen", "qwen4-max", "qwen4-max", "qwen4-max", "qwen3.8-flash"],
  ["mistral", "mistral-large-4", "mistral-large-4", "mistral-large-4", "mistral-5-flash"],
];
const ROUTED = [
  ["anthropic", "claude-sonnet-5.6", "claude-opus-5.6", "claude-sonnet-5.6", "claude-haiku-5.5"],
  ["openai", "gpt-6.2-sol", "gpt-6.3-astra", "gpt-6.2-sol", "gpt-6-luna"],
  ["google", "gemini-4-hydrogen", "gemini-4-carbon", "gemini-helium", "gemini-3.5-flash-lite"],
  ["x-ai", "grok-4.7", "grok-4.7", "grok-4.7", "grok-4.3"],
  ["meta", "muse-spark-1.3", "muse-wonder", "muse-spark-1.3", "muse-ember-1.1"],
  ["deepseek", "deepseek-v4.1-flash", "deepseek-v4-pro-0813", "deepseek-v4.1-flash-1214", "deepseek-v4.1-flash-1214"],
  ["z-ai", "glm-5.3", "glm-5.4", "glm-5.3", "glm-5.3-flash"],
  ["moonshotai", "kimi-k3.1-pro", "kimi-k3.1-pro", "kimi-k3.1-pro", "kimi-k3.2-flash"],
  ["qwen", "qwen4-max", "qwen4-max", "qwen4-max", "qwen3.8-flash"],
  ["mistralai", "mistral-large-4-0", "mistral-large-4-0", "mistral-large-4-0", "mistral-5-flash"],
];
for (const [route, rows] of [["direct", DIRECT], ["openrouter", ROUTED]])
  test(`ten companies, ${route} (AC-02, AC-03)`, (t) => {
    for (const [company, current, strong, balanced, fast] of rows) {
      const prefix = route === "direct" ? company : `openrouter/${company}`;
      const full = (m) => `${prefix}/${m}`;
      const r = run(t, { current: full(current), available: [current, strong, balanced, fast].filter(Boolean).map(full) });
      assert.equal(r.roles.planner.model, full(strong), `${company} strong`);
      assert.equal(r.roles.builder.model, full(balanced), `${company} balanced`);
      assert.equal(r.roles.searches.model, full(fast ?? current), `${company} fast`);
      assert.equal(r.roles.searches.from, fast ? "recommended" : "current", company);
    }
  });

test("unknown list, unknown company and no match keep the current model with a warning (AC-03)", (t) => {
  const noList = run(t, {});
  assert.equal(noList.roles.planner.model, "anthropic/claude-sonnet-5-6");
  assert.equal(noList.roles.planner.from, "current");
  assert.match(noList.roles.planner.warning, /list of models is unknown/);
  assert.equal(noList.roles.builder.from, "recommended", "the current model is known without a list");
  const empty = run(t, { available: [] });
  assert.match(empty.roles.planner.warning, /list of models is unknown/);
  // An unrecognised segment is an unknown company, even with a known model name.
  for (const current of ["ollama/my-model", "myhost/claude-sonnet-5-6", "local-model"]) {
    const r = run(t, { current, available: [current, ...A] });
    for (const v of Object.values(r.roles)) { assert.equal(v.model, current); assert.equal(v.from, "current"); assert.match(v.warning, /not in the table/); }
  }
  const none = run(t, { available: ["anthropic/claude-sonnet-5-6"] });
  assert.match(none.roles.security.warning, /no strong model .* is known to be available/);
});

test("route is everything before the company, and a bare id has none (BR-02)", (t) => {
  const other = run(t, { current: "openrouter/anthropic/claude-sonnet-5.6", available: [...A, "proxy/openrouter/anthropic/claude-opus-5.6", "anthropic/claude-opus-5.6"] });
  assert.equal(other.roles.planner.from, "current");
  const bare = run(t, { current: "claude-sonnet-5-6", available: ["claude-opus-5-6", ...A] });
  assert.equal(bare.roles.planner.model, "claude-sonnet-5-6");
  assert.match(bare.roles.planner.warning, /names no route/);
});

test("a recommendation keeps exactly the current suffix", (t) => {
  const free = run(t, { current: `${OR[1]}:free`, available: [OR[0], `${OR[2]}:free`] });
  assert.equal(free.roles.planner.from, "current", "no suffix is another suffix");
  assert.equal(free.roles.searches.model, `${OR[2]}:free`);
  const plain = run(t, { current: OR[1], available: [`${OR[0]}:tee`, OR[2]] });
  assert.equal(plain.roles.planner.from, "current");
});

test("a ~ id is never recommended, unless it is the current model", (t) => {
  const r = run(t, { current: OR[1], available: ["openrouter/~anthropic/claude-opus-latest", "openrouter/anthropic/~claude-opus-5.6"] });
  assert.equal(r.roles.planner.model, OR[1]);
  const tilde = "openrouter/~anthropic/claude-opus-latest";
  for (const v of Object.values(run(t, { current: tilde, available: [...OR, tilde] }).roles)) assert.equal(v.model, tilde);
});

test("names of object properties are not roles, companies or harnesses", (t) => {
  const r = run(t, { current: "constructor/toString", available: A });
  assert.equal(r.roles.builder.model, "constructor/toString");
  assert.equal(cli(["--harness", "constructor", "--current", A[0]]).status, 2);
  assert.equal(cli(["--harness", "codex", "--current", A[0], "--set", "constructor=x"]).status, 2);
});

test("an id that is not plain ASCII is refused before any comparison", (t) => {
  // U+212A lowercases to "k".
  const r = cli(["--harness", "codex", "--current", "moonshot/\u212Aimi-k3.1-pro"]);
  assert.equal(r.status, 2); assert.doesNotMatch(r.stderr, /imi/);
  const listed = run(t, { current: "moonshot/kimi-k3.2-flash", available: ["moonshot/\u212Aimi-k3.1-pro"] });
  assert.equal(listed.roles.planner.from, "current");
});

test("an effort the model does not offer is left out and said", (t) => {
  const r = run(t, { current: "z-ai/glm-5.3", available: ["z-ai/glm-5.3", "z-ai/glm-5.4"] });
  assert.equal(r.roles.builder.effort, null);
  assert.equal(r.roles.builder.passEffort, undefined);
  assert.match(r.roles.builder.warning, /effort medium is not offered/);
  assert.equal(r.roles.planner.effort, "high");
  const unstated = run(t, { current: "qwen/qwen3.8-flash" });
  assert.match(unstated.roles.searches.warning, /effort medium is not offered/);
});

// --- user choices -----------------------------------------------------------

test("order: conversation, user file, project, recommendation; each role on its own (AC-01, BR-01)", (t) => {
  const r = run(t, {
    available: A,
    project: roles({ builder: A[0], reviewer: A[0], navigator: A[0] }),
    user: roles({ builder: { model: A[2], effort: "low" }, reviewer: A[2] }),
    set: [`builder=${A[1]}`],
  });
  assert.deepEqual([r.roles.builder.model, r.roles.builder.effort, r.roles.builder.from], [A[1], "low", "user"]);
  assert.deepEqual([r.roles.reviewer.model, r.roles.reviewer.from], [A[2], "user"]);
  assert.deepEqual([r.roles.navigator.model, r.roles.navigator.from], [A[0], "project"]);
  assert.equal(r.roles.architect.from, "recommended");
});

test("a classic name without its own choice uses the one of its row, with the protection of its own", (t) => {
  const r = run(t, { available: A, user: roles({ builder: A[2], security: A[1] }), project: roles({ reviewer: { effort: "high" }, medic: A[0] }), set: ["pilot=anthropic/claude-opus-5-6"] });
  assert.deepEqual([r.roles.pilot.model, r.roles.pilot.from], [A[0], "user"]);
  assert.deepEqual([r.roles.copilot.model, r.roles.copilot.from], [A[2], "user"]);
  assert.deepEqual([r.roles.shield.model, r.roles.shield.from], [A[1], "user"]);
  assert.deepEqual([r.roles.watcher.effort, r.roles.medic.model], ["high", A[0]]);
  // copilot is protected: the row's weaker suggestion is taken by builder and refused for it.
  const weak = run(t, { available: A, project: roles({ builder: A[2] }) });
  assert.deepEqual([weak.roles.builder.from, weak.roles.pilot.from, weak.roles.copilot.from], ["project", "project", "recommended"]);
  assert.match(weak.roles.copilot.warning, /weaker/);
});

test("the user may name any model, company or route, used as written (AC-06)", (t) => {
  const r = run(t, { available: A, user: roles({ security: "openrouter/openai/gpt-6.3-astra", builder: "My-Host/custom:free" }) });
  assert.equal(r.roles.security.model, "openrouter/openai/gpt-6.3-astra");
  assert.equal(r.roles.security.pass, "openrouter/openai/gpt-6.3-astra");
  assert.match(r.roles.security.warning, /not in the list of available models/);
  assert.match(r.roles.security.warning, /another company or route/);
  assert.ok(r.roles.security.warning.includes(join(r.dir, "user.json")), "the user file path is shown");
  assert.equal(r.roles.builder.model, "My-Host/custom:free");
  const listed = run(t, { available: A, user: roles({ builder: A[0] }) });
  assert.equal(listed.roles.builder.warning, undefined);
  const said = run(t, { set: ["security=openai/gpt-6.3-astra"] });
  assert.match(said.roles.security.warning, /another company or route/);
});

test("--set: the last part is an effort only when it is an effort name", (t) => {
  const r = run(t, { set: ["builder=openrouter/openai/gpt-6.2-sol:free", "reviewer=openai/gpt-6.2-sol:max", "planner=openrouter/openai/gpt-6.2-sol:tee:low", "security=:xhigh"] });
  assert.deepEqual([r.roles.builder.model, r.roles.builder.effort], ["openrouter/openai/gpt-6.2-sol:free", "medium"]);
  assert.deepEqual([r.roles.reviewer.model, r.roles.reviewer.effort], ["openai/gpt-6.2-sol", "max"]);
  assert.deepEqual([r.roles.planner.model, r.roles.planner.effort], ["openrouter/openai/gpt-6.2-sol:tee", "low"]);
  assert.deepEqual([r.roles.security.effort, r.roles.security.from], ["xhigh", "current"]);
});

test("a user strength picks the recommendation by that strength, over the project", (t) => {
  const r = run(t, { available: A, user: roles({ builder: { strength: "strong" } }), project: roles({ builder: A[2] }) });
  assert.deepEqual([r.roles.builder.model, r.roles.builder.from], [A[0], "user"]);
});

test("a broken user file stops with the wrong entry and no other content (exit 2, AC-15)", (t) => {
  const dir = temp(t), MARK = "MARKER-7d1";
  for (const [content, want] of [
    [`{"models": ${MARK}`, /is not valid JSON/],
    [JSON.stringify([MARK]), /is not an object/],
    [JSON.stringify({ [MARK]: 1 }), /an unknown key/],
    [JSON.stringify({ version: MARK }), /version/],
    [JSON.stringify(roles({ builder: A[0], [MARK]: A[0] })), /entry 2 of models\.roles: an unknown role/],
    [JSON.stringify(roles({ builder: { effort: MARK } })), /models\.roles\.builder\.effort/],
    [JSON.stringify(roles({ builder: { strength: MARK } })), /models\.roles\.builder\.strength/],
    [JSON.stringify(roles({ builder: `${MARK} spaced` })), /models\.roles\.builder\.model/],
    [JSON.stringify(roles({ builder: { [MARK]: 1 } })), /models\.roles\.builder: an unknown key/],
    [JSON.stringify(roles({ builder: 3 })), /models\.roles\.builder/],
  ]) {
    const file = write(dir, "user.json", content), r = cli(["--harness", "codex", "--current", A[0], "--user", file]);
    assert.equal(r.status, 2, content); assert.match(r.stderr, want); assert.equal(r.stdout, "");
    assert.doesNotMatch(r.stderr, /MARKER/, content);
  }
  assert.equal(cli(["--harness", "codex", "--current", A[0], "--user", dir]).status, 2, "a folder is not a regular file");
  assert.equal(cli(["--harness", "codex", "--current", A[0], "--user", join(dir, "none.json")]).status, 0, "no file is no choice");
});

test("a user file inside a repository is refused, by the path as given or the real one (AC-06)", (t) => {
  const repo = temp(t), worktree = temp(t), home = temp(t), content = roles({ security: "openai/gpt-6.3-astra" });
  mkdirSync(join(repo, ".git"));
  write(worktree, ".git", "gitdir: elsewhere\n");
  const inside = write(repo, "config/allye/bridge.json", content), inTree = write(worktree, "bridge.json", content);
  const outside = write(home, "bridge.json", content);
  symlinkSync(inside, join(home, "link-in.json"));
  symlinkSync(outside, join(repo, "link-out.json"));
  symlinkSync(join(repo, "config"), join(home, "xdg"));
  for (const file of [inside, inTree, join(home, "link-in.json"), join(repo, "link-out.json"), join(home, "xdg/allye/bridge.json")]) {
    const r = cli(["--harness", "codex", "--current", A[0], "--user", file]);
    assert.equal(r.status, 2, file); assert.match(r.stderr, /inside a repository.*\?/s); assert.doesNotMatch(r.stderr + r.stdout, /gpt-6/);
  }
  assert.equal(cli(["--harness", "codex", "--current", A[0], "--user", outside]).status, 0);
});

// --- project file -----------------------------------------------------------

const refused = (t, options, role, why) => {
  const r = run(t, options), v = r.roles[role];
  assert.equal(v.from, "recommended", `${role} continues to the recommendation: ${why}`);
  assert.match(v.warning ?? "", why);
  return r;
};

test("a project file cannot name another company, route, suffix or an unknown or unavailable model (AC-04, BR-04)", (t) => {
  const list = [...OR, `${OR[0]}:free`, "ollama/x", "anthropic/claude-opus-5-6"];
  const project = (model) => ({ current: OR[1], available: list, project: roles({ builder: model }) });
  refused(t, project("openrouter/openai/gpt-6.2-sol"), "builder", /gpt-6\.2-sol.*another company or route/);
  refused(t, project("anthropic/claude-opus-5-6"), "builder", /another company or route/);
  refused(t, project("claude-opus-5.6"), "builder", /names no route/);
  refused(t, project(`${OR[0]}:free`), "builder", /another suffix/);
  refused(t, project("ollama/x"), "builder", /unknown company/);
  refused(t, project("openrouter/anthropic/claude-mythos-9"), "builder", /not known to be available/);
  refused(t, project("openrouter/anthropic/claude-haiku-5.5-other"), "builder", /not known to be available/);
  const unlisted = run(t, { current: OR[1], project: roles({ builder: OR[0] }) });
  assert.equal(unlisted.roles.builder.model, OR[1]);
  assert.match(unlisted.roles.builder.warning, /not known to be available/);
  // Two unknown companies are never equal.
  const local = run(t, { current: "ollama/a", available: ["ollama/a", "ollama/b"], project: roles({ builder: "ollama/b" }) });
  assert.equal(local.roles.builder.model, "ollama/a");
  assert.match(local.roles.builder.warning, /unknown company/);
});

test("a project file cannot weaken a protected role or ask for the highest efforts (AC-05)", (t) => {
  for (const role of ["planner", "reviewer", "security", "architect", "strategist", "medic", "watcher", "optimizer", "shield", "copilot"]) {
    refused(t, { available: A, project: roles({ [role]: A[2] }) }, role, /weaker than recommended/);
    refused(t, { available: A, project: roles({ [role]: { effort: "low" } }) }, role, /less effort than recommended/);
    refused(t, { available: A, project: roles({ [role]: { strength: "fast" } }) }, role, /weaker than recommended/);
  }
  refused(t, { available: A, project: roles({ security: { model: A[0], strength: "fast" } }) }, "security", /weaker/);
  refused(t, { available: [...A, "anthropic/claude-new-9"], project: roles({ reviewer: "anthropic/claude-new-9" }) }, "reviewer", /cannot rank/);
  for (const effort of ["xhigh", "max"]) for (const role of ["builder", "security"])
    refused(t, { available: A, project: roles({ [role]: { effort } }) }, role, /xhigh or max/);
  refused(t, { current: OR[1], available: OR, project: roles({ security: "~anthropic/claude-opus-latest" }) }, "security", /unknown company/);
});

test("a project file may strengthen, and may weaken a role that is not protected", (t) => {
  const r = run(t, { available: [...A, "anthropic/claude-new-9"], project: roles({ security: { effort: "high" }, reviewer: A[0], builder: { model: A[2], effort: "low" }, pilot: "anthropic/claude-new-9", searches: { strength: "balanced" } }) });
  // `from` says where the model came from; an effort alone does not change it.
  assert.deepEqual([r.roles.security.from, r.roles.security.warning, r.roles.reviewer.model, r.roles.reviewer.from], ["recommended", undefined, A[0], "project"]);
  assert.deepEqual([r.roles.builder.model, r.roles.builder.effort, r.roles.builder.from], [A[2], "low", "project"]);
  assert.equal(r.roles.pilot.model, "anthropic/claude-new-9");
  assert.deepEqual([r.roles.searches.model, r.roles.searches.from], [A[1], "project"]);
});

test("a broken or odd project file is ignored with a fixed warning, and nothing odd is printed", (t) => {
  const MARK = "MARKER-7d1";
  for (const [project, want] of [
    [`{"x": ${MARK}`, /the project file is not valid JSON/],
    [[MARK], /the project file is not an object/],
    [{ version: 2, models: { roles: { builder: A[0] } } }, /does not have version 1/],
    [{ version: 1, models: [MARK] }, /models part of another shape/],
  ]) {
    const r = run(t, { available: A, project });
    assert.equal(r.roles.builder.model, A[1]); assert.match(r.warnings.join("\n"), want); assert.doesNotMatch(r.stdout, /MARKER/);
  }
  const r = run(t, { available: A, project: { version: 1, [MARK]: 1, models: { roles: { [MARK]: A[0], builder: `${MARK} $(x)`, reviewer: { effort: MARK }, navigator: { [MARK]: 1 }, planner: `${MARK}\n` } } } });
  assert.doesNotMatch(r.stdout, /MARKER/);
  assert.match(r.warnings.join("\n"), /an unknown key/);
  assert.match(r.warnings.join("\n"), /an unknown role/);
  assert.match(r.roles.builder.warning, /project choice ignored: not a plain model id/);
  assert.match(r.roles.navigator.warning, /an unknown key/);
  assert.equal(r.roles.reviewer.from, "recommended");
});

test("an unknown strength in the project file is ignored, not a failure (R-03)", (t) => {
  const r = refused(t, { available: A, project: roles({ builder: { strength: "MARKER-7d1" } }) }, "builder", /project choice ignored: an unknown strength/);
  assert.equal(r.roles.builder.model, A[1]);
  assert.doesNotMatch(r.stdout, /MARKER/);
});

test("the project content can come from standard input", () => {
  const r = cli(["--harness", "codex", "--current", A[1], "--available", "/dev/null", "--project", "-"], JSON.stringify(roles({ builder: A[1] })));
  assert.equal(JSON.parse(r.stdout).roles.builder.from, "project", r.stderr);
  assert.equal(cli(["--harness", "codex", "--current", A[1], "--available", "-", "--project", "-"], "").status, 2);
});

// --- Claude Code and other harnesses ----------------------------------------

test("Claude Code: aliases count as known without a list, and the current model is passed by its family (AC-08, AC-12, BR-03)", (t) => {
  const r = run(t, { harness: "claude-code", current: "claude-opus-5-6" });
  assert.deepEqual(r.roles.builder, { model: "claude-sonnet-5-6", effort: "medium", from: "recommended", pass: "sonnet", agent: "crew", up: { model: "claude-opus-5-6", pass: "opus", effort: "medium" }, upWhen: TABLE.roles.builder.up });
  assert.equal(r.roles.planner.pass, "opus");
  assert.equal(r.roles.searches.pass, "haiku");
  assert.equal(r.roles.planner.up, undefined, "no condition to move up");
  assert.equal(r.roles.navigator.up, undefined);
  assert.doesNotMatch(r.checks.join(" "), /general subagent/);
  // The same family as the current model runs the current version.
  const older = run(t, { harness: "claude-code", current: "claude-opus-5-5" });
  assert.deepEqual([older.roles.planner.model, older.roles.planner.pass], ["claude-opus-5-5", "opus"]);
});

test("Claude Code: a remapped alias is never passed for the current model, so a general subagent inherits it", (t) => {
  const r = run(t, { harness: "claude-code", current: "claude-sonnet-5-6", remapped: true });
  for (const [k, v] of Object.entries(r.roles)) assert.deepEqual([v.model, v.pass, v.agent], ["claude-sonnet-5-6", undefined, k === "coordinator" ? undefined : "general"], k);
  assert.match(r.roles.planner.warning, /alias/);
  assert.match(r.checks.join(" "), /A general subagent gets no model/);
  for (const choice of ["current", "claude-sonnet-5-6"]) {
    const v = run(t, { harness: "claude-code", current: "claude-sonnet-5-6", remapped: true, set: [`security=${choice}`] }).roles.security;
    assert.deepEqual([v.pass, v.agent], [undefined, "general"], choice);
  }
});

test("Claude Code: without a family alias the role uses a general subagent and passes nothing (AC-12)", (t) => {
  for (const current of ["z-ai/glm-5.3", "my-local-model", "ollama/claude-sonnet-5-6"]) {
    const r = run(t, { harness: "claude-code", current });
    for (const [k, v] of Object.entries(r.roles)) assert.deepEqual([v.model, v.pass, v.agent], [current, undefined, k === "coordinator" ? undefined : "general"], current);
    assert.match(r.checks.join(" "), /CLAUDE_CODE_SUBAGENT_MODEL is set/);
  }
});

test("Claude Code: another route keeps the current model, which it passes by family", (t) => {
  const r = run(t, { harness: "claude-code", current: OR[1], available: OR });
  assert.deepEqual([r.roles.planner.model, r.roles.planner.pass, r.roles.planner.from], [OR[1], "sonnet", "current"]);
  const free = run(t, { harness: "claude-code", current: "anthropic/claude-sonnet-5-6:free" });
  assert.equal(free.roles.planner.from, "current");
});

test("Claude Code: a user model that no alias expresses is a question, not a replacement (AC-06)", (t) => {
  const r = run(t, { harness: "claude-code", current: "claude-opus-5-6", set: ["builder=openai/gpt-6.2-sol", "reviewer=haiku", "navigator=claude-haiku-5-5:low"] });
  assert.deepEqual([r.roles.builder.model, r.roles.builder.pass], ["openai/gpt-6.2-sol", "ask"]);
  assert.match(r.questions.join("\n"), /^Engineer: this harness cannot/);
  assert.equal(r.roles.reviewer.pass, "haiku");
  assert.deepEqual([r.roles.navigator.pass, r.roles.navigator.passEffort], ["haiku", "low"], "effort per call only when the user asked");
});

test("Claude Code: a project model that no alias expresses is ignored", (t) => {
  refused(t, { harness: "claude-code", current: "anthropic/claude-opus-5-6", available: ["anthropic/claude-sonnet-5"], project: roles({ builder: "anthropic/claude-sonnet-5" }) }, "builder", /cannot pass/);
  const known = run(t, { harness: "claude-code", current: "anthropic/claude-opus-5-6", project: roles({ builder: "anthropic/claude-haiku-5-5" }) });
  assert.deepEqual([known.roles.builder.from, known.roles.builder.pass], ["project", "haiku"]);
});

test("a harness that takes no model per dispatch keeps the current one and suggests the other", (t) => {
  for (const harness of ["opencode", "cursor", "windsurf-devin", "gemini-cli", "antigravity", "omo", "pi"]) {
    const r = run(t, { harness, available: A });
    assert.deepEqual([r.roles.planner.model, r.roles.planner.from, r.roles.planner.pass, r.roles.planner.suggest], [A[1], "current", undefined, A[0]], harness);
    assert.ok(r.roles.builder.up.why, harness);
    assert.equal(run(t, { harness, set: [`planner=${A[0]}`] }).roles.planner.pass, "ask", harness);
  }
  assert.equal(run(t, { harness: "pi" }).roles.builder.effort, null);
});

test("per-call effort follows the harness", (t) => {
  assert.equal(run(t, { harness: "codex", available: A }).roles.planner.passEffort, "high");
  const omp = run(t, { harness: "omp", available: A, set: ["builder=:max"] });
  assert.equal(omp.roles.planner.passEffort, "hi");
  assert.equal(omp.roles.builder.passEffort, undefined);
  assert.match(omp.roles.builder.warning, /effort max/);
  const openbot = run(t, { harness: "openbot", available: A, set: [`security=${A[0]}`] });
  assert.deepEqual([openbot.roles.planner.pass, openbot.roles.planner.passEffort, openbot.roles.planner.suggest], [undefined, undefined, A[0]]);
  assert.equal(openbot.roles.security.pass, A[0]);
});

test("the stronger model for a dispatch is of the same company and route, and never over a user choice (AC-10)", (t) => {
  const r = run(t, { current: OR[1], available: OR });
  assert.deepEqual(r.roles.builder.up, { model: OR[0], pass: OR[0], effort: "medium", passEffort: "medium" });
  assert.deepEqual(r.roles.searches.up.model, OR[0]);
  const none = run(t, { current: OR[1], available: [OR[1], "openrouter/openai/gpt-6.3-astra"] });
  assert.match(none.roles.builder.up.why, /no strong model/);
  const fixed = run(t, { current: OR[1], available: OR, set: [`builder=${OR[2]}`] });
  assert.deepEqual(fixed.roles.builder.up, { why: "the user fixed the model" });
});

// --- output -----------------------------------------------------------------

test("one ready line per model, with source and warnings (AC-07)", (t) => {
  const r = run(t, { harness: "claude-code", current: "claude-opus-5-6", set: ["builder=haiku"], classic: false });
  assert.equal(r.lines.length, 5);
  assert.equal(r.lines.filter((l) => l.startsWith("claude-sonnet-5-6:")).length, 1);
  assert.match(r.lines.join("\n"), /claude-opus-5-6: Pathfinder \(plans, high\), Shield \(checks security, high\) · recommended/);
  assert.match(r.lines.join("\n"), /haiku: Engineer \(builds the code, medium\) · user/);
  // Classic names show only when they differ from their row.
  assert.doesNotMatch(r.lines.join("\n"), /pilot|dispatcher/i);
  const own = run(t, { harness: "claude-code", current: "claude-opus-5-6", set: ["medic=haiku"], classic: false });
  assert.match(own.lines.join("\n"), /haiku: Medic \(medium\) · user/);
  const warned = run(t, {});
  assert.match(warned.lines.join("\n"), /warning: .*list of models is unknown.*Pathfinder/);
});

test("the same inputs give the same answer, and 1,000 models take under a second (NFR-01)", (t) => {
  const list = [...Array.from({ length: 997 }, (_, i) => `openrouter/anthropic/model-${i}`), ...OR.slice(0, 3)];
  const started = Date.now();
  const a = run(t, { current: OR[1], available: list });
  assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`);
  assert.equal(a.stdout, run(t, { current: OR[1], available: list }).stdout);
});

test("the resolver reads only what it is given and opens no connection (AC-15)", () => {
  const source = readFileSync(SCRIPT, "utf8");
  assert.deepEqual([...source.matchAll(/from "([^"]+)"/g)].map((m) => m[1]).sort(), ["node:fs", "node:path", "node:url"]);
  assert.doesNotMatch(source, /process\.env|fetch\(|child_process|\.message/);
});

test("wrong usage exits 2 and says how to call it", () => {
  for (const args of [[], ["--harness", "codex"], ["--harness", "none", "--current", A[0]], ["--harness", "codex", "--current", A[0], "--nope", "x"], ["--harness", "codex", "--current", A[0], "--set", "builder"], ["--harness", "codex", "--current", A[0], "--set", "tester=x"], ["--harness", "codex", "--current", "a b"]]) {
    const r = cli(args);
    assert.equal(r.status, 2, args.join(" ")); assert.match(r.stderr, /^crew-models: /);
  }
  assert.equal(cli(["--harness", "codex", "--current", A[0], "--project", "/no/such/file"]).status, 2);
});

test("the resolver also runs through a link", (t) => {
  const dir = temp(t);
  symlinkSync(root, join(dir, "plugin"));
  const r = spawnSync(process.execPath, [join(dir, "plugin/install/crew-models.mjs"), "--harness", "codex", "--current", A[0]], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr); assert.ok(JSON.parse(r.stdout).roles.planner);
});

test("what the harness cannot set is said, not claimed", (t) => {
  // Claude Code takes an effort per call only from the user: a project's effort is not applied.
  const r = run(t, { harness: "claude-code", current: "claude-opus-5-6", project: roles({ security: { effort: "high" }, builder: { effort: "low" } }) });
  assert.deepEqual([r.roles.builder.effort, r.roles.builder.passEffort], ["medium", undefined]);
  assert.match(r.roles.builder.warning, /effort low from the project file is not passed here/);
  assert.equal(r.roles.security.warning, undefined);
  // A project model is only a suggestion where no model can be passed.
  const o = run(t, { harness: "opencode", available: A, project: roles({ builder: A[2] }) });
  assert.deepEqual([o.roles.builder.model, o.roles.builder.from, o.roles.builder.suggest], [A[1], "current", A[2]]);
  // An alias the user names, where aliases are not trusted, is kept and flagged.
  const m = run(t, { harness: "claude-code", current: "claude-opus-5-6", remapped: true, set: ["builder=haiku"] });
  assert.equal(m.roles.builder.pass, "haiku");
  assert.match(m.roles.builder.warning, /may run another/);
});

// --- the user's setup: words, all, one harness ----------------------------------

const models = (m) => ({ version: 1, models: m });
const got = (r, ...names) => names.map((n) => `${r.roles[n].model.split("/").pop()} ${r.roles[n].effort} ${r.roles[n].from}`);

test("the words of a choice, in the file and in --set", (t) => {
  for (const [word, want] of [["current", "claude-sonnet-5-6 high user"], ["recommended", "claude-opus-5-6 high recommended"],
    ["strong", "claude-opus-5-6 high user"], ["balanced", "claude-sonnet-5-6 high user"], ["fast", "claude-haiku-5-5 high user"]]) {
    assert.deepEqual(got(run(t, { available: A, user: roles({ security: word }) }), "security"), [want], word);
    assert.deepEqual(got(run(t, { available: A, set: [`security=${word}`] }), "security"), [want], word);
    assert.deepEqual(got(run(t, { available: A, set: [`security=${word}:max`] }), "security"), [want.replace("high", "max")], word);
  }
  for (const word of ["current", "recommended"])
    assert.deepEqual(got(run(t, { available: A, user: roles({ security: { model: word, effort: "max" } }) }), "security"), [word === "current" ? "claude-sonnet-5-6 max user" : "claude-opus-5-6 max recommended"]);
  // As a model, a strength is a name like any other.
  assert.equal(run(t, { user: roles({ builder: { model: "strong" } }) }).roles.builder.model, "strong");
});

test("a project file has no words, no all and no harnesses", (t) => {
  for (const word of ["current", "recommended", "strong"])
    refused(t, { available: A, project: roles({ builder: word }) }, "builder", /project choice .*ignored/);
  for (const project of [models({ all: A[0] }), models({ harnesses: { codex: { all: A[0] } } })]) {
    const r = run(t, { available: A, project });
    assert.equal(r.roles.builder.from, "recommended"); assert.match(r.warnings.join(), /another shape/);
  }
});

test("current: every role on the model of the conversation, without questions or company warnings", (t) => {
  const r = run(t, { harness: "claude-code", current: "claude-opus-5-6", user: models({ all: "current" }) });
  for (const [n, v] of Object.entries(r.roles)) {
    assert.deepEqual([v.model, v.from, v.warning], ["claude-opus-5-6", "user", undefined], n);
    if (n !== "coordinator") assert.deepEqual([v.pass, v.agent], ["opus", "crew"], n);
  }
  assert.equal(r.questions, undefined);
  assert.doesNotMatch(r.lines.join("\n"), /main conversation/);
  assert.deepEqual(r.roles.builder.up, { why: "the user fixed the model" });
  // Without a family alias, nothing is passed.
  const other = run(t, { harness: "claude-code", current: "z-ai/glm-5.3", available: ["x/y"], set: ["all=current"] });
  for (const [n, v] of Object.entries(other.roles)) if (n !== "coordinator") {
    assert.deepEqual([v.model, v.from, v.pass, v.agent], ["z-ai/glm-5.3", "user", undefined, "general"], n);
    assert.doesNotMatch(v.warning, /company|list|alias|route/, n);
  }
  assert.equal(other.questions, undefined);
  const bare = run(t, { harness: "omp", current: "local-model", set: ["builder=current"] });
  assert.deepEqual([bare.roles.builder.pass, bare.roles.builder.warning], ["local-model", undefined]);
});

test("the user fixed the model: by a model, a strength or current, not by recommended or an effort", (t) => {
  for (const [choice, isFixed] of [[A[2], true], ["fast", true], ["current", true], ["recommended", false], [":high", false], ["recommended:high", false]]) {
    assert.equal(run(t, { available: A, set: [`builder=${choice}`] }).roles.builder.up.why === "the user fixed the model", isFixed, choice);
  }
  assert.equal(run(t, { available: A, user: roles({ builder: A[2] }), set: ["builder=recommended"] }).roles.builder.up.model, A[0]);
});

test("places, from weakest to strongest", (t) => {
  const M = (n) => `anthropic/m-${n}`, file = { all: M(1), roles: { builder: M(2) }, harnesses: { codex: { all: M(3), roles: { builder: M(4) } }, omp: { all: M(9) } } };
  const at = (user, set) => { const r = run(t, { user: models(user), set }); return [r.roles.builder.model, r.roles.planner.model]; };
  assert.deepEqual(at({ all: file.all }), [M(1), M(1)]);
  assert.deepEqual(at({ all: file.all, roles: file.roles }), [M(2), M(1)]);
  assert.deepEqual(at({ ...file, harnesses: { codex: { all: M(3) } } }), [M(3), M(3)], "the all of a harness wins over a general role");
  assert.deepEqual(at(file), [M(4), M(3)]);
  assert.deepEqual(at(file, [`all=${M(5)}`]), [M(5), M(5)], "the conversation wins over the whole file");
  assert.deepEqual(at(file, [`builder=${M(6)}`, `all=${M(5)}`]), [M(6), M(5)]);
  assert.equal(run(t, { harness: "omp", user: models(file) }).roles.builder.model, M(9), "each harness has its own");
  assert.equal(run(t, { harness: "claude-code", user: models(file) }).roles.builder.model, M(2));
});

test("places join by field: the model or strength is one, the effort another", (t) => {
  const one = (user, set) => got(run(t, { available: A, user: models(user), set }), "builder")[0];
  assert.equal(one({ all: { model: A[0], effort: "max" }, roles: { builder: { effort: "low" } } }), "claude-opus-5-6 low user");
  assert.equal(one({ all: { model: A[0], effort: "max" }, roles: { builder: "fast" } }), "claude-haiku-5-5 max user");
  assert.equal(one({ all: "fast", roles: { builder: A[0] } }), "claude-opus-5-6 medium user");
  assert.equal(one({ roles: { builder: { model: A[0], effort: "low" } } }, ["builder=fast"]), "claude-haiku-5-5 low user", "a said strength wins over a model in the file");
  assert.equal(one({ all: { model: A[0], effort: "max" }, roles: { builder: "recommended" } }), "claude-sonnet-5-6 medium recommended");
  assert.equal(one({ all: { model: A[0], effort: "max" }, roles: { builder: { model: "recommended", effort: "low" } } }), "claude-sonnet-5-6 low recommended");
  assert.equal(one({ all: { model: A[0], effort: "max" } }, ["builder=recommended"]), "claude-sonnet-5-6 medium recommended");
  // `recommended` is no choice of the user, so the project file counts again.
  assert.equal(run(t, { available: A, user: roles({ builder: A[2] }), project: roles({ builder: A[0] }), set: ["builder=recommended"] }).roles.builder.from, "project");
});

test("in each place a classic name uses the one of its row", (t) => {
  const r = run(t, { available: A, user: models({ all: "current", roles: { security: "strong" }, harnesses: { codex: { roles: { builder: A[0], pilot: A[2] } } } }), set: ["reviewer=fast"] });
  assert.deepEqual(got(r, "shield", "copilot", "pilot", "medic", "recon"), ["claude-opus-5-6 high user", "claude-opus-5-6 medium user", "claude-haiku-5-5 medium user", "claude-haiku-5-5 medium user", "claude-sonnet-5-6 medium user"]);
});

test("a weaker choice for a protected role is used, with a warning", (t) => {
  const WEAK = /weaker than recommended for this role; your choice is used/, one = (o, name) => run(t, { available: A, ...o }).roles[name];
  for (const [name, choice] of [["planner", A[1]], ["security", A[2]], ["shield", "fast"], ["reviewer", ":low"], ["copilot", A[2]], ["security", "current"]]) {
    const v = one({ set: [`${name}=${choice}`] }, name);
    assert.match(v.warning ?? "", WEAK, `${name} ${choice}`);
    if (choice !== ":low") assert.equal(v.from, "user");
  }
  assert.match(one({ user: models({ all: "fast" }) }, "watcher").warning, WEAK);
  const claude = { harness: "claude-code", current: "claude-opus-5-6", available: undefined };
  assert.match(one({ ...claude, set: ["security=haiku"] }, "security").warning, WEAK);
  assert.equal(one({ ...claude, current: "claude-opus-5-5", set: ["security=opus"] }, "security").warning, undefined);
  for (const [name, choice] of [["security", A[0]], ["reviewer", A[1]], ["reviewer", "strong:high"], ["builder", "fast:low"], ["pilot", A[2]], ["security", "recommended"]])
    assert.doesNotMatch(one({ set: [`${name}=${choice}`] }, name).warning ?? "", WEAK, `${name} ${choice}`);
  assert.doesNotMatch(one({ set: ["security=anthropic/claude-new-9"] }, "security").warning, WEAK, "a model without a rank");
});

test("a broken place in the user file is named, never its content", (t) => {
  const dir = temp(t), MARK = "MARKER-7d1";
  for (const [m, want] of [
    [{ [MARK]: 1 }, /models: an unknown key/],
    [{ all: `${MARK} spaced` }, /models\.all\.model/],
    [{ all: { effort: MARK } }, /models\.all\.effort/],
    [{ harnesses: [MARK] }, /models\.harnesses has another shape/],
    [{ harnesses: { codex: {}, [MARK]: {} } }, /entry 2 of models\.harnesses: an unknown harness/],
    [{ harnesses: { constructor: {} } }, /entry 1 of models\.harnesses: an unknown harness/],
    [{ harnesses: { omp: { [MARK]: 1 } } }, /models\.harnesses\.omp: an unknown key/],
    [{ harnesses: { omp: { harnesses: {} } } }, /models\.harnesses\.omp: an unknown key/],
    [{ harnesses: { omp: MARK } }, /models\.harnesses\.omp has another shape/],
    [{ harnesses: { omp: { roles: { [MARK]: "x" } } } }, /entry 1 of models\.harnesses\.omp\.roles: an unknown role/],
    [{ harnesses: { omp: { roles: { builder: { strength: MARK } } } } }, /models\.harnesses\.omp\.roles\.builder\.strength/],
  ]) {
    const content = JSON.stringify(models(m)), file = write(dir, "user.json", content);
    for (const extra of [[], ["--set", "all=current", "--save", "here"]]) {
      const r = cli(["--harness", "codex", "--current", A[0], "--user", file, ...extra]);
      assert.equal(r.status, 2, content); assert.match(r.stderr, want); assert.equal(r.stdout, ""); assert.doesNotMatch(r.stderr, /MARKER/);
      assert.equal(readFileSync(file, "utf8"), content);
    }
  }
});

test("one line tells what is saved, per place", (t) => {
  const user = models({ all: "current", roles: { security: "strong", builder: { model: "opus", effort: "high" }, searches: { effort: "low" } }, harnesses: { codex: { all: "openai/gpt-6.2-sol", roles: { security: "recommended" } } } });
  assert.deepEqual(run(t, { user }).lines.filter((l) => l.startsWith("saved")),
    ["saved choices: everywhere: all = current, Shield = strong, Engineer = opus (high), Scout = effort low; codex: all = openai/gpt-6.2-sol, Shield = recommended"]);
  assert.doesNotMatch(run(t, { user: models({}), set: ["all=current"] }).stdout, /saved choices/);
});

// --- saving ---------------------------------------------------------------------

/** Saves into a file made from a plain value, or not made yet. */
function keep(t, before, set, where = "here", { harness = "codex", path = join(temp(t), "bridge.json") } = {}) {
  if (before !== undefined) writeFileSync(path, typeof before === "string" ? before : JSON.stringify(before));
  const r = cli(["--harness", harness, "--current", A[1], "--user", path, ...set.flatMap((s) => ["--set", s]), "--save", where]);
  return { status: r.status, stderr: r.stderr, path, ...(r.status === 0 && { ...JSON.parse(r.stdout), after: JSON.parse(readFileSync(path, "utf8")) }) };
}

const SETUP = models({ all: "fast", roles: { reviewer: "opus", watcher: "haiku", builder: { model: "opus", effort: "high" } },
  harnesses: { omp: { roles: { reviewer: "fast", medic: "strong" } }, codex: { all: "fast", roles: { builder: { model: "opus" } } } } });
const NEW = { builder: "engineer", reviewer: "inspector" }; // the names a new entry gets
/** Every entry of a file, by its place and name. */
const entries = ({ models: m = {} }) => Object.fromEntries([["everywhere", m], ...Object.entries(m.harnesses ?? {})]
  .flatMap(([id, p]) => [...("all" in p ? [["all", p.all]] : []), ...Object.entries(p.roles ?? {})].map(([n, e]) => [`${id} ${n}`, e])));

test("all=current keeps the saved exceptions and says that they still win", (t) => {
  const everywhere = keep(t, SETUP, ["all=current"], "everywhere");
  assert.deepEqual(everywhere.after, models({ ...SETUP.models, all: "current" }));
  assert.deepEqual(everywhere.saved, ["everywhere: all: fast → current"]);
  assert.equal(everywhere.stillApply, "other saved choices still win over this: everywhere: Inspector = opus, Watcher = haiku, Engineer = opus (high); omp: Inspector = fast, Medic = strong; codex: all = fast, Engineer = opus");
  assert.ok(everywhere.lines.includes(everywhere.stillApply));
  assert.match(everywhere.checks.join(" "), /With `stillApply`, show it and ask.*drop none without a yes/);
  // The roles are those of the next conversation, with the exceptions.
  assert.deepEqual([everywhere.roles.builder.model, everywhere.lines.at(-1).startsWith("To change")], ["opus", true]);
  assert.deepEqual(everywhere.roles, JSON.parse(cli(["--harness", "codex", "--current", A[1], "--user", everywhere.path]).stdout).roles);
  const here = keep(t, SETUP, ["all=current"]);
  assert.deepEqual(here.after.models, { ...SETUP.models, harnesses: { ...SETUP.models.harnesses, codex: { all: "current", roles: { builder: { model: "opus" } } } } });
  assert.equal(here.stillApply, "other saved choices still win over this: codex: Engineer = opus");
  assert.deepEqual([here.roles.builder.model, here.roles.planner.model], ["opus", A[1]]);
});

test("a role saved everywhere names the entries that win over it: classic names and other tools", (t) => {
  const still = (before, set, where = "everywhere") => keep(t, before, set, where).stillApply?.replace("other saved choices still win over this: ", "");
  assert.equal(still(SETUP, ["reviewer=strong"]), "everywhere: Watcher = haiku; omp: Inspector = fast; codex: all = fast");
  assert.equal(still(SETUP, ["builder=haiku"]), "codex: Engineer = opus", "its own role entry is named, not the all below it");
  assert.equal(still(SETUP, ["watcher=strong"]), "omp: Inspector = fast; codex: all = fast", "the row of another tool wins over a classic name");
  assert.equal(still(roles({ pilot: { effort: "low" } }), ["builder=opus"]), "everywhere: Pilot = effort low", "it hides the row's model too");
  // The same value, another field, a weaker place or an entry said in the same call is no exception.
  assert.equal(still(roles({ watcher: "opus", builder: { effort: "low" } }), ["all=opus"]), undefined);
  assert.equal(still(SETUP, ["reviewer=strong"], "here"), undefined);
  assert.equal(still(roles({ reviewer: "opus", builder: "opus" }), ["all=current", "reviewer=strong", "builder=fast"]), undefined);
  assert.equal(still(models({ all: "opus" }), ["all=opus", "reviewer=:max"]), undefined);
  assert.equal(still(roles({ reviewer: { effort: "low" } }), ["all=:high", "reviewer=opus"]), "everywhere: Inspector = opus (low)", "the effort it already had wins over the said one");
});

test("an entry that --set does not name is never changed", (t) => {
  const files = [SETUP, models({ roles: { pilot: {}, builder: { effort: "low" }, watcher: { model: "strong" } }, harnesses: { omp: {}, codex: { all: "recommended", roles: { reviewer: "recommended" } } } })];
  for (const file of files) for (const set of [["all=current"], ["all=recommended"], ["all=:high", "pilot=opus"], ["reviewer=recommended"], ["builder=opus:max"], ["watcher=recommended"]])
    for (const where of ["here", "everywhere"]) {
      const named = set.flatMap((s) => [s.split("=")[0], NEW[s.split("=")[0]]].map((n) => `${where === "here" ? "codex" : where} ${n}`)), { after } = keep(t, file, set, where);
      const others = (data) => Object.fromEntries(Object.entries(entries(data)).filter(([k]) => !named.includes(k)));
      assert.equal(JSON.stringify(others(after)), JSON.stringify(others(file)), `${set} ${where}`);
      assert.equal(readdirSync(dirname(keep(t, file, set, where).path)).length, 1);
    }
});

test("save joins the fields of the entry it names", (t) => {
  const one = (before, set, where = "everywhere") => keep(t, before, set, where).after;
  assert.deepEqual(one(roles({ builder: { model: "opus", effort: "high" } }), ["builder=fast"]), roles({ builder: { strength: "fast", effort: "high" } }));
  assert.deepEqual(one(roles({ builder: "opus" }), ["builder=:low"]), roles({ builder: { model: "opus", effort: "low" } }));
  assert.deepEqual(one(roles({ builder: "opus" }), ["pilot=:high"]), roles({ builder: "opus", pilot: { model: "opus", effort: "high" } }), "a classic name keeps the model it had from its row");
  assert.deepEqual(one(models({ all: "fast", roles: { builder: "recommended" } }), ["builder=opus"]), models({ all: "fast", roles: { builder: "opus" } }));
  const cleared = keep(t, models({ all: { effort: "low" }, roles: { reviewer: "recommended" } }), ["reviewer=opus"], "everywhere");
  assert.equal(cleared.roles.reviewer.effort, "low", "shown as the file now gives it");
  assert.equal(one({ models: { roles: { pilot: "opus" } } }, ["builder=:high"]).version, undefined, "a file without a version keeps it so");
  assert.deepEqual(one(undefined, ["all=current", "builder=opus:high"], "here"), models({ harnesses: { codex: { all: "current", roles: { engineer: { model: "opus", effort: "high" } } } } }));
});

test("save recommended: its own entry goes, and the word stays only where a weaker place says something", (t) => {
  const before = models({ all: "current", roles: { reviewer: "opus" }, harnesses: { codex: { all: "fast", roles: { reviewer: "opus" } } } });
  const after = (file, set, where) => keep(t, file, set, where).after;
  assert.deepEqual(after(before, ["reviewer=recommended"]).models.harnesses, { codex: { all: "fast", roles: { reviewer: "recommended" } } });
  assert.deepEqual(after(before, ["all=recommended"]).models.harnesses, { codex: { all: "recommended", roles: { reviewer: "opus" } } });
  const all = keep(t, before, ["all=recommended"], "everywhere");
  assert.deepEqual(all.after, models({ roles: before.models.roles, harnesses: before.models.harnesses }));
  assert.match(all.stillApply, /: everywhere: Inspector = opus; codex: all = fast, Inspector = opus$/);
  // Each is dropped by its own --set.
  const role = keep(t, undefined, ["reviewer=recommended"], "everywhere", { path: all.path });
  assert.deepEqual(role.after, models({ harnesses: before.models.harnesses }));
  const last = keep(t, undefined, ["all=recommended", "reviewer=recommended"], "here", { path: all.path });
  assert.deepEqual([last.after, last.stillApply], [{ version: 1 }, undefined], "empty objects are removed");
  assert.deepEqual(after(roles({ reviewer: "opus" }), ["watcher=recommended"], "everywhere"), roles({ reviewer: "opus", watcher: "recommended" }));
  assert.deepEqual(after(roles({ watcher: "opus" }), ["reviewer=recommended"]).models.harnesses, { codex: { roles: { inspector: "recommended" } } }, "watcher uses the entry of reviewer here");
  assert.deepEqual(after(models({ all: "opus", roles: { reviewer: "recommended" } }), ["watcher=recommended:max"], "everywhere").models.roles.watcher, { model: "recommended", effort: "max" });
  assert.deepEqual(after(models({ all: "opus" }), ["reviewer=recommended:max"], "everywhere").models.roles, { inspector: { model: "recommended", effort: "max" } });
  assert.deepEqual(after(roles({ reviewer: "opus" }), ["reviewer=recommended:max"], "everywhere"), roles({ reviewer: { effort: "max" } }));
});

test("an exception is dropped by giving its role the choice of all", (t) => {
  const { path } = keep(t, models({ roles: { reviewer: "opus" } }), ["all=current"], "everywhere");
  const r = keep(t, undefined, ["reviewer=current"], "everywhere", { path });
  assert.deepEqual([r.roles.reviewer.model, r.stillApply], [A[1], undefined]);
  assert.equal(keep(t, undefined, ["all=current"], "everywhere", { path }).stillApply, undefined);
});

test("nothing is written without --save or when nothing changes", (t) => {
  const dir = temp(t), content = '{"version":1,  "models":{"roles":{"security":{"model":"opus"}}}}', file = write(dir, "u.json", content), stat = () => { const s = statSync(file); return [s.ino, s.mtimeMs]; }, was = stat();
  assert.equal(cli(["--harness", "codex", "--current", A[1], "--user", file, "--set", "all=current"]).status, 0);
  assert.equal(cli(["--harness", "codex", "--current", A[1], "--user", join(dir, "no/u.json"), "--set", "all=current"]).status, 0);
  assert.deepEqual(keep(t, undefined, ["security=opus"], "everywhere", { path: file }).saved, ["nothing changed"]);
  assert.deepEqual(stat(), was); assert.equal(readFileSync(file, "utf8"), content);
  const none = cli(["--harness", "codex", "--current", A[1], "--user", join(dir, "no/u.json"), "--set", "all=recommended", "--save", "here"]);
  assert.deepEqual(JSON.parse(none.stdout).saved, ["nothing changed"]);
  assert.deepEqual(readdirSync(dir), ["u.json"]);
});

test("save makes a private folder and file, keeps the mode of an existing one and leaves no other file", (t) => {
  const dir = temp(t), path = join(dir, "config/allye/bridge.json"), mode = (p) => (statSync(p).mode & 0o777).toString(8);
  const umask = process.umask(0o022);
  t.after(() => process.umask(umask));
  assert.equal(keep(t, undefined, ["all=current"], "here", { path }).status, 0);
  assert.deepEqual([mode(dirname(path)), mode(path)], ["700", "600"]);
  chmodSync(path, 0o664);
  assert.equal(keep(t, undefined, ["all=fast"], "here", { path }).status, 0);
  assert.equal(mode(path), "664");
  assert.deepEqual(readdirSync(dirname(path)), ["bridge.json"]);
});

test("save writes the real file behind a link, and nothing through a link to nothing", (t) => {
  const dir = temp(t), real = write(dir, "real/r.json", models({})), link = join(dir, "bridge.json"), lost = join(dir, "lost.json");
  symlinkSync(real, link); symlinkSync(join(dir, "none.json"), lost);
  assert.equal(keep(t, undefined, ["all=current"], "everywhere", { path: link }).status, 0);
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.deepEqual(JSON.parse(readFileSync(real, "utf8")), models({ all: "current" }));
  assert.deepEqual([keep(t, undefined, ["all=current"], "here", { path: lost }).status, existsSync(join(dir, "none.json"))], [2, false]);
});

test("save is refused inside a repository, also for a file that does not exist yet, and for a broken file", (t) => {
  const repo = temp(t), home = temp(t);
  mkdirSync(join(repo, ".git")); mkdirSync(join(repo, "config"));
  symlinkSync(join(repo, "config"), join(home, "xdg"));
  symlinkSync(home, join(repo, "out"));
  const there = write(repo, "config/there.json", models({})), content = readFileSync(there, "utf8");
  for (const path of [there, join(home, "xdg/there.json"), join(repo, "config/allye/new.json"), join(home, "xdg/allye/new.json"), join(repo, "out/new.json")]) {
    const r = keep(t, undefined, ["all=current"], "here", { path });
    assert.equal(r.status, 2, path); assert.match(r.stderr, /inside a repository/);
  }
  assert.equal(readFileSync(there, "utf8"), content);
  assert.deepEqual([readdirSync(join(repo, "config")), readdirSync(home)], [["there.json"], ["xdg"]]);
  const broken = keep(t, '{"models": MARKER', ["all=current"]);
  assert.equal(broken.status, 2); assert.equal(readFileSync(broken.path, "utf8"), '{"models": MARKER');
});

test("--save needs a place, --user and --set, and nothing is saved when the run fails", (t) => {
  const user = join(temp(t), "u.json"), base = ["--harness", "codex", "--current", A[0]];
  for (const args of [["--set", "all=current", "--save", "here"], ["--user", user, "--save", "here"], ["--user", user, "--set", "all=current", "--save", "there"], ["--user", user, "--set", "all=current", "--save"],
    ["--user", user, "--set", "all=current", "--save", "here", "--project", "/no/such/file"], ["--user", user, "--set", "tester=x", "--save", "here"]]) {
    const r = cli([...base, ...args]);
    assert.equal(r.status, 2, args.join(" ")); assert.equal(r.stdout, ""); assert.equal(existsSync(user), false);
  }
});

// --- names of the roles -----------------------------------------------------------

test("a role is written by its key or its name, in any letter case, in every input", (t) => {
  const WRITTEN = { coordinator: "COMMANDER", planner: "Pathfinder", builder: "engineer", reviewer: "inSpector", security: "shield", navigator: "Archivist", searches: "scout" };
  for (const [key, name] of Object.entries(WRITTEN)) for (const as of [key, name]) {
    const at = (o) => run(t, { available: A, ...o }).roles[key];
    if (key !== "coordinator") for (const o of [{ set: [`${as}=opus`] }, { user: roles({ [as]: "opus" }) }, { user: models({ harnesses: { codex: { roles: { [as]: "opus" } } } }) }]) assert.equal(at(o).model, "opus", as);
    assert.equal(at({ project: roles({ [as]: A[0] }) }).model, key === "coordinator" ? A[1] : A[0], as);
  }
  // Shield is the row, which the classic shield follows; the other classic names stay their own.
  const r = run(t, { available: A, user: roles({ shield: A[1], Engineer: A[0], pilot: A[2] }) });
  assert.deepEqual([r.roles.security.model, r.roles.shield.model, r.roles.copilot.model, r.roles.pilot.model], [A[1], A[1], A[0], A[2]]);
  assert.equal(cli(["--harness", "codex", "--current", A[0], "--set", "Pilot=opus"]).status, 2, "a key is written as it is");
});

test("one role under two names is a question in the user's choices, and ignored in a project file", (t) => {
  const file = join(temp(t), "u.json"), ask = (args) => cli(["--harness", "codex", "--current", A[1], "--user", file, ...args]);
  for (const [a, b, name] of [["builder", "engineer", "Engineer"], ["security", "shield", "Shield"], ["Scout", "scout", "Scout"]]) {
    for (const [m, at] of [[{ roles: { [a]: "MARKER", [b]: "opus" } }, "models"], [{ harnesses: { omp: { roles: { [a]: "MARKER", [b]: "opus" } } } }, "models.harnesses.omp"]]) {
      const content = JSON.stringify(models(m));
      writeFileSync(file, content);
      for (const args of [[], ["--set", "all=current", "--save", "here"]]) {
        const r = ask(args);
        assert.equal(r.status, 2); assert.ok(r.stderr.includes(`${at}.roles names the role ${name} twice, as ${a} and ${b}. Which one should I use?`), r.stderr);
        assert.doesNotMatch(r.stderr, /MARKER/); assert.equal(readFileSync(file, "utf8"), content);
      }
    }
    const p = run(t, { available: A, project: roles({ [a]: A[0], [b]: A[2], medic: A[0] }) });
    assert.ok(p.warnings.includes(`the project file names the role ${name} twice, as ${a} and ${b}; both are ignored`));
    assert.deepEqual([p.roles.builder.from, p.roles.security.from, p.roles.searches.from, p.roles.medic.from], ["recommended", "recommended", "recommended", "project"]);
  }
  writeFileSync(file, "{}");
  for (const [a, b, say] of [["builder", "Engineer", "the role Engineer twice, as builder and Engineer"], ["builder", "builder", "the role Engineer twice, as builder and builder"], ["all", "all", "all twice, as all and all"]]) {
    const r = ask(["--set", `${a}=opus`, "--set", `${b}=:high`]);
    assert.equal(r.status, 2); assert.equal(r.stderr, `crew-models: --set names ${say}. Which choice should I use?\n`);
  }
  // The same role in two places is no clash.
  assert.equal(run(t, { user: models({ roles: { builder: "opus" }, harnesses: { codex: { roles: { engineer: "haiku" } } } }) }).roles.builder.model, "haiku");
});

test("people read names, the keys of roles stay", (t) => {
  const r = run(t, { classic: false, available: A, user: roles({ engineer: "opus", pilot: "haiku" }) });
  assert.deepEqual(Object.keys(r.roles), [...Object.keys(TABLE.roles), "pilot"]);
  assert.ok(r.lines.includes(`${A[1]}: Commander (leads the mission), Inspector (reviews the change, medium), Archivist (writes the pages, medium) · recommended`), r.lines.join("\n"));
  assert.ok(r.lines.some((l) => l === "haiku: Pilot (medium) · user"));
  assert.ok(r.lines.some((l) => /^warning: .* \(Engineer, Pilot\)$/.test(l)));
  assert.ok(r.lines.includes("saved choices: everywhere: Engineer = opus, Pilot = haiku"));
  const general = run(t, { harness: "claude-code", current: "z-ai/glm-5.3", classic: false });
  assert.match(general.lines.join("\n"), /Engineer \(builds the code\), /);
});

test("save keeps the key an entry has; a new entry gets the name", (t) => {
  const before = models({ roles: { builder: "opus", Shield: "opus" }, harnesses: { codex: { roles: { navigator: "opus" } } } });
  const r = keep(t, before, ["engineer=haiku", "security=haiku", "planner=opus", "copilot=opus"], "everywhere");
  assert.deepEqual(r.after.models.roles, { builder: "haiku", Shield: "haiku", pathfinder: "opus", copilot: "opus" });
  assert.deepEqual(r.saved, ["everywhere: Pathfinder: no choice → opus", "everywhere: Engineer: opus → haiku", "everywhere: Shield: opus → haiku", "everywhere: Copilot: no choice → opus"]);
  assert.deepEqual(keep(t, before, ["archivist=recommended"]).after, models({ roles: before.models.roles }));
  assert.deepEqual(keep(t, before, ["shield=haiku"]).after.models.harnesses.codex.roles, { navigator: "opus", shield: "haiku" });
});

// --- an effort that nobody applies ------------------------------------------------

test("an effort that only the settings of the harness take is left out, and the user hears where to set it", (t) => {
  for (const harness of ["opencode", "cursor", "windsurf-devin", "antigravity", "gemini-cli"]) {
    const plain = run(t, { harness, available: A }), asked = run(t, { harness, available: A, user: models({ all: { effort: "low" } }) });
    for (const r of [plain, asked]) {
      for (const [n, v] of Object.entries(r.roles)) assert.deepEqual([v.effort, v.passEffort, v.up?.effort ?? null], [null, undefined, null], `${harness} ${n}`);
      assert.doesNotMatch(r.lines.filter((l) => !/^(warning|saved|main)/.test(l)).join("\n"), /, (low|medium|high)\)/, harness);
      assert.equal(r.questions, undefined);
    }
    assert.match(plain.roles.builder.warning, /only in its own settings, so it is left out/);
    assert.match(asked.roles.builder.warning, /your effort low is not passed: this harness takes it only in its own settings\. Set it in (the agent|its own)/);
    assert.doesNotMatch(asked.roles.security.warning, /your choice is used/, "it is not used");
  }
});

test("the other kinds: an effort is shown only when it is applied", (t) => {
  const bot = run(t, { harness: "openbot", available: A, set: ["security=:high"] }).roles;
  assert.deepEqual([bot.builder.effort, bot.security.effort, bot.security.passEffort], [null, "high", "high"]);
  assert.match(bot.builder.warning, /only when the user asks/);
  const omp = run(t, { harness: "omp", available: A, set: ["builder=:max"] }).roles;
  assert.deepEqual([omp.builder.effort, omp.planner.effort], [null, "high"]);
  for (const harness of ["codex", "omp"]) for (const [n, v] of Object.entries(run(t, { harness, available: A }).roles)) if (n !== "coordinator") assert.ok(v.effort && v.passEffort, `${harness} ${n}`);
});

test("the effort of the main conversation is never claimed; one the user asked for is theirs to set", (t) => {
  for (const harness of ["codex", "opencode", "claude-code"]) {
    const plain = run(t, { harness, classic: false }), asked = run(t, { harness, classic: false, set: ["all=:high"] });
    assert.deepEqual([plain.roles.coordinator.effort, asked.roles.coordinator.effort, plain.roles.coordinator.warning], [null, null, undefined], harness);
    assert.match(plain.lines.join("\n"), /Commander \(leads the mission\)/);
    assert.ok(asked.lines.includes("warning: your effort high is not applied: only you can set the one of the main conversation (Commander)"), asked.lines.join("\n"));
  }
  const other = run(t, { harness: "opencode", available: A, current: A[0], set: [`coordinator=${A[1]}`], classic: false });
  assert.match(other.lines[0], /the recommendation for the Commander is anthropic\/claude-sonnet-5-6 \(medium\)\. Nothing is changed\./);
});

// --- packages ----------------------------------------------------------------

test("the npm packages carry the table and the resolver", () => {
  for (const p of ["package.json", "packages/allye-opencode/package.json"]) {
    const { files } = JSON.parse(readFileSync(join(root, p), "utf8"));
    assert.ok(files.includes("crew"), p);
    assert.ok(files.includes(p === "package.json" ? "install/crew-models.mjs" : "install"), p);
  }
  assert.match(readFileSync(join(root, "packages/allye-opencode/.gitignore"), "utf8"), /^crew\/$/m);
});

test("OpenCode gets no Claude alias, and its package holds a resolver that runs", (t) => {
  // A copy of what prepare.ts reads, so the build does not write into the checkout.
  const dir = temp(t), pkg = join(dir, "packages/allye-opencode");
  for (const p of ["bootstrap", "skills", "agents", "templates", "install", "crew"]) cpSync(join(root, p), join(dir, p), { recursive: true });
  const source = readFileSync(join(root, "packages/allye-opencode/scripts/prepare.ts"), "utf8");
  write(pkg, "scripts/prepare.ts", source.replaceAll("import.meta.dir", "import.meta.dirname"));
  mkdirSync(join(pkg, "src"), { recursive: true });
  const built = spawnSync(process.execPath, ["--experimental-strip-types", join(pkg, "scripts/prepare.ts")], { encoding: "utf8" });
  assert.equal(built.status, 0, built.stderr);
  const generated = readFileSync(join(pkg, "src/agents.generated.ts"), "utf8");
  const agents = JSON.parse(generated.slice(generated.indexOf("= [") + 2));
  assert.equal(agents.length, 12);
  for (const a of agents) {
    assert.deepEqual(Object.keys(a).sort(), ["body", "description", "name", "tools"], a.name);
    assert.doesNotMatch(a.body, /^(model|effort):/m, a.name);
  }
  assert.doesNotMatch(readFileSync(join(root, "packages/allye-opencode/src/index.ts"), "utf8"), /\b(opus|sonnet|haiku|fable)\b|\bmodel:/i);
  const r = spawnSync(process.execPath, [join(pkg, "install/crew-models.mjs"), "--harness", "opencode", "--current", "anthropic/claude-sonnet-5-6"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});

test("Claude Code: the warning names the real reason", (t) => {
  const other = run(t, { harness: "claude-code", current: "z-ai/glm-5.3" });
  assert.match(other.roles.planner.warning, /family aliases cannot name a model of this company/);
  assert.doesNotMatch(other.stdout, /are remapped, on/);
  const changed = run(t, { harness: "claude-code", current: "claude-sonnet-5-6", remapped: true });
  assert.match(changed.roles.planner.warning, /aliases are remapped/);
});

// --- short output -------------------------------------------------------------

test("a general subagent has no agent file, so no effort is shown unless the user asked", (t) => {
  const r = run(t, { harness: "claude-code", current: "z-ai/glm-5.3", set: ["security=:high"] });
  assert.equal(r.roles.planner.effort, null);
  assert.match(r.roles.planner.warning, /general subagent has no agent file, so the effort is left out/);
  assert.deepEqual([r.roles.security.effort, r.roles.security.passEffort], ["high", "high"]);
  assert.doesNotMatch(r.lines.join("\n"), /(plans|builds the code), |not offered/);
});

test("classic names print only with --classic or when a choice names them, and empty fields are left out", (t) => {
  const rows = Object.keys(TABLE.roles);
  const plain = run(t, { classic: false, available: A });
  assert.deepEqual(Object.keys(plain.roles), rows);
  assert.equal(plain.questions, undefined);
  assert.equal(plain.warnings, undefined);
  assert.doesNotMatch(plain.stdout.replace('"effort":null', ""), /null|\[\]/); // only the one of the Commander
  const named = run(t, { classic: false, available: A, set: ["watcher=anthropic/claude-sonnet-5-6"], user: roles({ pilot: A[2] }), project: roles({ medic: A[0] }) });
  assert.deepEqual(Object.keys(named.roles).sort(), [...rows, "medic", "pilot", "watcher"].sort());
  assert.deepEqual([named.roles.pilot.model, named.roles.watcher.from, named.roles.medic.from], [A[2], "user", "project"]);
  assert.deepEqual(Object.keys(run(t, { available: A }).roles).sort(), [...ALL_ROLES].sort());
});

test("each cause of a warning is one line with its roles", (t) => {
  const r = run(t, { harness: "claude-code", current: "z-ai/glm-5.3" });
  const warnings = r.lines.filter((l) => l.startsWith("warning: "));
  assert.equal(warnings.length, 2, r.lines.join("\n"));
  assert.equal(new Set(warnings.map((l) => l.replace(/ \(.*/, ""))).size, 2);
  assert.ok(r.lines.filter((l) => !l.startsWith("warning: ")).every((l) => !l.includes("warning")));
});

test("the coordinator is the main conversation: another recommendation is only mentioned (AC-09)", (t) => {
  const r = run(t, { harness: "claude-code", current: "claude-opus-5-6", classic: false });
  assert.deepEqual(r.roles.coordinator, { model: "claude-opus-5-6", effort: null, from: "current", suggest: "claude-sonnet-5-6" });
  assert.deepEqual(r.lines.filter((l) => /commander|main conversation/i.test(l)), ["main conversation: claude-opus-5-6; the recommendation for the Commander is claude-sonnet-5-6 (medium). Nothing is changed."]);
  const same = run(t, { harness: "claude-code", current: "claude-sonnet-5-6", classic: false });
  assert.doesNotMatch(same.lines.join("\n"), /main conversation/);
  assert.match(same.lines.join("\n"), /claude-sonnet-5-6: Commander \(leads the mission\)/);
  const chosen = run(t, { available: A, set: [`coordinator=openrouter/openai/gpt-6.2-sol`] });
  assert.equal(chosen.roles.coordinator.model, A[1]);
  assert.equal(chosen.questions, undefined);
  assert.match(chosen.lines[0], /recommendation for the Commander is openrouter\/openai\/gpt-6.2-sol.*Nothing is changed/);
});

test("Codex: ids carry the provider and the pass is the bare name", (t) => {
  const available = ["openai/gpt-6.3-astra", "openai/gpt-6.2-sol"];
  const r = run(t, { current: "openai/gpt-6.2-sol", available });
  assert.deepEqual([r.roles.planner.model, r.roles.planner.pass, r.roles.builder.pass], ["openai/gpt-6.3-astra", "gpt-6.3-astra", "gpt-6.2-sol"]);
  assert.equal(r.roles.builder.up.pass, "gpt-6.3-astra");
  assert.match(r.checks[0], /openai\/<id>.*bare name/s);
  const said = run(t, { current: "openai/gpt-6.2-sol", available, set: ["builder=gpt-6.3-astra"] });
  assert.deepEqual([said.roles.builder.pass, said.roles.builder.warning], ["gpt-6.3-astra", undefined]);
  assert.equal(run(t, { harness: "omp", current: "openai/gpt-6.2-sol", available }).roles.planner.pass, "openai/gpt-6.3-astra");
});

// --- security checkpoint ------------------------------------------------------

test("S-01: every harness that may run a subagent without the passed model says to read it and ask", (t) => {
  const harnesses = Object.keys(JSON.parse(readFileSync(join(root, "crew/harnesses.json"), "utf8")).harnesses);
  for (const harness of harnesses.filter((h) => h !== "claude-code")) {
    const checks = run(t, { harness, available: A }).checks.join(" ");
    assert.match(checks, /not passed.*read the model the subagent would use.*unknown or of another company or route, ask the user before the dispatch, whoever set it/s, harness);
    assert.match(checks, /correct the model line to what runs/, harness);
  }
});

test("S-02: an alias of the current family never stands for another version", (t) => {
  const options = { harness: "claude-code", current: "claude-opus-5-5", set: ["security=claude-opus-5-6"] };
  assert.deepEqual([run(t, options).roles.security.pass, run(t, options).roles.security.model], ["ask", "claude-opus-5-6"]);
  for (const available of [undefined, ["anthropic/claude-opus-5-6"]]) {
    const r = run(t, { harness: "claude-code", current: "anthropic/claude-opus-5-5", available, project: roles({ security: "anthropic/claude-opus-5-6" }) });
    assert.deepEqual([r.roles.security.model, r.roles.security.from], ["anthropic/claude-opus-5-5", "recommended"]);
    assert.match(r.roles.security.warning, /project choice .* ignored/);
  }
});

test("S-03: the bare name is passed only on its own route", (t) => {
  for (const current of ["azure/openai/gpt-6.2-sol", "openrouter/openai/gpt-6.2-sol"]) {
    const r = run(t, { current, set: ["security=openai/gpt-6.3-astra"] });
    assert.deepEqual([r.roles.security.pass, r.roles.builder.pass], ["ask", current]);
    assert.match(r.questions.join(" "), /Shield/);
  }
  // A listed openai id on another route keeps its full form.
  const other = run(t, { current: "azure/openai/gpt-6.2-sol", set: ["security=azure/openai/gpt-6.3-astra"] });
  assert.equal(other.roles.security.pass, "azure/openai/gpt-6.3-astra");
});

test("S-04: a choice that may change company or route is announced with the user file", (t) => {
  const alias = run(t, { harness: "claude-code", current: "z-ai/glm-5.3", user: roles({ builder: "opus" }) });
  assert.ok(alias.roles.builder.warning.includes(join(alias.dir, "user.json")), alias.roles.builder.warning);
  const bare = run(t, { harness: "omp", current: "openrouter/z-ai/glm-5.3", user: roles({ builder: "glm-5.3", reviewer: "glm-5.4" }) });
  assert.equal(bare.roles.builder.pass, "openrouter/z-ai/glm-5.3", "the current model keeps its route");
  assert.equal(bare.roles.builder.warning?.includes("names no route") ?? false, false);
  assert.match(bare.roles.reviewer.warning, /names no route/);
  assert.ok(bare.roles.reviewer.warning.includes(join(bare.dir, "user.json")));
});

test("S-05: tables that are not Allye's are refused", (t) => {
  const dir = temp(t);
  for (const p of ["install", "crew"]) cpSync(join(root, p), join(dir, p), { recursive: true });
  const call = () => spawnSync(process.execPath, [join(dir, "install/crew-models.mjs"), "--harness", "codex", "--current", A[0]], { encoding: "utf8" });
  assert.equal(call().status, 0);
  for (const content of [JSON.stringify({ ...TABLE, plugin: "other", protected: [] }), '{"plugin":"other"}', "MARKER-7d1"]) {
    write(dir, "crew/models.json", content);
    const r = call();
    assert.equal(r.status, 2, r.stdout); assert.equal(r.stdout, "");
    assert.equal(r.stderr, "crew-models: the tables beside this script are not Allye's\n");
  }
});

test("S-06: the conversation wins over the file, also through a row", (t) => {
  const r = run(t, { available: A, user: roles({ shield: A[2], pilot: { model: A[2], effort: "low" } }), set: [`security=${A[0]}`, "builder=:high"] });
  assert.deepEqual([r.roles.shield.model, r.roles.security.model], [A[0], A[0]]);
  assert.deepEqual([r.roles.pilot.model, r.roles.pilot.effort], [A[2], "high"]);
});

test("S-08: a context marker on the current id is left out", (t) => {
  const r = run(t, { harness: "claude-code", current: "claude-opus-5-6[1m]" });
  assert.equal(r.current, "claude-opus-5-6");
  assert.equal(r.roles.planner.pass, "opus");
});

test("the output says how to change a model and how to list them", (t) => {
  const r = run(t, { user: roles({}) });
  assert.match(r.lines.at(-1), /To change a model, say which role uses which, or write it in .*user\.json/);
  assert.match(r.checks.join(" "), /`codex debug models`.*resolve again with --available/);
  assert.match(r.lines.at(-1), /say "always" to keep a choice/);
  assert.match(r.checks.join(" "), /--set <role\|all>=<choice>\[:<effort>\].*--available takes the list.*--save only when the user asked to keep a choice/s);
  assert.doesNotMatch(run(t, { available: A }).checks.join(" "), /resolve again with --available/);
});
