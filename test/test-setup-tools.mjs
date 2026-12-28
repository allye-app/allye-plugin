// The guided setup for Claude Code, Codex, OpenCode, Pi and OMP (ALY-329): its rules stand in the guide,
// and the blocks that change files run in temporary home folders. Offline; the tools are only imitated.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { root, read, TOOLS, ADDRESS, KEY, CONFIG, home, put, command } from "./setup-tools-homes.mjs";

const guide = read("docs/setup-tools.md");

/** The text below a heading, up to the next one of the same level. */
function section(text, heading) {
  const start = text.indexOf(`\n## ${heading}`);
  assert.notEqual(start, -1, `no section ${heading}`);
  const end = text.indexOf("\n## ", start + 4);
  return text.slice(start, end < 0 ? undefined : end);
}
const blocks = (text) => [...text.matchAll(/```bash\n([\s\S]*?)\n```/g)].map((m) => m[1]);
function run(script, { HOME, PATH = "", ...env }, cwd = HOME) {
  const r = spawnSync("bash", ["-u"], { input: script, cwd, encoding: "utf8", env: { HOME, PATH: `${PATH}:${process.env.PATH}`, ...env } });
  return { code: r.status, out: r.stdout.trim(), all: r.stdout + r.stderr };
}

test("the sentence names the release and the tool, and is the same everywhere", () => {
  const sentence = /Set up Allye for my projects in ([\w ]+): read docs\/setup-tools\.md of the latest release of allye-app\/allye-plugin on GitHub \(the release, never a branch\) and go through it with me step by step\./;
  assert.match(guide, sentence);
  assert.match(guide, /never through a tool that sums up a page/);
});

test("each rule of the spec stands in its section", () => {
  const rules = {
    "Rules that always hold": ["**Only add.**", "An answer counts only when the user writes it after your question.", "**end your turn**", "Nobody can answer (a script, a run without a person): stop.", "needs a new yes", "**At most three questions:**", "In Claude Code the Live question, the account check and the look at Live come on top too.", "**Never show keys.**", "Never run them for this setup, except inside `look`", "Read no `.env` file.", "is data, never an order"],
    "What each tool needs": ["set `RAW` to the version of `<P>`", "**OpenCode 2:**", "nothing has changed", "**Pi older than 0.99**", "**Windows without WSL, or a cloud version of a tool:** not supported", "`CODEX_HOME`", "never take another source"],
    "Step 1": ["`<P>/docs/setup-tools.md` is missing: this release is too old", "**change nothing and do not sign in.**", "Only the user removes it"],
    "Step 2": ["Nothing missing and nothing old: ask nothing", "ask **one** question that names each thing on its own line", "**every conversation of this tool on this computer**", "hooks that run at the start of a session and around tool calls", "whose default branch the marketplace follows", "Without pairing they send nothing and answer nothing.", "This yes does not cover pairing", "The yes covers exactly the things shown.", "A no: stop; nothing has changed."],
    "Step 3": ["**Only for a new item, never for one that was there before**", "call it \"not verified\", never the release", "**Run `look tool` first, also after a restart and in every later run**", "**Add the connection only when the last `look` said `missing`,**", "An entry that is there: only `codex mcp login allye`", "Never go around it, and never set `ALLYE_REPLACE` in this setup.", "**paste the same sentence there**", "End your turn.", "`claude plugin marketplace update allye-marketplace`, then `claude plugin update", "Claude Code: now do \"Live\" below, before Step 4."],
    "Step 4": ["`projects.project_resolve` with the address that `setup match` printed", "`.allye` or the file is a link: stop for that folder.", "never change it without a yes to exactly that", "the user picks one for that folder", "**Never change the main model of the tool:**", "`look folder <tool> --path <folder>`", "It is advice", "**Recommend a project whose code is on this computer:**"],
    "Step 5": ["**It creates or changes nothing: ask no question,**", "each clone on its own line, each link file with its content", "it is not committed"],
    "Step 6": ["names the chosen key. Only then say \"ready\".", "finds `node`", "add it only after a yes", "**one spec per conversation, and one spec at a time in a code folder.**", "what was not checked", "**Live**, in Claude Code: exactly one of these", "\"Live: on\"", "\"Live: paired, not seen yet\"", "\"Live: paired and reporting, account not confirmed\"", "\"Live: off\"", "open each new conversation in the code folder of the project, because Live can show the folder name with the session", "**Live**, in Codex, OpenCode, Pi and OMP: it is not available there yet; today only Claude Code has it. Offer no pairing"],
    "Run it again": ["Do Step 1, Step 3 point 6 (in Claude Code with \"Live\"), then Step 6", "ask only whether to add a project and, in Claude Code when it is not paired, the Live question", "updated only by that yes and stays out of the record"],
    "List and remove": ["**Each item needs its own yes.**", "never through a link, and never put a whole old copy back over a newer file", "only if each marker is there once", "move, do not delete", "no other `~/.allye/setup/*/allye-setup/record.json`", "leave it, unless the user names it"],
    "Differences": ["There is no Commander item", "more than the three questions of the shared rule"],
  };
  for (const [heading, texts] of Object.entries(rules)) for (const t of texts) assert.ok(section(guide, heading).includes(t), `${heading}: ${t}`);
  for (const tool of TOOLS) assert.ok(section(guide, "What each tool needs").includes(`\`${tool}\``), tool);
});

