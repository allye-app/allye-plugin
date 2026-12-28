// install/setup.mjs: the exact parts of the project setup (ALY-327 [BR-01] [BR-03] [AC-02] [AC-06] [AC-07] [AC-13]
// [D-03] [D-15]). Offline; real temporary git repositories and folders. All names and ids are invented.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const SCRIPT = join(root, "install/setup.mjs");
const run = (...args) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
  assert.equal(r.stderr, "");
  return { exit: r.status, out: r.stdout, ...JSON.parse(r.stdout) };
};
const temp = (t) => { const d = realpathSync(mkdtempSync(join(tmpdir(), "allye setup-"))); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const put = (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value)); return file; };
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" }, stdio: ["ignore", "pipe", "pipe"] });
const A = "a".repeat(40), B = "b".repeat(40), H = "1".repeat(64), H2 = "2".repeat(64);

// --- record ----------------------------------------------------------------------

function record(t) {
  const dir = temp(t), file = join(dir, "allye-setup.json");
  const op = (name, ...args) => run("record", name, "--file", file, ...args);
  const init = op("init", "--release-version", "3.1.0", "--commit", A, "--package", H);
  const live = (items) => put(join(dir, "live.json"), { items });
  return { dir, file, op, init, live, next: () => run("next", "--file", file) };
}

test("record: init once, private file, setup id; a second init keeps the first", (t) => {
  const r = record(t);
  assert.equal(r.init.exit, 0);
  assert.match(r.init.setupId, /^[0-9a-f]{32}$/);
  assert.equal(statSync(r.file).mode & 0o077, 0);
  const again = r.op("init", "--release-version", "3.1.0", "--commit", A, "--package", H);
  assert.deepEqual([again.exit, again.reasons[0].reason], [1, "exists"]);
  assert.equal(r.op("show").record.setupId, r.init.setupId);
});

test("record: intent before, id after; the steps continue at the first missing one", (t) => {
  const r = record(t);
  assert.equal(r.next().step, "choose-projects");
  assert.equal(r.op("project", "--key", "SHOP", "--provider", "claude", "--model", "claude-sonnet-5-6", "--effort", "medium", "--folder", "/srv/shop").exit, 0);
  const seen = [];
  const go = (want) => { const n = r.next(); seen.push(n.step); assert.deepEqual([n.step, n.type, n.project], want); };
  go(["create", "skill", undefined]);
  assert.equal(r.op("done", "--type", "skill", "--id", "s1").reasons[0].reason, "no-intent", "nothing is done without an intent");
  r.op("intent", "--type", "skill", "--name", "allye-commander");
  go(["look", "skill", undefined]); // a crash here: read the live list before a second creation
  r.op("done", "--type", "skill", "--id", "s1");
  go(["create", "section", undefined]);
  r.op("intent", "--type", "section", "--name", "Allye"); r.op("done", "--type", "section", "--id", "f1");
  go(["create", "commander", "SHOP"]);
  const c = r.op("intent", "--type", "commander", "--project", "SHOP", "--name", "Commander SHOP");
  assert.equal(c.marker, `allye-setup:SHOP:${r.init.setupId}`);
  r.op("done", "--type", "commander", "--project", "SHOP", "--id", "agent-1");
  for (const step of ["skill", "section", "instructions", "checked"]) { go([step, "commander", "SHOP"]); assert.equal(r.op("step", "--project", "SHOP", "--step", step).exit, 0); }
  assert.deepEqual([r.next().step, r.next().exit], ["none", 0]);
  r.op("project", "--key", "BLOG");
  go(["create", "commander", "BLOG"]);
});

test("record: one Commander per project and no second item of a kind", (t) => {
  const r = record(t);
  assert.equal(r.op("intent", "--type", "commander", "--project", "SHOP", "--name", "x").reasons[0].reason, "no-project");
  r.op("project", "--key", "SHOP");
  r.op("intent", "--type", "commander", "--project", "SHOP", "--name", "Commander SHOP");
  const twice = r.op("intent", "--type", "commander", "--project", "SHOP", "--name", "Commander SHOP 2");
  assert.deepEqual([twice.exit, twice.reasons[0].reason], [1, "exists"]);
  r.op("done", "--type", "commander", "--project", "SHOP", "--id", "agent-1");
  assert.equal(r.op("done", "--type", "commander", "--project", "SHOP", "--id", "agent-2").reasons[0].reason, "other-id");
  assert.equal(r.op("show").record.items.length, 1);
});

test("record: steps have an order, and forget takes only the entry that is named with its id", (t) => {
  const r = record(t);
  r.op("project", "--key", "SHOP");
  r.op("intent", "--type", "commander", "--project", "SHOP", "--name", "C");
  assert.equal(r.op("step", "--project", "SHOP", "--step", "skill").reasons[0].reason, "not-created");
  r.op("done", "--type", "commander", "--project", "SHOP", "--id", "agent-1");
  assert.equal(r.op("step", "--project", "SHOP", "--step", "checked").reasons[0].reason, "earlier-step-missing");
  assert.equal(r.op("forget", "--type", "commander", "--project", "SHOP").reasons[0].reason, "other-id");
  assert.equal(r.op("forget", "--type", "commander", "--project", "SHOP", "--id", "agent-1").exit, 0);
  assert.deepEqual(r.op("show").record.items, []);
});

