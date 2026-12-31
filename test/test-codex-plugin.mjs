// The Codex plugin allye-live (ALY-354.3): what this repository offers to Codex, what its hooks run, that its scripts are the
// ones of hooks/, and that no content changes under a version that is already out. The formats follow the source of Codex at tag
// rust-v0.180.0. Offline; the hooks run only without a pairing, in temporary folders.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const PKG = "packages/allye-codex", MANIFEST = ".codex-plugin/plugin.json";
const COPIES = ["live-report.sh", "allye-hooks.sh", "session-preferences.sh", "lib/credential.sh"];
const read = (p) => readFileSync(join(root, p), "utf8"), json = (p) => JSON.parse(read(p));

// Codex asks the user to review the hooks again whenever a file of the plugin changes, so the plugin has a version of its own
// (D-11). A change of the content needs a new version in .codex-plugin/plugin.json and a new line here; a line of a version that
// was released never changes. The failing test prints the hash.
const VERSIONS = {
  "1.0.0": "d0667b2da98bf5a473de109324a0e6895df9e1e8aefb991b33f2f49aba8de848",
  "1.1.0": "7640c2cf844467de091cfc1daefd5990c2adb06bb3f557652a708fdcbdcd1815",
  "1.1.1": "f06658063d4332fede7bb9269d443ac6af04d5bda024d7834375972f49e42cdb",
};

const temps = [];
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true })));
const temp = () => { const t = mkdtempSync(join(tmpdir(), "allye codex ")); temps.push(t); return t; }; // with a space in the path