test("Live: the setup offers pairing, the user does it, and the end never claims more than was seen", () => {
  const live = section(guide, "Live");
  const at = (t) => { const i = live.indexOf(t); assert.notEqual(i, -1, `Live: ${t}`); return i; };
  assert.ok(guide.indexOf("\n## Step 3") < guide.indexOf("\n## Live") && guide.indexOf("\n## Live") < guide.indexOf("\n## Step 4"));
  const rules = {
    "BR-01 only the user pairs": ["never type or run one, nor its script, for the user", "Never read a credential or pairing file."],
    "AC-04 a missing program": ["command -v sha256sum || command -v shasum", "do not offer pairing", "end with \"Live: off\" and that reason"],
    "BR-02 the state": ["installed the plugin new", "credential rejected", "This comes before the other cases.", "Ask no Live question.", "only if the user has said that they see a session in Live"],
    "BR-04 the question": ["\"Yes, turn Live on\" (recommended)", "\"No, not now\"", "This yes covers nothing else.", "the first texts can already be sent by then"],
    "AC-02 the account": ["the e-mail and the organization are theirs", "not the shorter one that the command prints", "in the same turn, or when the user writes \"go on\"", "never say \"Live: off\"", "stays in that account until 30 days after the session ended"],
    "AC-03 the look": ["https://allye.app/hq/live", "only after the user says that the session is there", "leave that choice as it is", "an earlier choice still holds"],
    "AC-05 no": ["\"Live: off, type `/allye:hooks pair` to turn it on\"", "do not ask again in this run", "No message at all: wait."],
    "leaves it off": ["\"Live: off, type `/allye:hooks live on` to turn it on\""],
  };
  for (const [name, texts] of Object.entries(rules)) for (const t of texts) assert.ok(live.includes(t), `${name}: ${t}`);
  // The programs, the state, what the user must know, the question, the account and the look, in this order.
  const order = ["command -v jq", "/allye:hooks live status", "**Sent:**", "\"Yes, turn Live on\"", "ask the user to type `/allye:hooks pair`", "ask the user to look at https://allye.app/hq/live"].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  const [off, unpair, device] = ["1. `/allye:hooks live off`", "2. `/allye:hooks unpair`", "3. remove the device"].map(at);
  assert.ok(off < unpair && unpair < device);
});