test("record: a release moves forward only, one commit per version, and asks for the update steps", (t) => {
  const r = record(t);
  r.op("project", "--key", "SHOP");
  r.op("intent", "--type", "skill", "--name", "allye-commander"); r.op("done", "--type", "skill", "--id", "s1");
  r.op("intent", "--type", "section", "--name", "Allye"); r.op("done", "--type", "section", "--id", "f1");
  r.op("intent", "--type", "commander", "--project", "SHOP", "--name", "C"); r.op("done", "--type", "commander", "--project", "SHOP", "--id", "a1");
  for (const s of ["skill", "section", "instructions", "checked"]) r.op("step", "--project", "SHOP", "--step", s);
  const to = (v, commit, hash) => r.op("release", "--release-version", v, "--commit", commit, "--package", hash);
  assert.equal(to("3.1.0", B, H).reasons[0].reason, "other-commit");
  assert.equal(to("3.1.0", A, H2).reasons[0].reason, "other-package");
  assert.equal(to("3.0.9", B, H2).reasons[0].reason, "older");
  assert.deepEqual([to("3.1.0", A, H).same, r.next().step], [true, "none"]);
  assert.equal(to("3.10.0", B, H2).exit, 0, "3.10 is newer than 3.1");
  assert.deepEqual([r.next().step, r.next().type, r.next().id], ["update", "skill", "s1"]);
  r.op("done", "--type", "skill", "--id", "s1");
  assert.deepEqual([r.next().step, r.next().project], ["skill", "SHOP"]);
  r.op("step", "--project", "SHOP", "--step", "skill");
  assert.equal(r.next().step, "instructions", "the section stays as it is");
});

test("record: the whole update route ends, with its steps per Commander", (t) => {
  const r = record(t), seen = [];
  for (const [type, name, id] of [["skill", "allye-commander", "s1"], ["section", "Allye", "f1"]]) { r.op("intent", "--type", type, "--name", name); r.op("done", "--type", type, "--id", id); }
  for (const [key, id] of [["SHOP", "a1"], ["BLOG", "a2"]]) {
    r.op("project", "--key", key); r.op("intent", "--type", "commander", "--project", key, "--name", key); r.op("done", "--type", "commander", "--project", key, "--id", id);
    for (const s of ["skill", "section", "instructions", "checked"]) r.op("step", "--project", key, "--step", s);
  }
  assert.equal(r.op("release", "--release-version", "3.2.0", "--commit", B, "--package", H2).exit, 0);
  for (let n = r.next(); n.step !== "none" && seen.length < 20; n = r.next()) {
    seen.push(`${n.step} ${n.project ?? n.type}`);
    if (n.step === "update") r.op("done", "--type", "skill", "--id", n.id); else r.op("step", "--project", n.project, "--step", n.step);
  }
  assert.deepEqual(seen, ["update skill", "skill SHOP", "instructions SHOP", "checked SHOP", "skill BLOG", "instructions BLOG", "checked BLOG"]);
});

test("record: check takes every live id that OpenBot can give, such as a connection name with spaces", (t) => {
  const r = record(t);
  const live = (id) => r.op("check", "--live", r.live([{ type: "connection", id, name: "x" }])).exit;
  assert.deepEqual([live("My Mail server"), live("@scope/skill"), live(""), live(7)], [0, 0, 2, 2]);
});

test("record: an unclear intent is taken with the id only by an explicit done", (t) => {
  const r = record(t);
  r.op("project", "--key", "SHOP");
  const { marker } = r.op("intent", "--type", "commander", "--project", "SHOP", "--name", "C"), live = r.live([{ type: "commander", id: "a1", name: "C", description: marker }]);
  assert.deepEqual(r.op("check", "--live", live).items[0].found, ["a1"]);
  r.op("done", "--type", "commander", "--project", "SHOP", "--id", "a1");
  assert.equal(r.op("check", "--live", live).items[0].result, "matches");
});

