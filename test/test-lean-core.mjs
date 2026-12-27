// The Bridge core: flow choice, record-first rule and approvals (ALY-313 [AC-02] [AC-21] [AC-22]
// [BR-01] [BR-10] [BR-12] [D-05] [D-09] [NFR-01]). Structure checks over the skill text; each check
// also runs against a damaged copy, which must fail.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const core = read("skills/bridge/SKILL.md");
const classic = read("skills/bridge/references/classic.md");
const bootstrap = read("bootstrap/allye.md");

const section = (text, heading) => text.split(`\n## ${heading}\n`)[1]?.split("\n## ")[0] ?? "";
const flow = (t) => section(t, "Routing and flow");
const tracking = (t) => section(t, "Tracking");
const approvals = (t) => section(t, "Approvals");

// [name, text, predicate, damage]
const checks = [
  ["BR-12: one default line, classic", core,
    (t) => t.match(/^Default flow .*$/gm)?.join() === "Default flow for a new mission: `classic`." && flow(t).includes("Default flow"),
    (t) => t.replace("new mission: `classic`", "new mission: `lean`")],
  ["AC-22: --flow sets the flow of a new mission", core,
    (t) => /`--flow classic` or `--flow lean`[^\n]*after the mode and its argument[^\n]*sets the flow of a new mission, whatever the default is/.test(flow(t)),
    (t) => t.replace("whatever the default is", "when the default allows")],
  ["AC-21: a log without a Flow line is classic", core,
    (t) => flow(t).includes("a log without a `Flow` line is classic."),
    (t) => t.replace("without a `Flow` line is classic", "without a `Flow` line is lean")],
  ["AC-21 / D-05: a running mission keeps its flow", core,
    (t) => flow(t).includes("A resumed mission keeps its flow") && flow(t).includes("Never change the flow of a running mission, whatever the flag or the default says."),
    (t) => t.replace("Never change the flow", "Change the flow")],
  ["D-05: only four modes can be lean", core,
    (t) => flow(t).includes("Only `launch`, `mission`, `dispatch` and `blueprint` can run lean; every other mode is classic."),
    (t) => t.replace("and `blueprint` can run lean", "`blueprint` and `repair` can run lean")],
  ["D-05: each flow names its file; a missing lean file never switches a running mission", core,
    (t) => flow(t).includes("`references/classic.md`") && flow(t).includes("`lean/flow.md`")
      && /missing, the flow of a new mission is classic \(say so\), and a running lean mission stops as blocked/.test(flow(t)),
    (t) => t.replace("the flow of a new mission is classic", "continue")],
  ["BR-01: record first, then code", core,
    (t) => /\*\*Record first, then code\.\*\*[^\n]*project → epic[^\n]*→ spec and tasks → approval, a separate action with its own explicit yes → code\.[^\n]*prototypes[^\n]*the Allye plugin itself[^\n]*outside a `\/bridge` mode/.test(tracking(t)),
    (t) => t.replace("also holds for prototypes", "does not hold for prototypes").replace("→ spec and tasks →", "→ code →")],
  ["AC-02: no spec means propose, and no code role without a task key", core,
    (t) => /a new spec, or a task in an open spec with no running mission when the task refers to an existing criterion\. Both need the user's yes; a new criterion needs a spec update and new approval\. No Pilot or Builder starts without a task key of an `approved`\/`in_progress` spec\./.test(tracking(t)),
    (t) => t.replace("No Pilot or Builder starts without", "A Pilot may start without")],
  ["BR-10: push, install, approval, merge and deploy need a yes", core,
    (t) => ["A yes authorizes exactly that list.", "run a command only after an explicit user yes to that exact command", "`specs.spec_approve` only on the user's explicit yes", "Never deploy. Merge into any branch only when"].every((n) => approvals(t).includes(n)),
    (t) => t.replace("Never deploy.", "Deploy.")],
  ["D-09: approval stays its own action, never a step of the flow", core,
    (t) => tracking(t).includes("a separate action with its own explicit yes") && approvals(t).includes("never as a step of your own flow"),
    (t) => t.replace("never as a step of your own flow", "as a step of your flow")],
  ["classic keeps both gates", core,
    (t) => approvals(t).includes("only after the gates of the lane (classic: always both `SHIELD_CLEAR` and `WATCHER_APPROVED`) for the reviewed point"),
    (t) => t.replace("always both", "either of")],
  ["routes and reading table live in classic.md only", classic,
    (t) => ["launch <spec>", 'mission "<goal>"', "blueprint", "blueprint --auto", "dispatch", "repair", "optimize", "shield", "inspect", "survey"]
      .every((m) => section(t, "Routing").includes(`| \`${m}\` |`)) && section(t, "Read per mode").includes("| `launch`, `mission` |")
      && !/^\| (Mode|`launch)/m.test(core),
    (t) => t.replace("| `repair` |", "| `fix` |")],
  ["NFR-01: the core stays shorter than before the split", core,
    (t) => t.length < 16000, (t) => t + " ".repeat(16000)],
  ["BR-01: the bootstrap says it in one line", bootstrap,
    (t) => t.split("\n").filter((l) => /^- Record first, then code:[^\n]*needs a project, an approved spec[^\n]*and a task before code is written\.$/.test(l)).length === 1,
    (t) => t.replace("needs a project, an approved spec", "needs a project, a spec")],
];

for (const [name, text, holds, damage] of checks) test(name, () => {
  assert.ok(holds(text), name);
  const bad = damage(text);
  assert.notEqual(bad, text, `${name}: the damaged copy must differ`);
  assert.ok(!holds(bad), `${name}: a damaged copy must fail`);
});

test("the classic flow shows the user the same names, and only there", () => {
  const { names } = JSON.parse(readFileSync(join(root, "crew/models.json"), "utf8"));
  const classic = readFileSync(join(root, "skills/bridge/references/classic.md"), "utf8").match(/^\*\*Names for the user\.\*\* .*$/m)[0];
  for (const [id, role] of Object.entries({ Mothership: "coordinator", Architect: "planner", Pilot: "builder", Watcher: "reviewer", Navigator: "navigator", Recon: "searches" })) {
    assert.match(classic, new RegExp(`${id} (is )?the ${names[role].name} \\(${names[role].does}\\)`), id);
  }
  assert.match(classic, /In the model lines, a line for one of these internal names is the one that counts: show it under the user's name and leave that role out of the other line, whose other roles stay\./);
  assert.match(classic, /Ids, report lines, gates, packets and files keep the internal names\.$/);
});
