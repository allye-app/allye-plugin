// The reports of the six roles and the mission header go through the unchanged hooks/live-report.sh (AC-23). The reports are built
// from the "Return" template of each role file, so a template that Live cannot read fails here. Offline: curl is a stub.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const template = (role) => read(`skills/bridge/roles/${role}.md`).split("\n## Return\n")[1].match(/```yaml\n([\s\S]*?)```/)[1];
const SESSION = "lean-session-1";
const ENGINEER = "allye:bridge-engineer", INSPECTOR = "allye:bridge-inspector", SHIELD = "allye:bridge-shield", PATHFINDER = "allye:bridge-pathfinder", ARCHIVIST = "allye:bridge-archivist", SCOUT = "allye:bridge-scout";

/** The role's own template with real values. Every value must have its line in the template, and none may be left open. */
function report(text, values) {
  let out = text;
  for (const [key, value] of Object.entries(values)) {
    const at = new RegExp(`^${key}: .*$`, "m");
    assert.match(out, at, `the template has no line "${key}:"`);
    out = out.replace(at, `${key}: ${value}`);
  }
  for (const key of ["status", "task", "summary", "attempt", "next", "gate", "checks", "severity_counts"]) {
    if (new RegExp(`^${key}:`, "m").test(out) && !(key in values)) out = out.replace(new RegExp(`^${key}: .*\n`, "m"), "");
  }
  return `Review finished.\n\n\`\`\`yaml\n${out}\`\`\`\n`;
}