test("record: check compares id, name and marker with the live list", (t) => {
  const r = record(t);
  r.op("project", "--key", "SHOP"); r.op("project", "--key", "BLOG");
  r.op("intent", "--type", "section", "--name", "Allye"); r.op("done", "--type", "section", "--id", "f1");
  const { marker } = r.op("intent", "--type", "commander", "--project", "SHOP", "--name", "Commander SHOP");
  r.op("done", "--type", "commander", "--project", "SHOP", "--id", "a1");
  const f = { type: "section", id: "f1", name: "Allye" }, c = { type: "commander", id: "a1", name: "Commander SHOP", description: `${marker} Leads SHOP.` };
  const check = (...items) => r.op("check", "--live", r.live(items));
  const results = (x) => x.items.map((i) => i.result);
  const good = check(f, c, { type: "commander", id: "old", name: "Old bot", description: "mine" });
  assert.deepEqual([good.exit, results(good), good.unrecorded], [0, ["matches", "matches"], []]);
  assert.deepEqual(results(check(f)), ["matches", "missing"]);
  const renamed = check(f, { ...c, name: "Renamed" });
  assert.deepEqual([renamed.exit, results(renamed), renamed.items[1].fields], [1, ["matches", "mismatch"], ["name"]]);
  assert.deepEqual(check(f, { ...c, description: "no marker" }).items[1].fields, ["marker"]);
  assert.deepEqual(check(f, { ...c, description: marker.replace("SHOP", "BLOG") }).items[1].fields, ["marker"]);
  assert.deepEqual(check({ ...f, type: "skill" }, c).items[0].result, "missing", "the same id of another type is another item");
  const other = check(f, c, { type: "commander", id: "a9", name: "Twin", description: marker });
  assert.deepEqual([other.exit, other.unrecorded], [1, [{ id: "a9", name: "Twin", marker }]]);
  // An intent without an id: what is there is shown, not taken.
  const blog = r.op("intent", "--type", "commander", "--project", "BLOG", "--name", "Commander BLOG");
  assert.deepEqual(check(f, c).items[2], { type: "commander", project: "BLOG", name: "Commander BLOG", id: null, result: "not-created" });
  const unclear = check(f, c, { type: "commander", id: "a2", name: "Commander BLOG", description: blog.marker });
  assert.deepEqual([unclear.exit, unclear.items[2].result, unclear.items[2].found], [1, "unclear", ["a2"]]);
  assert.equal(r.op("show").record.items[2].id, null);
});

test("record: refuses links, unknown fields, private text and a broken file, and changes nothing", (t) => {
  const r = record(t);
  const before = readFileSync(r.file, "utf8"), good = JSON.parse(before);
  const PRIVATE = ["ann@example.com", "https://ann:pw@example.com/x", "ghp_" + "x".repeat(36), "line\nbreak", "x".repeat(81)];
  for (const name of PRIVATE) {
    const x = r.op("intent", "--type", "section", "--name", name);
    assert.equal(x.exit, 2, name);
    assert.ok(!x.out.includes("example.com") && !x.out.includes("ghp_"), "the text is not repeated");
  }
  assert.equal(readFileSync(r.file, "utf8"), before);
  for (const bad of [{ ...good, user: "x" }, { ...good, version: 2 }, { ...good, items: [{ type: "memory", id: "1", name: "x", project: null, marker: null, state: "done" }] }, { ...good, setupId: "x" }, [], "{"]) {
    put(r.file, bad);
    const x = r.op("show");
    assert.deepEqual([x.exit, x.reasons[0].reason], [1, "unreadable-record"]);
    assert.equal(r.op("project", "--key", "SHOP").exit, 1);
    assert.equal(readFileSync(r.file, "utf8"), typeof bad === "string" ? bad : JSON.stringify(bad));
  }
  const real = put(join(r.dir, "real.json"), good), link = join(r.dir, "link.json");
  symlinkSync(real, link);
  assert.equal(run("record", "show", "--file", link).exit, 2);
  assert.equal(run("record", "init", "--file", join(r.dir, "x.json"), "--release-version", "main", "--commit", A, "--package", H).exit, 2);
  assert.equal(run("record", "show", "--file", join(r.dir, "none.json")).reasons[0].reason, "no-record");
});

test("record: a leftover lock is reported and removed only with the flag", (t) => {
  const r = record(t);
  put(`${r.file}.lock`, { pid: 1, since: "2020-01-01T00:00:00.000Z" });
  assert.equal(r.op("project", "--key", "SHOP").reasons[0].reason, "locked");
  assert.equal(r.op("unlock").exit, 1);
  assert.equal(r.op("unlock", "--user-said-yes").exit, 0);
  assert.equal(r.op("project", "--key", "SHOP").exit, 0);
});

// --- addresses, folders, fresh clones ----------------------------------------------------

const address = (t, list, ...more) => run("address", "--in", put(join(temp(t), "in.json"), list), ...more);

test("address: https and SSH forms give host, owner, repository, a clean address and a safe folder", (t) => {
  const r = address(t, ["https://github.com/Acme/Web-Shop.git", "git@github.com:acme/shop.git", "ssh://git@git.shop.internal:2222/team/sub/shop/", "https://github.com/acme/.github", "https://github.com/acme/a_b.C"]);
  assert.equal(r.exit, 0);
  assert.deepEqual(r.addresses.map((a) => [a.host, a.owner, a.repository, a.address, a.folder]), [
    ["github.com", "Acme", "Web-Shop", "https://github.com/Acme/Web-Shop.git", "web-shop"],
    ["github.com", "acme", "shop", "git@github.com:acme/shop.git", "shop"],
    ["git.shop.internal:2222", "team/sub", "shop", "ssh://git@git.shop.internal:2222/team/sub/shop", "shop"],
    ["github.com", "acme", ".github", "https://github.com/acme/.github", "github"],
    ["github.com", "acme", "a_b.C", "https://github.com/acme/a_b.C", "a_b.c"],
  ]);
  for (const a of r.addresses) assert.match(a.folder, /^[a-z0-9_][a-z0-9._-]*$/);
});

