// One Bridge flow with seven roles (ALY-326 [BR-01] [AC-04]): no removed role, no pointer to the old
// flow and no file of it may come back in what the plugin ships or says about itself. What may still
// name them is the short list ALLOWED. Every check also runs on a damaged copy, which must fail.
// Not read here: hooks/ (older sessions still send the old ids and Allye accepts them) and its byte-equal
// copies in packages/allye-codex/hooks/ (test-codex-plugin.mjs compares them),
// install/bridge-check.mjs (names other tools and old local files) and CHANGELOG.md (generated).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const PLACES = ["skills", "agents", "crew", "docs", "packages", "bootstrap", "manifests", "commands", "templates", "scripts", ".claude-plugin", "README.md", "CLAUDE.md", "package.json", "install/crew-models.mjs", "install/docs-check.mjs", "install/skill-tool.mjs"];
const COPIES = "packages/allye-codex/hooks/";
const AGENTS = ["archivist", "engineer", "inspector", "pathfinder", "scout", "shield"].map((r) => `agents/bridge-${r}.md`);

const WORDS = [
  /\b(armorers?|strategists?|dispatchers?|copilots?|medics?|optimizers?)\b/i, // the removed roles, alone or in an id
  /\bbridge-(architect|pilot|watcher|navigator|recon)\b/, // the agent ids before ALY-359
  /\bclassic\b/i,
  /skills\/bridge-[a-z]|\.\.\/bridge-[a-z]+\/|allye:bridge-[a-z]+`?\)? skill/, // a skill per role
  /(bridge|skills)\/lean\b|`lean\/|\.\.\/lean\//, // the old folder of this flow
  /\b(classic|workflow|delegation|state-contract|crew)\.md\b/, // its deleted references
  /bridge-compare|compare:bridge|test-lean-|test-ci-proof/, // the deleted kit and tests
];

// [file, the exact place, why it stays]. Each must be found once: an entry that no longer fits fails.
const ALLOWED = [
  ["crew/models.json", /"retired": \{[^{}]*\}/g, "old settings keys and the name to use now"],
  ["docs/bridge-models.md", /\(such as `copilot` or `medic`\)/g, "says that such keys are ignored"],
  ["docs/install-codex.md", /^ {2}for name in( bridge-[a-z]+){12}; do$/gm, "the fixed list of the Codex step that moves the old skills away"],
  ["docs/update-opencode.md", /`agent\.bridge-armorer`(, `agent\.bridge-[a-z]+`){4} and `agent\.bridge-optimizer`/g, "the user's own entries without effect"],
  ["docs/live-reporting.md", /\(dispatcher, recon, strategist, architect, armorer\)/g, "ids that the hooks still know"],
  ["packages/allye-opencode/src/renamed-agents.ts", /new Map\(\[\n(?: {2}\["bridge-[a-z]+", "bridge-[a-z]+"\],\n){5}\]\)/g, "settings of a user under the old agent ids"],
  ...["README.md", "docs/update-opencode.md"].map((file) => [file, /`bridge-architect` → `bridge-pathfinder`, `bridge-pilot` → `bridge-engineer`, `bridge-watcher` → `bridge-inspector`, `bridge-navigator` → `bridge-archivist`, `bridge-recon` → `bridge-scout`/g, "the five renamed agent ids"]),
  ["README.md", /^\| Commander \| leads the mission \| Mothership, Dispatcher \|\n\| Pathfinder \| plans \| Architect, Strategist \|\n\| Engineer \| builds the code \| Pilot, Copilot \|\n\| Inspector \| reviews the change \| Watcher, Medic, Optimizer \|\n\| Shield \| checks security \| Shield \|\n\| Archivist \| writes the pages \| Navigator \|\n\| Scout \| searches \| Recon, Armorer \|$/gm, "the names table: each old name beside the current one"],
  ["skills/bridge/SKILL.md", /^- `--flow classic`: refuse before anything starts: "The classic flow no longer exists\.[^\n]*$/gm, "the refusal"],
  ["skills/bridge/references/modes.md", /^An existing `<M>\/log\.md` without a `Flow` line, or with `Flow: classic`:$/gm, "an old log"],
  ["skills/bridge/references/modes.md", /Rename it to `log-classic\.md`/g, "an old log that only records a publication"],
  ["skills/bridge/references/modes.md", /was started with the classic flow, which this version no longer has\./g, "an old log of a started mission"],
];

/** The shipped texts, path → content; `git ls-files` leaves out dependencies and generated copies. */
function tree() {
  const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...PLACES, `:(exclude)${COPIES}`], { cwd: root, encoding: "utf8" });
  return new Map(out.split("\0").filter((p) => p && existsSync(join(root, p))).map((p) => [p, readFileSync(join(root, p), "utf8")]));
}