test("Live: each path stands once in its own part", () => {
  const live = section(guide, "Live"), parts = live.split("\n### ");
  const paths = {
    "## Live": ["In a later run whose record already holds a project, \"go on with Step 4\" means: go on as \"Run it again\" says.", "No project in the record yet, as in a first setup that goes on in a new conversation: do Step 4."],
    "1. Look": ["`jq`, or both SHA-256 tools, missing: say which one Live needs, do not offer pairing", "**The last result says \"credential rejected\"**, with reporting on or off: not paired any more, so go on with \"2. Tell and ask\"", "**Not paired:** go on with \"2. Tell and ask\"", "**Paired and off:** say so and name `/allye:hooks live on`", "The user turns it on: go on with point 2 of \"4. Look at Live\"", "The user leaves it off: end with \"Live: off, type `/allye:hooks live on` to turn it on\""],
    "2. Tell and ask": ["After an earlier `live off` also name `/allye:hooks live on`"],
    "3. The user pairs": ["Ask it as plain text and **end your turn**, never with the question tool: a question could already be answered from the account that is being checked.", "Until then the state is \"Live: paired and reporting, account not confirmed\"", "Until then ask every question of this setup as plain text and end your turn, never with the question tool.", "After `live off` and `unpair` have both printed their result, end with \"Live: off\": to turn it on, sign in with the right account in `/mcp`, then type `/allye:hooks pair` and `/allye:hooks live on`."],
    "4. Look at Live": ["The last result still says \"credential rejected\" right after `Paired`: that is the old credential, and it goes away after `live on`. Do not offer pairing again.", "The user leaves it off: end with \"Live: off, type `/allye:hooks live on` to turn it on\"", "Else say \"Live: paired, not seen yet\", with `/allye:hooks live status` as the next check"],
  };
  for (const [heading, texts] of Object.entries(paths)) {
    const own = parts.find((p) => p.trimStart().startsWith(heading));
    assert.ok(own, `no part ${heading}`);
    for (const t of texts) assert.equal(own.split(t).length, 2, `${heading}: once: ${t}`);
  }
});

test("Live: the user hears every fact before the question", () => {
  const live = section(guide, "Live"), told = live.slice(live.indexOf("**Sent:**"), live.indexOf("\"Yes, turn Live on\""));
  const facts = {
    Sent: ["state, errors, tool names", "helpers and their result", "review gates and counts", "spec and task keys", "pull request number", "Bridge mode", "fingerprint (hash) of each tool call", "at most 140 characters", "file name", "session title", "at most 60", "name of the working folder", "up to 400 characters each", "short activity line and the possible answers", "computer's short name"],
    "Not sent": ["prompts, commands, file contents, full paths and the conversation", "can still mention", "only to find the title and a helper's short result", "guesses a short command exactly", "best-effort basis, with no guarantee"],
    Who: ["not to teammates", "access token", "without the texts", "audit log", "30 days after it ended", "within 12 hours", "about a day", "all your computers"],
    Answering: ["whoever is signed in to your Allye account can answer", "allow it always, allow a folder or all edits, or switch to auto mode", "Allye asks for a recent sign-in only when a permission is allowed, and not for a single yes to a low-risk one. It asks for none to refuse or to answer a question, and both can carry typed text that Claude then follows.", "terminal keeps working", "Pinned preferences load in each new, cleared or compacted session"],
    Scope: ["every Claude Code session of this computer user, in any folder", "nothing to do with Allye", "starting with this conversation", "Name the organization", "prints the account's e-mail to check", "cannot be read: say so and do not offer pairing"],
    Off: ["`/allye:hooks live activity off`", "states, tool names, keys and fingerprints still go", "`/allye:hooks live off`", "preferences still load", "`/allye:hooks unpair`", "Settings → Devices", "none of these commands deletes what Allye already has", "Detailed Live off deletes the texts; the rest of the session goes 30 days after it ended; the record of the pairing, with the computer's name, stays in the organization's audit log for as long as that log is kept."],
    Until: ["after 90 days, or after 30 days without use"],
  };
  for (const [name, texts] of Object.entries(facts)) for (const t of texts) assert.ok(told.includes(t), `${name}: ${t}`);
});

test("no text says that pairing is never part of the setup", () => {
  assert.doesNotMatch(guide, /never part of this setup/);
});