for (const [name, url] of [
  ["a password", "https://ann:hunter2@github.com/acme/shop"], ["a token as user", "https://ghp_hunter2@github.com/acme/shop"], ["an SSH password", "ssh://git:hunter2@github.com/acme/shop"],
  ["a token in the query", "https://github.com/acme/shop?token=hunter2"], ["a fragment", "https://github.com/acme/shop#hunter2"],
  ["a leading dash", "--upload-pack=hunter2"], ["a host with a leading dash", "ssh://-oProxyCommand=hunter2/acme/shop"], ["a path with a leading dash", "git@github.com:-hunter2/shop"], ["a user with a leading dash", "-hunter2@github.com:acme/shop"],
  ["a token as owner", "https://github.com/ghp_hunter2hunter2/shop"], ["a token as repository", "git@github.com:acme/glpat-hunter2hunter2"], ["a long key as a part", `https://github.com/${"ab12".repeat(10)}/hunter2`],
  ["a line end", "https://github.com/acme/shop\n"], ["a hidden character", "https://github.com/acme/sh\u202eop"], ["a space", " https://github.com/acme/shop"],
  ["http", "http://github.com/acme/shop"], ["git", "git://github.com/acme/shop"], ["ext", "ext::sh -c hunter2"], ["a file", "file:///srv/hunter2"], ["a local path", "/srv/hunter2/shop"],
  ["a parent path", "https://github.com/acme/../shop"], ["no owner", "https://github.com/shop"], ["an encoded path", "https://github.com/acme/%2e%2e"], ["no text", 7], ["an example address", "https://github.example.com/hunter2/shop"], ["the bare example domain", "git@example.org:hunter2/shop.git"], ["a reserved ending", "https://git.shop.invalid/hunter2/shop"],
]) test(`address: refuses ${name} and does not repeat it`, (t) => {
  const r = address(t, [url]);
  assert.equal(r.exit, 1);
  assert.equal(r.addresses[0].refused.length > 0, true);
  assert.doesNotMatch(r.out, /hunter2/);
});

test("address: a name that only looks like an example is accepted", (t) => {
  assert.equal(address(t, ["https://example.dev/acme/shop", "https://myexample.com/acme/shop", "https://github.com/example/test"]).exit, 0);
});

test("address: --into may be missing when its parent is a real folder", (t) => {
  const dir = temp(t), r = address(t, ["https://github.com/acme/shop.git"], "--into", join(dir, "Projects"));
  assert.equal(r.addresses[0].target, join(dir, "Projects", "shop"));
  assert.equal(address(t, ["https://github.com/acme/shop.git"], "--into", join(dir, "a", "b")).exit, 2);
  symlinkSync(join(dir, "gone"), join(dir, "link"));
  assert.equal(address(t, ["https://github.com/acme/shop.git"], "--into", join(dir, "link")).exit, 2);
  assert.equal(address(t, ["https://github.com/acme/shop.git"], "--into", "Projects").exit, 2);
});

test("address: --into gives a new folder and the exact clone command, and refuses a folder that exists", (t) => {
  const dir = temp(t);
  const r = address(t, ["https://github.com/acme/shop.git"], "--into", dir), c = r.addresses[0].clone;
  assert.equal(r.addresses[0].target, join(dir, "shop"));
  assert.deepEqual(c.slice(c.indexOf("--")), ["--", "https://github.com/acme/shop.git", join(dir, "shop")]);
  for (const x of ["--no-recurse-submodules", "--template=", "core.hooksPath=/dev/null", "protocol.allow=never", "protocol.https.allow=always"]) assert.ok(c.includes(x), x);
  mkdirSync(join(dir, "shop"));
  const taken = address(t, ["https://github.com/acme/shop.git"], "--into", dir);
  assert.deepEqual([taken.exit, taken.addresses[0].taken, taken.addresses[0].clone], [1, true, undefined]);
});

test("address: a plain name that only starts like a key is fine", (t) => {
  assert.equal(address(t, ["https://github.com/acme/sk-learn-examples", "https://github.com/acme/ghp_x"]).exit, 0);
});