function sandbox(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lean-live-")));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  const data = join(dir, "data"), bin = join(dir, "bin"), project = join(dir, "project");
  for (const d of [data, bin, project, join(dir, "home")]) mkdirSync(d, { mode: 0o700 });
  writeFileSync(join(bin, "curl"), "#!/bin/bash\ncat >/dev/null\nexit 7\n");
  chmodSync(join(bin, "curl"), 0o755);
  // A made-up token of the right shape; the API address is a closed local port and curl is the stub above.
  writeFileSync(join(data, "hook-credential.json"), JSON.stringify({ token: `alyh_${"Ab1_-".repeat(8)}xyz`, email: "dev@example.test", tenantName: "Acme Org", deviceName: "laptop", apiUrl: "http://127.0.0.1:9", absoluteExpiresAt: "2099-12-01T00:00:00.000Z", pairedAt: "2026-01-01T00:00:00Z" }), { mode: 0o600 });
  const fire = (event) => {
    const r = spawnSync("bash", [join(root, "hooks/live-report.sh")], {
      input: JSON.stringify({ session_id: SESSION, cwd: project, ...event }), encoding: "utf8",
      env: { HOME: join(dir, "home"), CLAUDE_PLUGIN_DATA: data, PATH: `${bin}:${process.env.PATH}`, ALLYE_LIVE_WATCH: "0" },
    });
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
  };
  const events = () => {
    const spool = join(data, "live", `${createHash("sha256").update(SESSION).digest("hex")}.spool`);
    return existsSync(spool) ? readFileSync(spool, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  };
  const stop = (type, message, id = "agent-1") => {
    fire({ hook_event_name: "SubagentStop", agent_id: id, agent_type: type, last_assistant_message: message });
    const { code, sub } = events().filter((e) => e.type === "sub_stop" && e.sub.id === id).at(-1);
    return code ? { ...sub, code } : sub;
  };
  return { project, fire, events, stop };
}

const counts = (critical, high, medium, low, info) => ({ critical, high, medium, low, info });
const line = (c) => Object.entries(c).map(([k, v]) => `${k}=${v}`).join(" ");
const NONE = counts(0, 0, 0, 0, 0), SOME = counts(0, 1, 2, 0, 3);

// [name, role file, agent type, values in the report, what Live must get]
const cases = [
  ["Planner, draft ready", "planner", PATHFINDER, { status: "ready", task: "draft", summary: "Draft of the spec is ready", next: "mothership" },
    { outcome: "pass", code: "ready", summary: "Draft of the spec is ready", next: "mothership" }],
  ["Planner, questions", "planner", PATHFINDER, { status: "needs-input", task: "draft", summary: "Draft waits for two answers", next: "mothership" },
    { outcome: "blocked", summary: "Draft waits for two answers", next: "mothership" }],
  ["Builder, one task", "builder", ENGINEER, { status: "passed", task: "ALY-1.2", summary: "Task built and tests pass", attempt: "0", next: "mothership" },
    { outcome: "pass", task: "ALY-1.2", summary: "Task built and tests pass", attempt: 0, next: "mothership" }],
  ["Builder, several tasks, correction", "builder", ENGINEER, { status: "failed", task: "global", summary: "Correction round did not pass", attempt: "2", next: "mothership" },
    { outcome: "fail", summary: "Correction round did not pass", attempt: 2, next: "mothership" }],
  ["Reviewer, plan", "reviewer", INSPECTOR, { status: "passed", task: "global", summary: "Plan check found nothing open", next: "mothership", gate: "null", severity_counts: line(NONE) },
    { outcome: "pass", summary: "Plan check found nothing open", next: "mothership", findings: NONE }],
  ["Reviewer, whole change", "reviewer", INSPECTOR, { status: "approved", task: "global", summary: "Whole change is approved now", next: "mothership", gate: "WATCHER_APPROVED", checks: "ok=5 run=6", severity_counts: line(NONE) },
    { outcome: "pass", code: "approved", summary: "Whole change is approved now", next: "mothership", gate: "WATCHER_APPROVED", checks: { ok: 5, run: 6 }, findings: NONE }],
  ["Reviewer, whole change with findings", "reviewer", INSPECTOR, { status: "blocked", task: "global", summary: "Whole change needs a correction", next: "pilot-correction", gate: "null", checks: "ok=4 run=6", severity_counts: line(SOME) },
    { outcome: "blocked", summary: "Whole change needs a correction", next: "pilot_correction", checks: { ok: 4, run: 6 }, findings: SOME }],
  ["Reviewer, diagnosis", "reviewer", INSPECTOR, { status: "passed", task: "global", summary: "Cause of the failed check found", next: "pilot-correction", gate: "null", severity_counts: line(NONE) },
    { outcome: "pass", summary: "Cause of the failed check found", next: "pilot_correction", findings: NONE }],
  ["Reviewer, report without a gate", "reviewer", INSPECTOR, { status: "passed", task: "global", summary: "Report of the review is complete", next: "mothership", gate: "null", severity_counts: line(SOME) },
    { outcome: "pass", summary: "Report of the review is complete", next: "mothership", findings: SOME }],
  ["Navigator, pages staged", "navigator", ARCHIVIST, { status: "passed", task: "ALY-1.3", summary: "Pages are staged for review", attempt: "0", next: "mothership", phase: "stage" },
    { outcome: "pass", task: "ALY-1.3", summary: "Pages are staged for review", attempt: 0, next: "mothership", phase: "stage" }],
  ["Navigator, publish stopped", "navigator", ARCHIVIST, { status: "blocked", task: "ALY-1.3", summary: "Publish stopped at a conflict", attempt: "0", next: "mothership", phase: "publish" },
    { outcome: "blocked", task: "ALY-1.3", summary: "Publish stopped at a conflict", attempt: 0, next: "mothership", phase: "publish" }],
  ["Navigator, survey", "navigator", ARCHIVIST, { status: "passed", task: "global", summary: "Proposal of the survey is ready", attempt: "0", next: "mothership", phase: "survey" },
    { outcome: "pass", summary: "Proposal of the survey is ready", attempt: 0, next: "mothership" }],
  ["Scout, facts", "scout", SCOUT, { status: "passed", task: "global", summary: "Question answered with evidence", next: "mothership" },
    { outcome: "pass", summary: "Question answered with evidence", next: "mothership" }],
  ["Security, plan", "security", SHIELD, { status: "blocked", task: "global", summary: "Plan check found open points", next: "mothership", gate: "null", severity_counts: line(SOME) },
    { outcome: "blocked", summary: "Plan check found open points", next: "mothership", findings: SOME }],
  ["Security, checkpoint of one task", "security", SHIELD, { status: "passed", task: "ALY-1.2", summary: "Checkpoint has no open finding", next: "mothership", gate: "null", severity_counts: line(NONE) },
    { outcome: "pass", task: "ALY-1.2", summary: "Checkpoint has no open finding", next: "mothership", findings: NONE }],
  ["Security, whole change", "security", SHIELD, { status: "passed", task: "global", summary: "Whole change has no open finding", next: "mothership", gate: "SHIELD_CLEAR", severity_counts: line(NONE) },
    { outcome: "pass", summary: "Whole change has no open finding", next: "mothership", gate: "SHIELD_CLEAR", findings: NONE }],
];
for (const [name, role, type, values, want] of cases) test(`Live reads the report: ${name}`, (t) => {
  assert.deepEqual(sandbox(t).stop(type, report(template(role), values)), { id: "agent-1", type, ...want });
});

// ALY-359: a session of an older release still sends the old id; Live reads it like the current one.
const OLD = { [PATHFINDER]: "allye:bridge-architect", [ENGINEER]: "allye:bridge-pilot", [INSPECTOR]: "allye:bridge-watcher", [ARCHIVIST]: "allye:bridge-navigator", [SCOUT]: "allye:bridge-recon" };
test("an old id gives the same result as the current one, and each type is sent as it came", (t) => {
  for (const [name, role, type, values, want] of cases.filter(([, , type]) => OLD[type]))
    assert.deepEqual(sandbox(t).stop(OLD[type], report(template(role), values)), { id: "agent-1", type: OLD[type], ...want }, name);
});

test("the values used here are the ones the templates allow", () => {
  for (const [name, role, , values] of cases) for (const key of ["status", "next", "gate"]) {
    if (!(key in values)) continue;
    const allowed = template(role).match(new RegExp(`^${key}: (.*)$`, "m"))[1].split("|");
    assert.ok(allowed.includes(values[key]), `${name}: ${key} ${values[key]}`);
  }
});

test("a damaged report line loses its value, so the cases above can fail", (t) => {
  const s = sandbox(t), good = template("security"), values = cases.at(-1)[3];
  const damaged = report(good, values).replace(/^gate:/m, "- gate:").replace("medium=0 low=0", "low=0 medium=0");
  const sub = s.stop(SHIELD, damaged);
  assert.equal(sub.gate, undefined);
  assert.equal(sub.findings, undefined);
  // Live reads the first "status:" anywhere, also an indented one: the templates must not have a second.
  const second = s.stop(SHIELD, report(`  status: open\n${good}`, values), "agent-2");
  assert.equal(second.outcome, "unknown");
});

test("task keys: the dispatch description of one task, or the Builder's own start; none for reviews of the spec", (t) => {
  const s = sandbox(t);
  const dispatch = (id, type, description) => {
    s.fire({ hook_event_name: "PreToolUse", tool_name: "Agent", tool_use_id: `toolu_${id}`, tool_input: { subagent_type: type, description, prompt: "x" } });
    s.fire({ hook_event_name: "SubagentStart", agent_id: id, agent_type: type });
    const { sub } = s.events().find((e) => e.type === "sub_start" && e.sub.id === id);
    assert.equal(sub.type, type);
    assert.ok(sub.desc.startsWith(description.split(" ")[0]), "Live gets the shown name in the description");
    return sub.task;
  };
  assert.equal(dispatch("one", ENGINEER, "Engineer ALY-1.2 · build the task"), "ALY-1.2");
  assert.equal(dispatch("review", INSPECTOR, "Inspector ALY-1 · review the whole change"), undefined);
  assert.equal(dispatch("safe", SHIELD, "Shield ALY-1 · review the whole change"), undefined);
  assert.equal(dispatch("plan", PATHFINDER, "Pathfinder · draft the spec now"), undefined);
  assert.equal(dispatch("all", ENGINEER, "Engineer ALY-1 · build all the tasks"), undefined);
  s.fire({ hook_event_name: "PreToolUse", tool_name: "mcp__plugin_allye_allye__tasks", tool_use_id: "toolu_s", tool_input: { action: "task_start", task: "ALY-1.1" }, agent_id: "all", agent_type: ENGINEER });
  assert.equal(s.events().find((e) => e.type === "sub_tool" && e.sub.id === "all").sub.task, "ALY-1.1");
});

/** The header block of flow.md with real values, as the Coordinator writes it. */
function header(lane, gates, pr) {
  const text = read("skills/bridge/flow.md").match(/```markdown\n([\s\S]*?)```/)[1];
  assert.match(text, /^- Mode: <mode>$/m);
  assert.match(text, /^- Flow: lean · Lane: <lane>$/m);
  const filled = text.replace(/^- Mode: .*$/m, "- Mode: launch").replace(/^- Flow: .*$/m, `- Flow: lean · Lane: ${lane}`)
    .replace(/^- Gates: .*$/m, (l) => l.replace(/([A-Z_]{5,}) [^·\n]+?(?= ·|$)/g, (_, gate) => `${gate} ${gates.includes(gate) ? "a".repeat(40) : "—"}`))
    .replace(/^- PR: .*\n/m, pr ? `- PR: #${pr}\n` : "");
  assert.match(filled, /^- Gates: SHIELD_CLEAR (—|a{40}) · WATCHER_APPROVED (—|a{40}) · CI_PENDING (—|a{40}) · MISSION_COMPLETE (—|a{40})$/m);
  return filled;
}
function edited(t, ...headers) {
  const s = sandbox(t), folder = join(s.project, ".allye/missions/aly-1"), log = join(folder, "log.md");
  mkdirSync(folder, { recursive: true });
  for (const text of headers) {
    writeFileSync(log, text);
    s.fire({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_use_id: "toolu_e", tool_input: { file_path: log }, tool_response: {} });
  }
  return s.events();
}
const gatesOf = (events) => events.filter((e) => e.type === "gates").map(({ gates, pr }) => (pr ? { gates, pr } : { gates }));

test("a Small header: the Reviewer's gate only, no shield gate, then the PR", (t) => {
  const events = edited(t, header("small", []), header("small", ["WATCHER_APPROVED"]), header("small", ["WATCHER_APPROVED", "MISSION_COMPLETE"], 7));
  assert.deepEqual(gatesOf(events), [{ gates: ["WATCHER_APPROVED"] }, { gates: ["WATCHER_APPROVED", "MISSION_COMPLETE"], pr: 7 }]);
  assert.ok(events.some((e) => JSON.stringify(e).includes('"launch"')), "the mode of the header is read");
});

test("a Sensitive header: both gates, and a cleared gate goes away", (t) => {
  const events = edited(t, header("sensitive", ["SHIELD_CLEAR", "WATCHER_APPROVED"]), header("sensitive", ["SHIELD_CLEAR"]), header("sensitive", ["SHIELD_CLEAR", "WATCHER_APPROVED", "CI_PENDING"], 8));
  assert.deepEqual(gatesOf(events), [{ gates: ["SHIELD_CLEAR", "WATCHER_APPROVED"] }, { gates: ["SHIELD_CLEAR"] }, { gates: ["SHIELD_CLEAR", "WATCHER_APPROVED", "CI_PENDING"], pr: 8 }]);
});