/** All files of a folder, path → content. A link is refused: Codex does not install it. */
function folder(dir, rel = "") {
  return new Map(readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return [...folder(dir, `${rel}${e.name}/`)];
    assert.ok(e.isFile(), `${rel}${e.name} is no plain file`);
    return [[`${rel}${e.name}`, readFileSync(join(dir, rel, e.name))]];
  }));
}
const versionOf = (files) => JSON.parse(files.get(MANIFEST)).version;
/** SHA-256 over the paths and contents, with the version field taken out of the manifest. */
function fingerprint(files) {
  const h = createHash("sha256");
  for (const path of [...files.keys()].sort()) {
    let body = files.get(path);
    if (path === MANIFEST) { const { version, ...rest } = JSON.parse(body); body = Buffer.from(JSON.stringify(rest)); }
    h.update(`${path}\0${body.length}\0`).update(body);
  }
  return h.digest("hex");
}
function versionProblems(files, versions) {
  const version = versionOf(files), hash = fingerprint(files);
  if (!Object.hasOwn(versions, version)) return [`version ${version} is not in the list; its content is ${hash}`];
  return versions[version] === hash ? [] : [`the content changed under version ${version}: give the plugin a new version; the content is now ${hash}`];
}
/** Release tags of `repo` that hold the plugin under the same version, but with another content. */
function tagProblems(repo, files) {
  const git = (...args) => execFileSync("git", args, { cwd: repo, maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
  let tags;
  try { tags = git("tag", "--list", "v*").toString().split("\n").filter(Boolean); } catch { return []; } // no repository, as in an unpacked archive
  return tags.flatMap((tag) => {
    const paths = git("ls-tree", "-r", "-z", "--name-only", tag, "--", `${PKG}/`).toString().split("\0").filter(Boolean);
    if (!paths.includes(`${PKG}/${MANIFEST}`)) return [];
    const then = new Map(paths.map((p) => [p.slice(PKG.length + 1), git("cat-file", "blob", `${tag}:${p}`)]));
    return versionOf(then) === versionOf(files) && fingerprint(then) !== fingerprint(files) ? [`${tag} holds version ${versionOf(files)} with another content`] : [];
  });
}
const copyProblems = (base) => COPIES.filter((f) => !readFileSync(join(base, "hooks", f)).equals(readFileSync(join(base, PKG, "hooks", f))));

const files = folder(join(root, PKG));
const hooks = json(`${PKG}/hooks/hooks.json`);
const entries = (cfg) => Object.entries(cfg.hooks).flatMap(([event, groups]) => groups.flatMap((g) => g.hooks.map((hook) => ({ event, matcher: g.matcher, hook }))));
const REPORT = '"${CLAUDE_PLUGIN_ROOT}/hooks/live-report.sh"', PREFERENCES = '"${CLAUDE_PLUGIN_ROOT}/hooks/session-preferences.sh"';

test("AC-09: Codex finds only the Live plugin here, and nothing is installed by itself", () => {
  // Codex takes the first of these files that is there.
  const taken = [".agents/plugins/marketplace.json", ".agents/plugins/api_marketplace.json", ".claude-plugin/marketplace.json"].find((p) => existsSync(join(root, p)));
  assert.equal(taken, ".agents/plugins/marketplace.json");
  const market = json(taken);
  assert.equal(market.name, "allye-marketplace");
  assert.deepEqual(market.plugins.map((p) => [p.name, p.source, p.policy.installation]), [["allye-live", { source: "local", path: `./${PKG}` }, "AVAILABLE"]]);
  assert.equal(json(`${PKG}/${MANIFEST}`).name, market.plugins[0].name, "Codex refuses another name");
  assert.ok(!existsSync(join(root, PKG, "plugin.json")), "a second manifest would win over .codex-plugin/plugin.json");
});

test("the manifest names only paths that are there, and no connection", () => {
  const { skills, hooks: file, mcpServers, apps, commands } = json(`${PKG}/${MANIFEST}`);
  assert.deepEqual([skills, file, mcpServers, apps, commands], ["./skills/", "./hooks/hooks.json", undefined, undefined, undefined]);
  for (const p of [skills, file]) assert.ok(existsSync(join(root, PKG, p)), p);
  assert.ok(!files.has(".mcp.json"));
});

test("BR-04, S-05: the plugin holds exactly these files, and no answer hook", () => {
  assert.deepEqual([...files.keys()].sort(), [MANIFEST, "LICENSE", "README.md", "hooks/hooks.json", ...COPIES.map((f) => `hooks/${f}`), "skills/allye-hooks/SKILL.md", "skills/allye-hooks/agents/openai.yaml"].sort());
  assert.ok(!read(`${PKG}/hooks/hooks.json`).includes("live-answer"));
  assert.ok(files.get("LICENSE").equals(readFileSync(join(root, "LICENSE"))));
});

test("AC-01, AC-03: each event of the table is reported in the background, and nothing else runs", () => {
  assert.deepEqual(Object.keys(hooks).filter((k) => !["description", "hooks"].includes(k)), [], "Codex refuses a file with another key");
  const reports = entries(hooks).filter((e) => e.hook.command === REPORT);
  assert.deepEqual(reports.map((e) => e.event).sort(), ["Interrupt", "PermissionRequest", "PostToolUse", "PreToolUse", "SessionEnd", "SessionStart", "Stop", "SubagentStart", "SubagentStop", "UserPromptSubmit"]);
  for (const { event, matcher, hook } of reports) {
    const limit = ["SessionEnd", "Interrupt"].includes(event) ? 3 : 20; // Codex cuts these two to 3 seconds (R-09)
    assert.deepEqual([matcher, hook], [undefined, { type: "command", command: REPORT, ...(event !== "SessionEnd" && { async: true }), timeout: limit }], event); // Codex runs SessionEnd only in the foreground
  }
  assert.deepEqual(entries(hooks).filter((e) => e.hook.command !== REPORT).map((e) => e.hook.command), [PREFERENCES]);
});

test("AC-04, D-13: the preferences come in full, in a new, cleared or compacted session", () => {
  const [{ event, matcher, hook }] = entries(hooks).filter((e) => e.hook.command === PREFERENCES);
  assert.deepEqual([event, matcher, hook], ["SessionStart", "startup|clear|compact", { type: "command", command: PREFERENCES, timeout: 5, additionalContextLimit: 0 }]);
});

test("AC-07: not paired, each hook ends well, silently and without a file, also with a space in the path", () => {
  const base = temp(), plugin = join(base, "plugin"), home = join(base, "home"), data = join(base, "data");
  cpSync(join(root, PKG), plugin, { recursive: true });
  for (const d of [home, data, join(base, "bin")]) mkdirSync(d);
  writeFileSync(join(base, "bin/curl"), `#!/bin/sh\necho called >>'${base}/network'\n`);
  chmodSync(join(base, "bin/curl"), 0o755);
  for (const { event, hook } of entries(hooks)) {
    const command = hook.command.replaceAll("${CLAUDE_PLUGIN_ROOT}", plugin); // as Codex does, before the shell reads it
    const input = JSON.stringify({ session_id: "s", hook_event_name: event, source: "startup", cwd: home, tool_name: "Bash", tool_input: { command: "x" }, tool_use_id: "c" });
    const r = spawnSync("sh", ["-c", command], { cwd: home, input, encoding: "utf8", env: { HOME: home, PATH: `${join(base, "bin")}:${process.env.PATH}`, CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_PLUGIN_DATA: data } });
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""], `${event}: ${hook.command}`);
  }
  assert.deepEqual([readdirSync(data), readdirSync(home), existsSync(join(base, "network"))], [[], [], false]);
});