test("match: a token in a part of a local or an Allye address is never printed", (t) => {
  const f = join(temp(t), "one"), url = "https://github.com/ghp_hunter2hunter2/shop"; mkdirSync(f); git(f, "init", "-q"); git(f, "remote", "add", "origin", url);
  const r = run("match", "--folders", put(`${f}.f.json`, [f]), "--repositories", put(`${f}.r.json`, [{ project: "SHOP", url }]));
  assert.deepEqual([r.exit, r.others[0].reason], [0, "no-usable-address"]);
  assert.doesNotMatch(r.out, /hunter2/);
});

test("match: finds the local folder of a repository in every address form, without credentials", (t) => {
  const dir = temp(t), folders = [];
  for (const [name, url] of [["one", "https://ann:hunter2@github.com/Acme/Shop.git"], ["two", "git@github.com:acme/shop"], ["three", "ssh://git@github.com/acme/blog.git"], ["four", "/srv/hunter2"], ["five", null]]) {
    const f = join(dir, name); mkdirSync(f); git(f, "init", "-q"); if (url) git(f, "remote", "add", "origin", url); folders.push(f);
  }
  mkdirSync(join(folders[0], "src")); mkdirSync(join(dir, "plain"));
  const r = run("match", "--folders", put(join(dir, "f.json"), [...folders, join(folders[0], "src"), join(dir, "plain"), join(dir, "gone")]),
    "--repositories", put(join(dir, "r.json"), [{ project: "SHOP", url: "https://github.com/acme/shop" }, { project: "BLOG", url: "https://github.com/acme/blog.git/" }, { project: "DOCS", url: "https://github.com/acme/docs" }]));
  assert.equal(r.exit, 0);
  assert.deepEqual(r.repositories.map((x) => [x.project, x.folders]), [["SHOP", [folders[0], folders[1]]], ["BLOG", [folders[2]]], ["DOCS", []]]);
  assert.deepEqual(r.others.map((x) => x.reason), ["no-usable-address", "no-usable-address", "not-the-top-folder", "no-repository", "no-repository"]);
  assert.doesNotMatch(r.out, /hunter2|ann/);
});

test("inspect: a stopped clone or an empty repository is refused, never clean", (t) => {
  const dir = temp(t), sh = (...a) => spawnSync("git", ["-C", dir, "-c", "user.name=a", "-c", "user.email=a@shop.internal", ...a]), look = () => run("inspect", "--repo", dir);
  const incomplete = () => { const r = look(); assert.equal(r.exit, 1); assert.match(r.out, /"incomplete"/); };
  sh("init", "-q"); incomplete();
  writeFileSync(join(dir, "CLAUDE.md"), "x"); incomplete();
  sh("add", "."); incomplete(); sh("commit", "-qm", "a"); assert.equal(look().exit, 0);
  writeFileSync(join(dir, ".git", "index.lock"), ""); incomplete();
  rmSync(join(dir, ".git", "index.lock")); rmSync(join(dir, ".git", "index")); incomplete();
});

test("inspect: lists agent settings, hooks and MCP files of a clone by path, never their text", (t) => {
  const dir = temp(t);
  git(dir, "init", "-q");
  for (const f of ["CLAUDE.md", "docs/AGENTS.md", ".claude/settings.json", ".mcp.json", ".cursor/rules/a.mdc", ".husky/pre-commit", ".vscode/tasks.json", ".gitmodules", "src/index.js", "README.md"]) put(join(dir, f), "hunter2");
  put(join(dir, "package.json"), { scripts: { postinstall: "hunter2" } });
  git(dir, "add", "-A");
  git(dir, "-c", "user.name=a", "-c", "user.email=a@shop.internal", "commit", "-qm", "a");
  put(join(dir, ".git/hooks/post-checkout"), "hunter2");
  const r = run("inspect", "--repo", dir);
  assert.equal(r.exit, 0);
  assert.deepEqual(r.found, {
    agents: [".claude/settings.json", ".cursor/rules/a.mdc", "CLAUDE.md", "docs/AGENTS.md"], hooks: [".git/hooks/post-checkout", ".husky/pre-commit", ".vscode/tasks.json", "package.json"], mcp: [".mcp.json"], submodules: [".gitmodules"],
  });
  assert.doesNotMatch(r.out, /hunter2/);
  assert.equal(run("inspect", "--repo", join(dir, "docs")).exit, 2);
});

// --- package -------------------------------------------------------------------------

/** A small plugin folder with the layout of the real one. */
function plugin(t) {
  const p = join(temp(t), "plugin");
  for (const d of ["skills/bridge", "crew", "templates", "install"]) cpSync(join(root, d), join(p, d), { recursive: true });
  put(join(p, "package.json"), { version: "3.1.0" });
  put(join(p, "manifests/openbot/SKILL.md"), "---\nname: allye-commander\ndescription: Leads one project.\n---\n\n# x\n");
  put(join(p, "manifests/openbot/AGENTS.md"), "<!-- allye:start {{VERSION}} -->\nx\n<!-- allye:end -->\n");
  return p;
}