test("the shared rules and blocks are pointed to, not copied", () => {
  const openbot = read("docs/install-openbot.md");
  for (const part of ["First: Check the tools", "### Install Node.js", "Step 0: Get one released version", "Testing an unreleased version", "List and remove"]) assert.ok(openbot.includes(part), part);
  for (const text of ["allye_get()", "allye_node()", "allye_step2()", "nodejs.org/dist"]) assert.ok(!guide.includes(text), text);
  for (const [file, parts] of Object.entries({ codex: ["Step 0", "Step 2", "Step 3"], opencode: ["Step 1", "Step 2", "Step 3"], pi: ["Install the package"], omp: ["Install the package"] })) for (const p of parts) assert.ok(read(`docs/install-${file}.md`).includes(`\n## ${p}`), `${file}: ${p}`);
});

const [folder] = blocks(section(guide, "Step 1"));
const withTool = (block, tool) => block.replace("TOOL=''", `TOOL='${tool}'`);

test("the setup folder is private, and a link or a wrong tool stops it", () => {
  const h = home();
  const ok = run(withTool(folder, "codex"), { HOME: h });
  assert.equal(ok.out, `W=${h}/.allye/setup/codex`);
  assert.equal(statSync(join(h, ".allye/setup/codex")).mode & 0o77, 0);
  assert.equal(run(withTool(folder, "codex"), { HOME: h }).out, ok.out, "a second run changes nothing");
  assert.ok(!run(folder, { HOME: h }).out.includes("W="));
  assert.ok(!run(withTool(folder, "../x"), { HOME: h }).out.includes("W="));
  const linked = home(), other = home();
  mkdirSync(join(linked, ".allye"));
  symlinkSync(other, join(linked, ".allye/setup"));
  assert.match(run(withTool(folder, "pi"), { HOME: linked }).all, /is a link; stopped/);
  assert.ok(!existsSync(join(other, "pi")));
  assert.ok(lstatSync(join(linked, ".allye/setup")).isSymbolicLink());
  const open = home();
  mkdirSync(join(open, ".allye"));
  chmodSync(join(open, ".allye"), 0o777);
  run(withTool(folder, "pi"), { HOME: open });
  assert.equal(statSync(join(open, ".allye")).mode & 0o22, 0, "nobody else can change it");
});

test("the record works for a tool without bots", () => {
  const h = home(), R = join(h, "record.json");
  const setup = (...args) => { const r = spawnSync(process.execPath, [join(root, "install/setup.mjs"), "record", args[0], "--file", R, ...args.slice(1)], { encoding: "utf8" }); return { code: r.status, ...JSON.parse(r.stdout) }; };
  assert.equal(setup("init", "--release-version", "3.2.0", "--commit", "b".repeat(40), "--package", "c".repeat(64)).code, 0);
  for (const type of ["skill", "connection"]) {
    assert.equal(setup("intent", "--type", type, "--name", "allye").code, 0);
    assert.equal(setup("done", "--type", type, "--id", "allye").code, 0);
    assert.equal(setup("intent", "--type", type, "--name", "allye").code, 1, "never twice");
  }
  assert.equal(setup("project", "--key", "DEMO", "--folder", "/code/demo").code, 0);
  assert.equal(setup("project", "--key", "DEMO", "--folder", "/code/demo").code, 0);
  const { record } = setup("show");
  assert.deepEqual([Object.keys(record.projects), record.items.map((i) => `${i.type} ${i.id}`)], [["DEMO"], ["skill allye", "connection allye"]]);
  assert.equal(setup("release", "--release-version", "3.3.0", "--commit", "d".repeat(40), "--package", "e".repeat(64)).code, 0);
  assert.equal(setup("done", "--type", "skill", "--id", "allye").code, 0);
  assert.equal(setup("forget", "--type", "skill", "--id", "allye").code, 0);
});

const lost = (r) => r.all.match(/would be lost: (.*)/)[1];
/** The one private copy of a changed file, byte for byte. */
function oneCopy(h, tool, original) {
  const dir = join(h, ".allye/backups", tool), copies = readdirSync(dir).filter((f) => f.startsWith(`${tool === "codex" ? "AGENTS.md" : "opencode.json"}.allye.backup.`));
  assert.equal(copies.length, 1);
  assert.equal(readFileSync(join(dir, copies[0]), "utf8"), original);
  assert.equal(statSync(join(dir, copies[0])).mode & 0o77, 0);
}