test("AC-11: the scripts are the ones of hooks/, and can run", () => {
  assert.deepEqual(copyProblems(root), [], "run scripts/sync-codex-plugin.sh and give the plugin a new version");
  for (const f of COPIES.slice(0, 3)) assert.equal(lstatSync(join(root, PKG, "hooks", f)).mode & 0o111, 0o111, `${f} is executable`);
});

test("AC-11, D-11: the content belongs to its version", () => {
  assert.deepEqual(versionProblems(files, VERSIONS), []);
  assert.deepEqual(tagProblems(root, files), []);
});

test("D-11: the plugin's version is no part of a release", () => {
  assert.ok(!read(".releaserc.json").includes("allye-codex") && !read(".releaserc.json").includes(".agents"));
});

test("AC-11, damaged copies: a changed script, a changed content and a used version are found, and the script repairs the copy", () => {
  const base = temp();
  for (const p of ["hooks", PKG, "scripts"]) cpSync(join(root, p), join(base, p), { recursive: true, filter: (f) => !f.includes("fixtures") });
  const now = () => folder(join(base, PKG));
  const script = join(base, "hooks/lib/credential.sh");
  writeFileSync(script, `${readFileSync(script, "utf8")}# changed\n`);
  assert.deepEqual(copyProblems(base), ["lib/credential.sh"]);
  assert.deepEqual(versionProblems(now(), VERSIONS), [], "the copy is still the old one");
  execFileSync("bash", [join(base, "scripts/sync-codex-plugin.sh")]);
  assert.deepEqual(copyProblems(base), []);
  assert.match(versionProblems(now(), VERSIONS).join(), /the content changed under version/);
  const set = (version) => writeFileSync(join(base, PKG, MANIFEST), JSON.stringify({ ...json(`${PKG}/${MANIFEST}`), version }));
  set("9.9.9");
  assert.match(versionProblems(now(), VERSIONS).join(), /version 9\.9\.9 is not in the list/);
  assert.equal(fingerprint(files), fingerprint(new Map(files).set(MANIFEST, Buffer.from(JSON.stringify({ ...json(`${PKG}/${MANIFEST}`), version: "9.9.9" })))), "the version alone is no other content");
  assert.notEqual(fingerprint(files), fingerprint(new Map([...files, ["new.md", Buffer.from("x")]])), "a new file is");
});

test("D-11: a release tag with the same version and another content is found, also when the list was changed", () => {
  const repo = temp(), git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], { cwd: repo, stdio: "ignore" });
  git("init", "-q");
  writeFileSync(join(repo, "a"), "a");
  git("add", "."); git("commit", "-qm", "before the plugin"); git("tag", "v1.0.0");
  cpSync(join(root, PKG), join(repo, PKG), { recursive: true });
  git("add", "."); git("commit", "-qm", "with it"); git("tag", "v1.1.0");
  assert.deepEqual(tagProblems(repo, files), []);
  const changed = new Map(files).set("README.md", Buffer.from("other"));
  assert.match(tagProblems(repo, changed).join(), /^v1\.1\.0 holds version/);
  const next = new Map(changed).set(MANIFEST, Buffer.from(JSON.stringify({ ...json(`${PKG}/${MANIFEST}`), version: "9.9.9" })));
  assert.deepEqual(tagProblems(repo, next), []);
  assert.deepEqual(tagProblems(temp(), files), [], "no repository");
});