test("package: builds the folder with the plugin's layout, and the same hash every time", (t) => {
  const p = plugin(t), out = join(dirname(p), "allye-commander");
  const r = run("package", "--plugin", p, "--out", out, "--commit", A);
  assert.equal(r.exit, 0);
  assert.match(r.hash, /^[0-9a-f]{64}$/);
  for (const f of ["SKILL.md", "skills/bridge/SKILL.md", "skills/bridge/references/parallel.md", "skills/bridge/references/tracks.md", "crew/models.json", "templates/git-docs/README.md", "manifests/openbot/AGENTS.md",
    ...["bridge-check", "crew-models", "docs-check", "running", "setup", "tracks"].map((s) => `install/${s}.mjs`)]) assert.ok(lstatSync(join(out, f)).isFile(), f);
  assert.ok(!existsSync(join(out, "install/lib.sh")) && !existsSync(join(out, "package.json")));
  assert.deepEqual(JSON.parse(readFileSync(join(out, "release.json"), "utf8")), { version: "3.1.0", commit: A });
  assert.equal(run("package", "--plugin", p, "--out", `${out}-2`, "--commit", A).hash, r.hash);
  assert.equal(run("verify-package", "--folder", out, "--expect", r.hash).exit, 0);
  assert.equal(spawnSync(process.execPath, [join(out, "install/crew-models.mjs"), "--harness", "openbot", "--current", "anthropic/claude-sonnet-5-6"], { encoding: "utf8" }).status, 0, "the resolver finds its tables");
  assert.equal(run("package", "--plugin", p, "--out", out).exit, 2, "an existing folder is never overwritten");
});

test("package: refuses links and missing files, and leaves no half folder", (t) => {
  const p = plugin(t), out = join(dirname(p), "out");
  symlinkSync("/etc/hostname", join(p, "crew/link.json"));
  assert.equal(run("package", "--plugin", p, "--out", out).exit, 1);
  assert.ok(!existsSync(out));
  rmSync(join(p, "crew/link.json"));
  for (const path of ["install/running.mjs", "install/tracks.mjs", "skills/bridge/references/tracks.md"]) {
    const kept = readFileSync(join(p, path));
    rmSync(join(p, path));
    assert.equal(run("package", "--plugin", p, "--out", out).exit, 1, path);
    assert.ok(!existsSync(out), path);
    writeFileSync(join(p, path), kept);
  }
});

for (const [name, damage, reason] of [
  ["a changed file", (o) => writeFileSync(join(o, "skills/bridge/flow.md"), "x"), "hash"],
  ["an extra file", (o) => writeFileSync(join(o, "extra.md"), "x"), "unexpected"],
  ["a missing file", (o) => rmSync(join(o, "install/setup.mjs")), "missing"],
  ["a link", (o) => symlinkSync("/etc/hostname", join(o, "crew/l")), "link"],
  ["another skill name", (o) => writeFileSync(join(o, "SKILL.md"), "---\nname: bridge\ndescription: x\n---\n"), "skill-name"],
  ["a description that is too long", (o) => writeFileSync(join(o, "SKILL.md"), `---\nname: allye-commander\ndescription: ${"x".repeat(501)}\n---\n`), "description"],
]) test(`verify-package: finds ${name}`, (t) => {
  const p = plugin(t), out = join(dirname(p), "out"), { hash } = run("package", "--plugin", p, "--out", out);
  damage(out);
  const r = run("verify-package", "--folder", out, "--expect", hash);
  assert.equal(r.exit, 1);
  assert.ok(r.reasons.some((x) => x.reason === reason), JSON.stringify(r.reasons));
});

// --- before and after ---------------------------------------------------------------------

const bot = (id, more) => ({ id, name: `Bot ${id}`, title: "Helps", provider: "claude", model: "claude-sonnet-5-6", reasoningEffort: null, access: "full", section: null, skills: [], description: "private words", computerUse: true, notifications: true, routines: [], mcpServers: ["Ann's server"], ...more });
const LISTS = {
  agents: [bot("a1", { skills: ["s0@2:on"], section: "f0" }), bot("me", { skills: ["s0@2:on"] })],
  sections: [{ id: "f0", name: "Team", parentId: null }], skills: [{ id: "s0", name: "bridge", version: 2, description: "secret words" }],
  connections: [{ name: "allye", url: "https://mcp.allye.app/mcp", enabled: true }, { name: "Ann's server", url: null, enabled: true }],
};
function compare(t, change, setup = true) {
  const r = record(t);
  r.op("project", "--key", "SHOP");
  r.op("intent", "--type", "skill", "--name", "allye-commander"); r.op("done", "--type", "skill", "--id", "s9");
  r.op("intent", "--type", "commander", "--project", "SHOP", "--name", "C"); r.op("done", "--type", "commander", "--project", "SHOP", "--id", "a2");
  const after = structuredClone(LISTS);
  change(after);
  const snap = (name, lists) => { const s = run("snapshot", "--in", put(join(r.dir, `${name}.lists.json`), lists)); assert.equal(s.exit, 0, s.out); return put(join(r.dir, `${name}.json`), s.out); };
  return { r, before: snap("before", LISTS), ...run("compare", "--before", snap("before", LISTS), "--after", snap("after", after), "--record", r.file, ...(setup ? ["--setup-bot", "me"] : [])) };
}