function problems(files) {
  const found = [];
  const texts = new Map(files);
  for (const [path, place, why] of ALLOWED) {
    const hits = texts.get(path)?.match(place)?.length ?? 0;
    if (hits !== 1) found.push(`allow list: ${path}: ${hits} places for "${why}"`);
    if (hits === 1) texts.set(path, texts.get(path).replace(place, ""));
  }
  for (const [path, text] of texts) {
    text.replaceAll("test-no-classic", "").split("\n").forEach((line) => {
      for (const re of WORDS) if (re.test(line)) found.push(`${path}: ${line.match(re)[0]}: ${line.trim().slice(0, 120)}`);
    });
  }
  for (const path of files.keys()) {
    if (path.startsWith("skills/") && !path.startsWith("skills/bridge/")) found.push(`${path}: skills/ holds only bridge`);
    if (WORDS[0].test(path)) found.push(`${path}: a file of a removed role`);
  }
  const agents = [...files.keys()].filter((p) => p.startsWith("agents/")).sort();
  if (agents.join() !== AGENTS.join()) found.push(`agents/: expected six, found ${agents.join(", ")}`);
  return found;
}

const files = tree();

test("nothing of the old flow is left outside the allow list", () => {
  assert.ok(files.size > 40, `only ${files.size} files read`);
  for (const p of PLACES) assert.ok([...files.keys()].some((f) => f === p || f.startsWith(`${p}/`)), `nothing read at ${p}`);
  assert.deepEqual(problems(files), []);
});

test("of the Codex plugin only the copied hooks are left out", () => {
  const codex = [...files.keys()].filter((f) => f.startsWith("packages/allye-codex/"));
  for (const f of ["README.md", ".codex-plugin/plugin.json", "skills/allye-hooks/SKILL.md"]) assert.ok(codex.includes(`packages/allye-codex/${f}`), f);
  assert.deepEqual(codex.filter((f) => f.startsWith(COPIES)), []);
});

const append = (path, text) => (m) => m.set(path, `${m.get(path) ?? ""}\n${text}\n`);
for (const [name, damage, want] of [
  ["a removed role in a role text", append("skills/bridge/roles/builder.md", "The Medic decides."), /builder\.md: Medic/],
  ["a removed id in an agent", append("agents/bridge-engineer.md", "Then bridge-copilot."), /bridge-engineer\.md: copilot/],
  ["an old agent id in the flow", append("skills/bridge/flow.md", "Start `bridge-pilot`."), /flow\.md: bridge-pilot/],
  ["an old agent id in the README outside the list", append("README.md", "Start `allye:bridge-watcher`."), /README\.md: bridge-watcher/],
  ["an old agent file beside the six", (m) => m.set("agents/bridge-pilot.md", "x"), /expected six/],
  ["a removed role in the bootstrap", append("bootstrap/allye.md", "Ask the Strategist."), /allye\.md: Strategist/],
  ["a removed role as a setting", (m) => m.set("crew/models.json", m.get("crew/models.json").replace('"protected": [', '"protected": ["copilot", ')), /models\.json: copilot/],
  ["the old flow in the README", append("README.md", "The classic flow stays."), /README\.md: classic/],
  ["a removed role in the README outside the names table", append("README.md", "The Strategist plans."), /README\.md: Strategist/],
  ["a removed role added to a row of the names table", (m) => m.set("README.md", m.get("README.md").replace("| checks security | Shield |", "| checks security | Shield, Medic |")), /README\.md: Medic:/],
  ["the old flow beside the allowed refusal", append("skills/bridge/SKILL.md", "Or use the classic flow."), /SKILL\.md: classic/],
  ["the refusal written twice", (m) => m.set("skills/bridge/SKILL.md", m.get("skills/bridge/SKILL.md").replace(/^- `--flow classic`.*$/m, "$&\n$&")), /allow list: skills\/bridge\/SKILL\.md: 2 places/],
  ["an allowed place that is gone", (m) => m.set("crew/models.json", m.get("crew/models.json").replace('"retired"', '"old"')), /allow list: crew\/models\.json: 0 places/],
  ["a pointer to a skill per role", append("skills/bridge/flow.md", "Read `../bridge-pilot/SKILL.md`."), /flow\.md: \.\.\/bridge-pilot\//],
  ["a pointer to the old folder", append("CLAUDE.md", "See `skills/bridge/lean/flow.md`."), /CLAUDE\.md: bridge\/lean/],
  ["a pointer to a deleted reference", append("docs/live-reporting.md", "See `delegation.md`."), /live-reporting\.md: delegation\.md/],
  ["a removed role in the Codex plugin", append("packages/allye-codex/skills/allye-hooks/SKILL.md", "Ask the Strategist."), /allye-codex\/skills\/allye-hooks\/SKILL\.md: Strategist/],
  ["a pointer to the deleted kit", append("package.json", "node scripts/bridge-compare.mjs"), /package\.json: bridge-compare/],
  ["a seventh agent", (m) => m.set("agents/bridge-extra.md", "x"), /expected six/],
  ["an agent less", (m) => m.delete("agents/bridge-scout.md"), /expected six/],
  ["a crew skill", (m) => m.set("skills/bridge-pilot/SKILL.md", "x"), /skills\/ holds only bridge/],
  ["a file named after a removed role", (m) => m.set("skills/bridge/roles/medic.md", "x"), /a file of a removed role/],
]) test(`damaged copy: ${name}`, () => {
  const copy = new Map(files);
  damage(copy);
  const before = problems(files);
  assert.match(problems(copy).filter((p) => !before.includes(p)).join("\n"), want);
});