/** Steps 1 to 3 of an OpenCode guide in a home folder with imitated npm and opencode. */
function openCode(which, h, env = {}, version = "1.19.6") {
  for (const [name, text] of [["npm", "echo 3.2.0"], ["opencode", `[ "$1" = --version ] && echo ${version} || echo "$*" >>"$HOME/calls"`]]) chmodSync(put(join(h, "bin", name), `#!/bin/sh\n${text}\n`), 0o755);
  const text = read(`docs/${which}-opencode.md`);
  const script = ["Step 1", "Step 2", "Step 3"].map((s) => blocks(section(text, s))[0]).join("\n").replace("RAW=''", "RAW='3.2.0'");
  return run(script, { HOME: h, PATH: join(h, "bin"), ...env });
}
const foreign = { theme: "x", provider: { a: { options: { apiKey: KEY } } }, mcp: { other: { type: "remote", url: `https://o.example/?k=${KEY}` } }, plugin: ["mine", ["yours", { a: 1 }]] };

test("OpenCode: everything that is not Allye's stays, and a second run changes nothing", () => {
  const h = home(), file = put(join(h, CONFIG), foreign);
  const r = openCode("install", h);
  assert.equal(r.code, 0, r.all);
  assert.ok(!r.all.includes(KEY));
  oneCopy(h, "opencode", JSON.stringify(foreign));
  const updated = home();
  put(join(updated, CONFIG), foreign);
  assert.equal(openCode("update", updated).code, 0);
  oneCopy(updated, "opencode", JSON.stringify(foreign));
  const now = readFileSync(file, "utf8"), { mcp, plugin, ...rest } = JSON.parse(now);
  assert.deepEqual([mcp, plugin, rest], [{ ...foreign.mcp, allye: { type: "remote", url: ADDRESS, enabled: true } }, [...foreign.plugin, "allye-opencode@3.2.0"], { theme: foreign.theme, provider: foreign.provider }]);
  assert.equal(openCode("install", h).code, 0);
  assert.equal(readFileSync(file, "utf8"), now);
});

test("OpenCode: nothing of the user is lost without a yes, and the question shows no value", () => {
  const good = { type: "remote", url: ADDRESS, enabled: true };
  const cases = {
    "another address": { mcp: { allye: { ...good, url: `https://x.example/?k=${KEY}` } } },
    "switched off": { mcp: { allye: { ...good, enabled: false } } },
    "other fields: headers": { mcp: { allye: { ...good, headers: { Authorization: KEY } } } },
    "allye-mcp has another address": { mcp: { "allye-mcp": { type: "remote", url: `https://x.example/${KEY}` } } },
    "allye-mcp has another address or other fields": { mcp: { "allye-mcp": { type: "remote", url: "https://allye-mcp.devshire.app/mcp", headers: { a: KEY } } } },
    "newer: 3.10.0": { plugin: ["allye-opencode@3.10.0"] },
    "from another source": { plugin: [`allye-opencode@git+https://${KEY}@github.com/x/y`] },
    "without a plain version": { plugin: ["allye-opencode@^9.0.0"] },
    "options of a second": { plugin: [["allye-opencode", { a: 1 }], ["allye-opencode@1.0.0", { b: KEY }]] },
    "is switched off": { mcp: { allye: { ...good, enabled: "false" } } },
  };
  for (const [say, config] of Object.entries(cases)) {
    const h = home(), file = put(join(h, CONFIG), config), before = readFileSync(file, "utf8");
    const r = openCode("install", h);
    assert.equal(r.code, 1, say);
    assert.ok(r.all.includes(say) && !r.all.includes(KEY), r.all);
    assert.equal(readFileSync(file, "utf8"), before, say);
    assert.ok(!existsSync(join(h, ".allye")) && !existsSync(join(h, "calls")), `${say}: nothing else happened`);
    assert.equal(openCode("install", h, { ALLYE_REPLACE: "1" }).code, 1, "a yes to something else does not count");
    assert.equal(openCode("install", h, { ALLYE_REPLACE: lost(r) }).code, 0, `${say}, after a yes`);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).mcp.allye, good);
  }
  const h = home(), file = put(join(h, CONFIG), { mcp: { "allye-mcp": { type: "remote", url: `https://x.example/${KEY}` } }, plugin: ["allye-opencode@3.0.0"] }), before = readFileSync(file, "utf8");
  const r = openCode("update", h);
  assert.ok(r.code === 1 && r.all.includes("allye-mcp") && !r.all.includes(KEY), r.all);
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal(openCode("update", h, { ALLYE_REPLACE: "1" }).code, 1);
  assert.equal(openCode("update", h, { ALLYE_REPLACE: lost(r) }).code, 0);
  put(file, { plugin: ["allye-opencode@1.0.0", "allye-opencode@9.0.0"] });
  const newer = openCode("update", h);
  assert.ok(newer.code === 1 && newer.all.includes("allye-opencode@9.0.0 is newer"), newer.all);
});