test("snapshot: holds ids and hashes, no names", (t) => {
  LISTS.agents[0].routines = ["r-77"];
  const text = readFileSync(compare(t, () => {}).before, "utf8");
  LISTS.agents[0].routines = [];
  assert.doesNotMatch(text, /Bot a1|Helps|Team|mcp\.allye|Ann|private words|secret words|r-77/);
  assert.match(text, /"a1"/);
});

test("snapshot: takes exactly the small fields, so no text and no memory can slip in", (t) => {
  const dir = temp(t), snap = (lists) => run("snapshot", "--in", put(join(dir, "x.json"), lists));
  assert.equal(snap({ ...LISTS, memories: [{ id: "m" }] }).exit, 2);
  assert.equal(snap({ agents: [bot("a1", { instructions: "private words" })] }).exit, 2);
  for (const routines of [null, "r1", [1], [{ id: "r1" }]]) assert.equal(snap({ agents: [bot("a1", { routines })] }).exit, 2, JSON.stringify(routines));
  assert.equal(snap({ agents: [bot("a1", { description: 7 })] }).exit, 2);
  for (const k of Object.keys(bot("a1"))) { const b = bot("a1"); delete b[k]; assert.equal(snap({ agents: [b] }).exit, 2, `without ${k}`); }
  for (const skills of ["s0@2:on", ["s0"], ["s0@2"], ["s0@2:maybe"], [7]]) assert.equal(snap({ agents: [bot("a1", { skills })] }).exit, 2, JSON.stringify(skills));
  assert.equal(snap({ agents: [bot("a1"), bot("a1")] }).exit, 2, "an id twice");
  assert.deepEqual(snap({ agents: [] }).notListed, ["sections", "skills", "connections"]);
});

test("compare: only a recorded new item and the setup bot's own new skill are fine", (t) => {
  const ok = compare(t, (a) => { a.agents.push(bot("a2", { skills: ["s9@1:on"] })); a.skills.push({ id: "s9", name: "allye-commander", version: 1, description: "x" }); a.agents[0].skills.reverse(); a.agents[1].skills.push("s9@1:on"); });
  assert.equal(ok.exit, 0, ok.out);
  assert.deepEqual(ok.added, [{ list: "agents", id: "a2", inRecord: true }, { list: "skills", id: "s9", inRecord: true }]);
  assert.deepEqual(ok.changed, [{ list: "agents", id: "me", fields: ["skills"], inRecord: false, expected: "the skill of the setup bot" }]);
});

test("compare: the recorded connection reaches every bot, and only that addition is fine", (t) => {
  const go = (change, recorded = true) => {
    const r = record(t);
    r.op("intent", "--type", "skill", "--name", "allye-commander"); r.op("done", "--type", "skill", "--id", "s9");
    if (recorded) { r.op("intent", "--type", "connection", "--name", "allye"); r.op("done", "--type", "connection", "--id", "allye"); }
    const lists = { agents: [bot("a1"), bot("me")] }, after = structuredClone(lists);
    change(after.agents);
    const snap = (name, l) => put(join(r.dir, name), run("snapshot", "--in", put(join(r.dir, "l.json"), l)).out);
    return run("compare", "--before", snap("b.json", lists), "--after", snap("a.json", after), "--record", r.file, "--setup-bot", "me");
  };
  const add = (bots) => { for (const b of bots) b.mcpServers.push("allye"); };
  const ok = go((bots) => { add(bots); bots[1].skills.push("s9@1:on"); });
  assert.deepEqual([ok.foreign, ok.changed.map((c) => c.expected)], [0, ["the connection of this setup", "the skill of the setup bot, the connection of this setup"]]);
  assert.doesNotMatch(ok.out, /Ann/);
  assert.equal(go(add, false).foreign, 2, "a connection that is not in the record");
  assert.equal(go((bots) => { add(bots); bots[0].mcpServers.shift(); }).foreign, 1, "another connection is gone");
  assert.equal(go((bots) => { bots[0].mcpServers.push("other"); }).foreign, 1, "another connection is new");
  assert.equal(go((bots) => { add(bots); bots[0].model = "other"; }).foreign, 1, "another field changed too");
  assert.equal(go((bots) => { bots[0].mcpServers = "allye"; }).exit, 2, "no list");
});

test("snapshot: only the first 300 characters of a bot's description count", (t) => {
  const dir = temp(t), snap = (description) => run("snapshot", "--in", put(join(dir, "x.json"), { agents: [bot("a1", { description })] })).out;
  const long = "é".repeat(300);
  assert.equal(snap(long), snap(`${long} more`));
  assert.notEqual(snap(long), snap(long.slice(1)));
});