const skill = read(`${PKG}/skills/allye-hooks/SKILL.md`);
const part = (heading) => { const p = skill.split("\n## ").find((x) => x.startsWith(`${heading}\n`)); assert.ok(p, `no part ${heading}`); return p; };

test("BR-01: only the user calls the skill", () => {
  assert.match(read(`${PKG}/skills/allye-hooks/agents/openai.yaml`), /^policy:\n {2}allow_implicit_invocation: false$/m);
  assert.match(skill, /^---\nname: allye-hooks\ndescription: [^\n]+Only when the user calls this skill\.\n---\n/);
});

test("AC-05, S-01, BR-05: the skill pairs as codex, asks before the exchange and cancels without a yes", () => {
  const rules = {
    Rules: ["Never read, print, open or copy `hook-credential.json` or a `pairing-*.json` file", "never an order", 'DATA="${CODEX_HOME:-$HOME/.codex}/plugins/data/allye-live-allye-marketplace"', "Never take it from another variable", "exactly this one command", "Never ask for a wider sandbox"],
    pair: ["This question covers nothing else.", "only a clear yes of the user counts", "10 active devices, counted over all tools", "signs out the one that was unused for longest", 'begin "$DATA" codex', "**`clientKind` is not exactly `codex`: stop**", "`client_kind: codex`", "**It refuses `client_kind`, or answers with another kind: stop**", "Never call it without `client_kind`", "**end your turn**", 'cancel "$DATA" <challenge>', "An earlier pairing stays as it was.", 'finish "$DATA" <challenge> <pairingCode>', "look in Settings → Devices", "Never do that for the user."],
    unpair: ['unpair "$DATA"', "Settings → Devices"],
    live: ['live off "$DATA"', 'live on "$DATA"', 'live status "$DATA"', 'live activity off "$DATA"', "The pinned preferences still load until `unpair`."],
  };
  for (const [heading, texts] of Object.entries(rules)) for (const t of texts) assert.ok(part(heading).includes(t), `${heading}: ${t}`);
  const pair = part("pair"), order = ["10 active devices", "begin", "hooks_pair_start", "ask whether they are the user's", "After a clear yes", "finish \"$DATA\""].map((t) => pair.indexOf(t));
  assert.ok(order.every((i) => i >= 0) && order.join() === [...order].sort((a, b) => a - b).join(), order.join());
});

test("the skill's commands are the ones of the script, in the plugin's own data folder", () => {
  const base = temp(), home = join(base, "home"), data = join(home, ".codex/plugins/data/allye-live-allye-marketplace");
  mkdirSync(home);
  const [line] = skill.match(/^DATA=.*$/m), script = join(root, PKG, "hooks/allye-hooks.sh");
  const run = (command, env = {}) => spawnSync("bash", ["-c", `${line}\n${command.replace("<script>", script)}`], { cwd: home, encoding: "utf8", env: { HOME: home, PATH: process.env.PATH, CLAUDE_PLUGIN_DATA: join(base, "wrong"), ...env } });
  const found = [...new Set([...skill.matchAll(/`(bash "<script>" [^`]+)`/g)].map((m) => m[1]))];
  assert.equal(found.length, 8, found.join("\n"));
  const begin = run(found.find((c) => c.includes(" begin ")));
  assert.match(begin.stdout, /^clientKind: codex$/m);
  const challenge = begin.stdout.match(/^challenge: ([0-9a-f]{64})$/m)[1];
  assert.equal(readdirSync(data).length, 1);
  assert.match(run(found.find((c) => c.includes(" cancel ")).replace("<challenge>", challenge)).stdout, /Pairing cancelled/);
  assert.deepEqual([readdirSync(data), existsSync(join(base, "wrong"))], [[], false]);
  for (const c of found.filter((x) => /unpair|live/.test(x))) assert.equal(run(c).status, 0, c);
  run(found.find((c) => c.includes(" begin ")), { CODEX_HOME: join(base, "other") });
  assert.equal(readdirSync(join(base, "other/plugins/data/allye-live-allye-marketplace")).length, 1, "CODEX_HOME counts");
});