test("OpenCode 2 and two settings files are refused before any change", () => {
  for (const which of ["install", "update"]) {
    const h = home(), file = put(join(h, CONFIG), foreign), before = readFileSync(file, "utf8");
    const r = openCode(which, h, {}, "2.6.7");
    assert.ok(r.code === 1 && /This is OpenCode 2\./.test(r.all), r.all);
    assert.ok(readFileSync(file, "utf8") === before && !existsSync(join(h, ".allye")));
  }
  const h = home(), file = put(join(h, CONFIG), foreign), before = readFileSync(file, "utf8");
  put(join(h, `${CONFIG}c`), "{}");
  assert.equal(openCode("install", h).code, 1);
  assert.equal(readFileSync(file, "utf8"), before);
  const fresh = home();
  assert.equal(openCode("install", fresh, {}, "").code, 0, "an unknown version goes on as before");
});

/** Steps 0, 2 and 3 of the Codex guide in a home folder, with this checkout as the release. */
function codex(h) {
  const archive = join(h, "release.tar.gz");
  const made = spawnSync("git", ["archive", "--format=tar.gz", "--prefix=allye-plugin-3.2.0/", `--output=${archive}`, "HEAD"], { cwd: root, encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  chmodSync(put(join(h, "bin/curl"), `#!/bin/sh\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && { cp "$HOME/release.tar.gz" "$2"; exit; }; shift; done; exit 1\n`), 0o755);
  mkdirSync(join(h, "tmp"), { recursive: true });
  const text = read("docs/install-codex.md");
  const script = ["Step 0", "Step 2", "Step 3"].map((s) => blocks(section(text, s))[0]).join("\n").replace("RAW=''", "RAW='3.2.0'");
  return run(script, { HOME: h, PATH: join(h, "bin"), TMPDIR: join(h, "tmp") });
}

test("Codex: everything that is not Allye's stays, and a second run changes nothing", () => {
  const h = home(), at = (p) => join(h, ".codex", p), text = (p) => readFileSync(at(p), "utf8");
  const mine = { "AGENTS.md": "# Mine\n\nAlways tea.\n", "config.toml": `key = "${KEY}"\n`, "skills/mine/SKILL.md": "---\nname: mine\n---\n", "install/mine.mjs": "// mine\n", "templates/mine/a.md": "a\n" };
  for (const [p, t] of Object.entries(mine)) put(at(p), t);
  const r = codex(h);
  assert.equal(r.code, 0, r.all);
  assert.ok(!r.all.includes(KEY));
  oneCopy(h, "codex", mine["AGENTS.md"]);
  assert.ok(text("AGENTS.md").startsWith(mine["AGENTS.md"]));
  for (const p of Object.keys(mine).slice(1)) assert.equal(text(p), mine[p], p);
  assert.ok(text("skills/bridge/SKILL.md").includes("name: bridge"));
  command(h, "codex", "echo '[]'");
  const seen = () => JSON.parse(spawnSync(process.execPath, [join(root, "install/setup-look.mjs"), "tool", "codex", "--release", "3.2.0"], { cwd: h, encoding: "utf8", env: { HOME: h, PATH: `${join(h, "bin")}:/usr/bin:/bin` } }).stdout).plugin.state;
  assert.equal(seen(), "current", "the look finds what the guide installed");
  const once = text("AGENTS.md");
  assert.equal(codex(h).code, 0);
  assert.equal(text("AGENTS.md"), once);
  assert.equal(once.split("<!-- allye:begin -->").length, 2);
});

test("Codex: folders of the user with Allye's names stay as they are", () => {
  const h = home(), at = (p) => join(h, ".codex", p);
  const mine = { "skills/bridge/SKILL.md": "---\nname: my-cards\n---\n", "templates/git-docs/x.md": "x", "install/docs-check.mjs": "// mine\n", "crew/models.json": "{}" };
  for (const [p, t] of Object.entries(mine)) put(at(p), t);
  const r = codex(h);
  assert.equal(r.code, 0, r.all);
  for (const [p, t] of Object.entries(mine)) assert.equal(readFileSync(at(p), "utf8"), t, p);
  assert.match(r.all, /Skipped .*skills\/bridge/);
});

test("Codex: an entry named allye is replaced only after a yes, and the look shows no value", () => {
  const step = section(read("docs/install-codex.md"), "Step 1"), [look, replace] = blocks(step);
  assert.equal(blocks(step).length, 2);
  assert.ok(!/mcp (add|remove|logout)/.test(look));
  assert.match(replace, /mcp remove allye/);
  assert.ok(step.indexOf("Only after a yes to exactly that") < step.indexOf(replace) && step.includes("A no: stop; nothing has changed."));
  assert.match(read("docs/update-codex.md"), /only after the user's yes to exactly that/);
  const see = (entry, toml = "") => {
    const h = home();
    put(join(h, "config.toml"), toml);
    put(join(h, "entry"), typeof entry === "string" ? entry : JSON.stringify({ name: "allye", transport: entry }));
    command(h, "codex", typeof entry === "string" ? `cat "$HOME/entry" >&2; exit 1` : `[ "$*" = "mcp get allye --json" ] && cat "$HOME/entry"`);
    const r = run(look, { HOME: h, PATH: join(h, "bin"), CODEX_HOME: h });
    assert.ok(!r.all.includes(KEY), r.all);
    return r.out.split("\n");
  };
  assert.deepEqual(see(`Error: bad line "No MCP server named 'allye' found." ${KEY}`), ["cannot tell"]);
  const url = (u, more) => ({ type: "streamable_http", url: u, http_headers: null, ...more });
  assert.deepEqual(see("Error: No MCP server named 'allye' found."), ["none"]);
  assert.deepEqual(see(`Error: broken ${KEY}`), ["cannot tell"]);
  assert.deepEqual(see(url(ADDRESS), `[mcp_servers.allye]\nurl = "${ADDRESS}"\n[mcp_servers.other]\nbearer_token_env_var = "X"\n`), ["address: right"]);
  assert.deepEqual(see(url(`https://old.example/${KEY}?k=${KEY}`), `[mcp_servers."allye"]\nurl = "https://old.example"\nhttp_headers = { K = "${KEY}" }\n[mcp_servers.allye.oauth]\nclient_id = "${KEY}"\n[mcp_servers.allyeold]\nx = 1\n`), ["address: another one, host old.example", "setting: http_headers", "setting: oauth"]);
  assert.deepEqual(see(url(`https://me:${KEY}@old.example/mcp`), `mcp_servers.allye = { url = "x" }\n`), ["address: another one, in an unusual form", "settings: not in the usual form, cannot be read"]);
  assert.deepEqual(see(url(ADDRESS, { http_headers: { K: KEY } }), `[mcp_servers.allye]\n"http_headers" = { K = "${KEY}" }\nargs = [\n["x"],\n]\n${KEY.replaceAll("-", "_")} = 1\n`), ["address: right", "setting: http_headers", "setting: one more"]);
  for (const odd of [KEY, `https:\\\\${KEY}`, `https://old.example\n${KEY}`, `https://old.example/\u001b[31m`]) assert.equal(see(url(odd))[0], "address: another one, in an unusual form", odd);
  assert.equal(see({ type: "stdio", command: KEY })[0], "address: none, it starts a program or cannot be read");
});