test("next: every Commander is created before the first one gets its steps", (t) => {
  const r = record(t), seen = [];
  for (const [type, id] of [["skill", "s1"], ["section", "f1"]]) { r.op("intent", "--type", type, "--name", type); r.op("done", "--type", type, "--id", id); }
  r.op("project", "--key", "SHOP"); r.op("project", "--key", "BLOG");
  for (const id of ["a1", "a2"]) {
    const n = r.next(); seen.push(`${n.step} ${n.project}`);
    r.op("intent", "--type", "commander", "--project", n.project, "--name", n.project); r.op("done", "--type", "commander", "--project", n.project, "--id", id);
  }
  seen.push(`${r.next().step} ${r.next().project}`);
  assert.deepEqual(seen, ["create SHOP", "create BLOG", "skill SHOP"]);
});

test("record: check works with only the live items that matter", (t) => {
  const r = record(t);
  r.op("project", "--key", "SHOP");
  r.op("intent", "--type", "section", "--name", "Allye"); r.op("done", "--type", "section", "--id", "f1");
  const own = { type: "section", id: "f1", name: "Allye" }, check = (...items) => r.op("check", "--live", r.live(items));
  assert.deepEqual([check(own).exit, check(own, { type: "commander", id: "a5", name: "Commander SHOP" }).exit], [0, 0]);
  assert.equal(check().items[0].result, "missing");
  assert.equal(check(own, { type: "commander", id: "a5", name: "x", description: `allye-setup:SHOP:${"0".repeat(32)} Leads` }).unrecorded[0].id, "a5");
});

test("compare: the order of a bot's skills is no change", (t) => {
  const two = (a) => { a.agents[0].skills = ["s0@2:on", "s1@1:off"]; };
  const dir = temp(t), snap = (lists) => run("snapshot", "--in", put(join(dir, "x.json"), lists)).out;
  const a = structuredClone(LISTS); two(a); const b = structuredClone(a); b.agents[0].skills.reverse();
  assert.equal(snap(a), snap(b));
});

for (const [name, change, where, want] of [
  ["another bot changed its model", (a) => { a.agents[0].model = "other"; }, "changed", { list: "agents", id: "a1", fields: ["model"], inRecord: false }],
  ["another bot has another description", (a) => { a.agents[0].description = "other"; }, "changed", { list: "agents", id: "a1", fields: ["description"], inRecord: false }],
  ["another bot lost Computer Use and got a routine", (a) => { a.agents[0].computerUse = false; a.agents[0].routines.push("r1"); }, "changed", { list: "agents", id: "a1", fields: ["computerUse", "routines"], inRecord: false }],
  ["another bot is quiet now", (a) => { a.agents[0].notifications = false; }, "changed", { list: "agents", id: "a1", fields: ["notifications"], inRecord: false }],
  ["a skill has another description", (a) => { a.skills[0].description = "other"; }, "changed", { list: "skills", id: "s0", fields: ["description"], inRecord: false }],
  ["another bot is gone", (a) => { a.agents.shift(); }, "gone", { list: "agents", id: "a1", inRecord: false }],
  ["a bot without record is new", (a) => { a.agents.push(bot("a7")); }, "added", { list: "agents", id: "a7", inRecord: false }],
  ["another bot got our skill", (a) => { a.agents[0].skills.push("s9@1:on"); }, "changed", { list: "agents", id: "a1", fields: ["skills"], inRecord: false }],
  ["a skill got a new version", (a) => { a.skills[0].version = 3; }, "changed", { list: "skills", id: "s0", fields: ["version"], inRecord: false }],
  ["a connection was switched off", (a) => { a.connections[0].enabled = false; }, "changed", { list: "connections", id: "allye", fields: ["enabled"], inRecord: false }],
  ["a bot left its section", (a) => { a.agents[0].section = null; }, "changed", { list: "agents", id: "a1", fields: ["section"], inRecord: false }],
  ["the setup bot got another name", (a) => { a.agents[1].name = "x"; }, "changed", { list: "agents", id: "me", fields: ["name"], inRecord: false }],
  ["the setup bot lost another skill", (a) => { a.agents[1].skills = ["s9@1:on"]; }, "changed", { list: "agents", id: "me", fields: ["skills"], inRecord: false }],
]) test(`compare: says when ${name}`, (t) => {
  const r = compare(t, change);
  assert.equal(r.exit, 1);
  assert.deepEqual(r[where], [want]);
});

test("compare: names a list that could not be compared", (t) => {
  const r = compare(t, (a) => { delete a.skills; });
  assert.deepEqual([r.exit, r.notCompared, r.gone], [1, ["skills"], []]);
});

test("wrong calls end with 2 and one JSON object", () => {
  for (const args of [[], ["nope"], ["record"], ["record", "nope"], ["address"], ["next", "--file", "relative.json"], ["compare", "--force", "x"]]) assert.equal(run(...args).exit, 2, args.join(" "));
});
