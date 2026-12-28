// install/running.mjs: places of running specs and the check before a code copy is removed (ALY-327 [BR-06] [BR-07]
// [BR-08] [AC-09] [AC-10] [AC-12] [D-09]). Real temporary git repositories, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const SCRIPT = join(root, "install/running.mjs");
const run = (...args) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
  assert.equal(r.stderr, "");
  return { exit: r.status, ...JSON.parse(r.stdout) };
};
const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };

function workspace(t) {
  const ws = realpathSync(mkdtempSync(join(tmpdir(), "allye running-")));
  t.after(() => rmSync(ws, { recursive: true, force: true }));
  const dir = join(ws, "running");
  const claim = (key, paths, ...more) => {
    put(join(ws, "paths.json"), JSON.stringify(paths));
    return run("claim", "--dir", dir, "--key", key, "--branch", `bridge/${key.toLowerCase()}-x`, "--copy", join(ws, "copies", key, "shop"), "--paths", join(ws, "paths.json"), ...more);
  };
  return { ws, dir, claim };
}

test("claim: takes a place, lists it, and release needs the id", (t) => {
  const { ws, dir, claim } = workspace(t);
  const c = claim("ALY-1", ["src/a.js", "docs/"], "--database");
  assert.equal(c.exit, 0);
  assert.match(c.id, /^[0-9a-f]{32}$/);
  const l = run("list", "--dir", dir);
  assert.equal(l.exit, 0);
  assert.deepEqual(l.running.map(({ created, ...x }) => x), [{ version: 1, key: "ALY-1", branch: "bridge/aly-1-x", copy: join(ws, "copies/ALY-1/shop"), paths: ["src/a.js", "docs"], database: true, id: c.id }]);
  const wrong = run("release", "--dir", dir, "--key", "ALY-1", "--id", "0".repeat(32));
  assert.deepEqual([wrong.exit, wrong.reasons[0].reason], [1, "wrong-id"]);
  assert.equal(run("release", "--dir", dir, "--key", "ALY-1", "--id", c.id).exit, 0);
  assert.deepEqual(run("list", "--dir", dir).running, []);
  assert.deepEqual([run("release", "--dir", dir, "--key", "ALY-1", "--id", c.id)].map((r) => [r.exit, r.reasons[0].reason]), [[1, "no-claim"]]);
  assert.deepEqual(readdirSync(dir).filter((f) => f !== "released"), [], "no lock and no temporary file stays");
});

for (const [name, mine, theirs, clash] of [
  ["the same file", ["src/a.js"], ["src/a.js"], true],
  ["a parent folder of a claimed file", ["src"], ["src/api/a.js"], true],
  ["a file below a claimed folder", ["src/api/a.js"], ["src/"], true],
  ["only another letter case", ["SRC/A.js"], ["src/a.js"], true],
  ["a name that only starts the same", ["src/api2/a.js", "src/api.js"], ["src/api"], false],
  ["different files of one folder", ["src/a.js"], ["src/b.js"], false],
]) test(`claim: ${name} is ${clash ? "an overlap" : "no overlap"}`, (t) => {
  const { claim } = workspace(t);
  assert.equal(claim("ALY-1", theirs).exit, 0);
  const r = claim("ALY-2", mine);
  assert.equal(r.exit, clash ? 1 : 0);
  if (clash) assert.deepEqual([r.reasons[0].reason, r.reasons[0].key, r.reasons[0].paths.length], ["overlap", "ALY-1", 1]);
});

test("claim: both change the database is refused with the other key; one alone is not", (t) => {
  const { claim } = workspace(t);
  claim("ALY-1", ["a"], "--database");
  const r = claim("ALY-2", ["b"], "--database");
  assert.deepEqual([r.exit, r.reasons], [1, [{ reason: "database", key: "ALY-1" }]]);
  assert.equal(claim("ALY-2", ["b"]).exit, 0);
});

test("claim: the same path in another repository is no overlap", (t) => {
  const { ws, dir, claim } = workspace(t);
  claim("ALY-1", ["README.md"]);
  assert.equal(run("claim", "--dir", dir, "--key", "ALY-2", "--branch", "b", "--copy", join(ws, "copies/ALY-2/other"), "--paths", join(ws, "paths.json")).exit, 0);
});

test("claim: a third spec needs --third, which allows no overlap", (t) => {
  const { claim } = workspace(t);
  claim("ALY-1", ["a"]); claim("ALY-2", ["b"]);
  const r = claim("ALY-3", ["c"]);
  assert.deepEqual([r.exit, r.reasons], [1, [{ reason: "third", keys: ["ALY-1", "ALY-2"] }]]);
  assert.equal(claim("ALY-3", ["a/x"], "--third").reasons[0].reason, "overlap");
  assert.equal(claim("ALY-3", ["c"], "--third").exit, 0);
});

test("claim: an existing claim is refused with its state, extended only with its id, and checked again", (t) => {
  const { dir, claim } = workspace(t);
  const one = claim("ALY-1", ["a"]);
  claim("ALY-2", ["b"]);
  const again = claim("ALY-1", ["c"]);
  assert.deepEqual([again.exit, again.reasons[0].reason, again.reasons[0].claim.branch], [1, "exists", "bridge/aly-1-x"]);
  assert.ok(!JSON.stringify(again).includes(one.id), "the refusal does not hand out the id");
  assert.equal(claim("ALY-1", ["c"], "--id", "f".repeat(32)).reasons[0].reason, "wrong-id");
  const clash = claim("ALY-1", ["c", "b/x"], "--id", one.id);
  assert.deepEqual([clash.exit, clash.reasons[0].key], [1, "ALY-2"]);
  assert.deepEqual(run("list", "--dir", dir).running[0].paths, ["a"], "a refused extension changes nothing");
  const more = claim("ALY-1", ["c"], "--id", one.id);
  assert.deepEqual([more.exit, more.id, more.paths], [0, one.id, ["a", "c"]]);
  assert.equal(claim("ALY-9", ["z"], "--id", one.id).reasons[0].reason, "no-claim");
});

test("claim: refuses a copy folder that already exists and leaves it alone", (t) => {
  const { ws, claim } = workspace(t);
  put(join(ws, "copies/ALY-1/shop/work.txt"), "mine");
  const r = claim("ALY-1", ["a"]);
  assert.deepEqual([r.exit, r.reasons[0].reason], [1, "copy-exists"]);
  assert.equal(readFileSync(join(ws, "copies/ALY-1/shop/work.txt"), "utf8"), "mine");
});

test("claim: many at the same moment give at most two places and no broken file", async (t) => {
  const { ws, dir } = workspace(t);
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => new Promise((done) => {
    const key = `ALY-${i + 1}`;
    put(join(ws, `p${i}.json`), JSON.stringify([`f${i}`]));
    spawn(process.execPath, [SCRIPT, "claim", "--dir", dir, "--key", key, "--branch", "b", "--copy", join(ws, "copies", key, "shop"), "--paths", join(ws, `p${i}.json`)]).on("close", done);
  })));
  assert.equal(all.filter((c) => c === 0).length, 2);
  assert.equal(run("list", "--dir", dir).running.length, 2);
});

test("a leftover lock is reported, never taken by age, and removed only with the flag", (t) => {
  const { dir, claim } = workspace(t);
  claim("ALY-1", ["a"]);
  put(join(dir, ".lock"), JSON.stringify({ pid: 1, since: "2020-01-01T00:00:00.000Z" }));
  const r = claim("ALY-2", ["b"]);
  assert.deepEqual([r.exit, r.reasons[0].reason, r.reasons[0].since], [1, "locked", "2020-01-01T00:00:00.000Z"]);
  assert.ok(existsSync(join(dir, ".lock")));
  assert.equal(run("list", "--dir", dir).lock.since, "2020-01-01T00:00:00.000Z");
  assert.equal(run("unlock", "--dir", dir).exit, 1);
  assert.ok(existsSync(join(dir, ".lock")));
  assert.equal(run("unlock", "--dir", dir, "--user-said-yes").exit, 0);
  assert.equal(claim("ALY-2", ["b"]).exit, 0);
});

test("a broken claim stops new claims instead of being skipped", (t) => {
  const { dir, claim } = workspace(t);
  claim("ALY-1", ["a"]);
  writeFileSync(join(dir, "ALY-1.json"), "{");
  const r = claim("ALY-2", ["b"]);
  assert.deepEqual([r.exit, r.reasons], [1, [{ reason: "broken-claim", file: "ALY-1.json" }]]);
  assert.deepEqual(run("list", "--dir", dir).broken, ["ALY-1.json"]);
});

test("wrong calls: keys, branches, paths and folders are checked before anything is written", (t) => {
  const { ws, dir, claim } = workspace(t);
  const call = (o) => { const v = { dir, key: "ALY-1", branch: "b", copy: join(ws, "copies/ALY-1/shop"), paths: join(ws, "p.json"), ...o }; return run("claim", ...Object.entries(v).flatMap(([k, x]) => [`--${k}`, x])); };
  put(join(ws, "p.json"), '["a"]');
  for (const key of ["aly-1", "ALY-0", "../ALY-1", "ALY-1/x", "ALY-1\n", "--dir"]) assert.equal(call({ key }).exit, 2, key);
  for (const branch of ["-x", "a..b", "a b", "a//b", "a.lock", "a/", "a;b", "a/.b", "a@{1}", "HEAD"]) assert.equal(call({ branch }).exit, 2, branch);
  for (const copy of ["/elsewhere", join(ws, "copies/ALY-2/shop"), join(ws, "copies/ALY-1/shop/x"), join(ws, "copies/ALY-1"), join(ws, "copies/ALY-1/.git"), "copies/ALY-1/shop"]) assert.equal(call({ copy }).exit, 2, copy);
  for (const paths of [["/etc"], ["../x"], ["a/../../x"], ["a\u0000"], ["src/*"], [""], ["."], [], {}, [1], ["a\\b"], ["shop:src/a.js"]]) assert.equal(claim("ALY-1", paths).exit, 2, JSON.stringify(paths));
  assert.equal(run("claim", "--dir", dir).exit, 2);
  assert.equal(run("nope").exit, 2);
  assert.equal(run("list", "--dir", dir, "--force").exit, 2);
  assert.ok(!existsSync(dir), "nothing was written");
  symlinkSync(ws, join(ws, "running"));
  assert.equal(claim("ALY-1", ["a"]).exit, 2, "a linked folder");
});

// --- leftover ------------------------------------------------------------------

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", env: GIT_ENV, stdio: ["ignore", "pipe", "pipe"] }).trim();

/** A main checkout, a claimed code copy with one commit and a mission folder with its saved copy. */
function copy(t) {
  const w = workspace(t), main = join(w.ws, "shop-main"), at = join(w.ws, "copies/ALY-1/shop"), saved = join(w.ws, "missions/ALY-1");
  mkdirSync(main);
  git(main, "init", "-q", "-b", "main");
  put(join(main, ".gitignore"), "node_modules/\n.env\ndist/\n.allye/missions/\n");
  put(join(main, "a.txt"), "a");
  git(main, "add", "-A"); git(main, "commit", "-qm", "base");
  const { id } = w.claim("ALY-1", ["a.txt"]);
  git(main, "worktree", "add", "-q", "--no-track", "-b", "bridge/aly-1-x", at, "HEAD");
  put(join(at, "a.txt"), "changed"); git(at, "commit", "-qam", "work");
  put(join(at, ".allye/missions/aly-1/log.md"), "log"); put(join(at, ".allye/missions/aly-1/crew/watcher.md"), "ok");
  cpSync(join(at, ".allye/missions/aly-1"), saved, { recursive: true });
  const head = git(at, "rev-parse", "HEAD");
  const ask = ({ remote = head, id: i = id, ...o } = {}, ...more) => run("leftover", "--dir", w.dir, "--key", "ALY-1", "--id", i, "--repo-copy", o.copy ?? at, ...(remote ? ["--remote-head", remote] : []), "--log-copy", o.saved ?? saved, ...more);
  return { ...w, main, at, saved, id, head, ask };
}
const keeps = (r, reason) => { assert.equal(r.exit, 1); assert.equal(r.verdict, "keep"); assert.ok(r.reasons.some((x) => x.reason === reason), `${reason} in ${JSON.stringify(r.reasons)}`); };

test("leftover: a pushed, clean copy is removable, and the given command removes it without force", (t) => {
  const c = copy(t);
  const r = c.ask();
  assert.deepEqual([r.exit, r.verdict, r.reasons], [0, "removable", []]);
  assert.ok(existsSync(c.at), "leftover itself deletes nothing");
  assert.ok(!r.remove.some((a) => /force|^-f$/.test(a)));
  execFileSync(r.remove[0], r.remove.slice(1), { env: GIT_ENV });
  assert.ok(!existsSync(c.at));
  assert.equal(readFileSync(join(c.saved, "log.md"), "utf8"), "log");
});

test("leftover: an ancestor of the remote, or the head of the merged pull request, is enough", (t) => {
  const c = copy(t);
  git(c.main, "checkout", "-q", "--detach", c.head);
  put(join(c.main, "b.txt"), "b"); git(c.main, "add", "-A"); git(c.main, "commit", "-qm", "later");
  const later = git(c.main, "rev-parse", "HEAD"), base = git(c.main, "rev-parse", "main");
  assert.equal(c.ask({ remote: later }).exit, 0);
  keeps(c.ask({ remote: base }), "not-pushed");
  assert.equal(c.ask({ remote: base }, "--merged-head", c.head).exit, 0);
  assert.equal(c.ask({ remote: null }, "--merged-head", c.head).exit, 0);
});

const cases = [
  ["a repository lies in a tracked folder", "submodule", (c) => { put(join(c.at, "lib/x.txt"), "x"); git(c.at, "add", "-A"); git(c.at, "commit", "-qm", "lib"); git(join(c.at, "lib"), "init", "-q"); return { remote: git(c.at, "rev-parse", "HEAD") }; }],
  ["a tracked folder holds a plain .git file", "submodule", (c) => { put(join(c.at, "lib/x.txt"), "x"); git(c.at, "add", "-A"); git(c.at, "commit", "-qm", "lib"); put(join(c.at, "lib/.GIT"), "gitdir: elsewhere"); return { remote: git(c.at, "rev-parse", "HEAD") }; }],
  ["the HEAD log names a commit that is nowhere else", "loose-commits", (c) => { put(join(c.at, "a.txt"), "lost work"); git(c.at, "commit", "-qam", "lost"); git(c.at, "reset", "-q", "--hard", c.head); }],
  ["a ref of only this copy names a commit that is nowhere else", "loose-commits", (c) => {
    const tree = git(c.at, "rev-parse", "HEAD^{tree}"); git(c.at, "update-ref", "refs/worktree/keep", git(c.at, "commit-tree", tree, "-m", "loose"));
  }],
  ["a merge is in progress", "in-progress", (c) => { git(c.main, "commit", "-q", "--allow-empty", "-m", "other"); git(c.at, "merge", "-q", "--no-commit", "--no-ff", "main"); }],
  ["a cherry-pick is in progress", "in-progress", (c) => { put(join(git(c.at, "rev-parse", "--absolute-git-dir"), "CHERRY_PICK_HEAD"), c.head); }],
  ["a rebase is in progress", "in-progress", (c) => { mkdirSync(join(git(c.at, "rev-parse", "--absolute-git-dir"), "rebase-merge")); }],
  ["the repository tells git to look away from a mode change", "changed", (c) => { git(c.main, "config", "core.fileMode", "false"); chmodSync(join(c.at, "a.txt"), 0o755); }],
  ["the repository tells git to look away from a change of the same size and time", "changed", (c) => {
    const old = new Date(Date.now() - 60_000), f = join(c.at, "a.txt");
    git(c.main, "config", "core.trustctime", "false"); git(c.main, "config", "core.checkStat", "minimal");
    utimesSync(f, old, old); git(c.at, "update-index", "--refresh");
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100); // git compares whole seconds
    writeFileSync(f, "chAnged"); utimesSync(f, old, old);
  }],
  ["the saved log lies behind a link", "log", (c) => { renameSync(join(c.saved, "crew"), join(c.ws, "crew")); symlinkSync(join(c.ws, "crew"), join(c.saved, "crew")); }],
  ["no commit is given", "no-remote-commit", () => ({ remote: null })],
  ["the last commit is not pushed", "not-pushed", (c) => { put(join(c.at, "a.txt"), "more"); git(c.at, "commit", "-qam", "unpushed"); }],
  ["the given commit is unknown here", "not-pushed", () => ({ remote: "1".repeat(40) })],
  ["HEAD is detached", "head", (c) => { git(c.at, "checkout", "-q", "--detach"); }],
  ["HEAD is on another branch", "head", (c) => { git(c.at, "checkout", "-q", "-b", "other"); }],
  ["a tracked file is changed", "changed", (c) => { put(join(c.at, "a.txt"), "dirty"); }],
  ["a change is hidden from git status", "hidden", (c) => { git(c.at, "update-index", "--assume-unchanged", "a.txt"); put(join(c.at, "a.txt"), "dirty"); }],
  ["there is an untracked file", "untracked", (c) => { put(join(c.at, "new.txt"), "x"); }],
  ["there is an ignored .env", "ignored", (c) => { put(join(c.at, ".env"), "SECRET=never-printed"); }],
  ["packages are there without a yes", "ignored", (c) => { put(join(c.at, "node_modules/x/i.js"), "x"); }],
  ["the mission log changed after it was saved", "log", (c) => { put(join(c.at, ".allye/missions/aly-1/log.md"), "newer"); }],
  ["a mission file was not saved", "log", (c) => { put(join(c.at, ".allye/missions/aly-1/check-1.json"), "{}"); }],
  ["another mission is in it", "ignored", (c) => { put(join(c.at, ".allye/missions/aly-2/log.md"), "x"); }],
  ["the log copy is inside the code copy", "log", (c) => ({ saved: join(c.at, ".allye/missions/aly-1") })],
  ["the claim has another id", "claim", () => ({ id: "0".repeat(32) })],
  ["the claim names another folder", "claim", (c) => { git(c.main, "worktree", "add", "-q", "-b", "two", join(c.ws, "copies/ALY-2/shop")); return { copy: join(c.ws, "copies/ALY-2/shop") }; }],
  ["it is the main checkout", "not-a-copy", (c) => { rmSync(c.at, { recursive: true }); mkdirSync(c.at); git(c.at, "init", "-q", "-b", "bridge/aly-1-x"); }],
  ["the folder is a link", "link", (c) => { renameSync(c.at, join(c.ws, "real")); symlinkSync(join(c.ws, "real"), c.at); }],
  ["a folder above it is a link", "link", (c) => { renameSync(join(c.ws, "copies"), join(c.ws, "real")); symlinkSync(join(c.ws, "real"), join(c.ws, "copies")); }],
  ["the folder is gone", "missing", (c) => { rmSync(c.at, { recursive: true }); }],
  ["the copy is locked", "locked", (c) => { git(c.main, "worktree", "lock", c.at); }],
  ["a tracked link points outside", "outside-link", (c) => { symlinkSync(join(c.ws, "missions"), join(c.at, "out")); git(c.at, "add", "-A"); git(c.at, "commit", "-qm", "link"); return { remote: git(c.at, "rev-parse", "HEAD") }; }],
  ["there is a submodule", "submodule", (c) => {
    git(c.at, "update-index", "--add", "--cacheinfo", `160000,${c.head},sub`); git(c.at, "commit", "-qm", "sub");
    mkdirSync(join(c.at, "sub")); return { remote: git(c.at, "rev-parse", "HEAD") };
  }],
];
for (const [name, reason, change] of cases) test(`leftover: keep when ${name}`, (t) => {
  const c = copy(t);
  const r = c.ask(change(c) ?? {});
  keeps(r, reason);
  assert.ok(!r.remove && !JSON.stringify(r).includes("never-printed"));
});

test("leftover: approved package folders may go; a link out of them, a nested repository or another name may not", (t) => {
  const c = copy(t), pkg = join(c.at, "node_modules");
  put(join(pkg, "x/i.js"), "x"); symlinkSync("../a.txt", join(pkg, "inside"));
  assert.equal(c.ask({}, "--allow", "node_modules").exit, 0);
  put(join(c.at, "dist/x.js"), "x");
  keeps(c.ask({}, "--allow", "node_modules"), "ignored");
  assert.equal(c.ask({}, "--allow", "dist").exit, 2, "only package folders can be allowed");
  assert.equal(c.ask({}, "--allow", "../node_modules").exit, 2);
  rmSync(join(c.at, "dist"), { recursive: true });
  mkdirSync(join(pkg, "x/.git"));
  keeps(c.ask({}, "--allow", "node_modules"), "submodule");
  rmSync(join(pkg, "x/.git"), { recursive: true });
  symlinkSync(c.main, join(pkg, "linked"));
  keeps(c.ask({}, "--allow", "node_modules"), "outside-link");
});

test("leftover: only log.md may have later lines in the saved copy", (t) => {
  const c = copy(t), log = join(c.at, ".allye/missions/aly-1/log.md"), twin = join(c.saved, "log.md");
  put(log, "one\ntwo\n");
  put(twin, "one\ntwo\nthree\n");
  assert.equal(c.ask().exit, 0, "appended after the copy");
  for (const [name, text] of [["shorter", "one\n"], ["different", "one\nTWO\nthree\n"], ["empty", ""]]) { put(twin, text); keeps(c.ask(), "log"); assert.ok(name); }
  put(twin, "one\ntwo\n"); put(join(c.saved, "crew/watcher.md"), "ok and more");
  const r = c.ask();
  keeps(r, "log");
  assert.deepEqual(r.reasons[0].paths, [".allye/missions/aly-1/crew/watcher.md"]);
});

test("leftover: keep when a folder cannot be read", { skip: process.getuid?.() === 0 }, (t) => {
  const c = copy(t);
  mkdirSync(join(c.at, "node_modules/closed"), { recursive: true }); chmodSync(join(c.at, "node_modules/closed"), 0);
  const r = c.ask({}, "--allow", "node_modules");
  chmodSync(join(c.at, "node_modules/closed"), 0o755);
  keeps(r, "unreadable");
  assert.deepEqual(r.reasons.find((x) => x.reason === "unreadable").paths, ["node_modules/closed"]);
});

test("leftover: a private file on top of an approved package folder is named", (t) => {
  const c = copy(t);
  put(join(c.at, "node_modules/.env.local"), "SECRET=never-printed");
  const r = c.ask({}, "--allow", "node_modules");
  keeps(r, "private-file");
  assert.doesNotMatch(JSON.stringify(r), /never-printed/);
  rmSync(join(c.at, "node_modules/.env.local"));
  put(join(c.at, "node_modules/x/.env"), "an example of a package");
  assert.equal(c.ask({}, "--allow", "node_modules").exit, 0);
});

test("leftover: the interpreter link of an approved .venv may go, and its target survives", (t) => {
  const c = copy(t), python = join(c.ws, "python3.12"), bin = join(c.at, ".venv/bin");
  put(python, "interpreter"); mkdirSync(bin, { recursive: true });
  put(join(c.main, ".git/info/exclude"), ".venv/\n");
  symlinkSync(python, join(bin, "python3")); symlinkSync("python3", join(bin, "python"));
  const r = c.ask({}, "--allow", ".venv");
  assert.equal(r.exit, 0, JSON.stringify(r.reasons));
  symlinkSync(c.main, join(bin, "python3.12"));
  keeps(c.ask({}, "--allow", ".venv"), "outside-link"); // a link to a folder is no interpreter
  rmSync(join(bin, "python3.12")); symlinkSync(python, join(bin, "tool"));
  keeps(c.ask({}, "--allow", ".venv"), "outside-link");
  rmSync(join(bin, "tool"));
  execFileSync(r.remove[0], r.remove.slice(1), { env: GIT_ENV });
  assert.ok(!existsSync(c.at));
  assert.equal(readFileSync(python, "utf8"), "interpreter");
});

test("leftover: a released claim still names a kept copy, and list shows it", (t) => {
  const c = copy(t);
  assert.equal(run("release", "--dir", c.dir, "--key", "ALY-1", "--id", c.id).exit, 0);
  const l = run("list", "--dir", c.dir);
  assert.deepEqual([l.running.length, l.kept.map((k) => k.copy)], [0, [c.at]]);
  assert.equal(c.ask().exit, 0);
});

test("leftover: runs no hook and no program of the repository", (t) => {
  const c = copy(t), mark = join(c.ws, "ran");
  put(join(c.main, "evil.sh"), `#!/bin/sh\ntouch "${mark}"\n`); chmodSync(join(c.main, "evil.sh"), 0o755);
  git(c.main, "config", "core.fsmonitor", join(c.main, "evil.sh"));
  mkdirSync(join(c.main, "hooks")); cpSync(join(c.main, "evil.sh"), join(c.main, "hooks/post-index-change"));
  git(c.main, "config", "core.hooksPath", join(c.main, "hooks"));
  rmSync(mark, { force: true });
  assert.equal(c.ask().exit, 0);
  assert.ok(!existsSync(mark));
});

test("leftover: commits are full lowercase ids only", (t) => {
  const c = copy(t);
  for (const bad of ["HEAD", "main", c.head.slice(0, 12), `${c.head}\n`, "--all"]) assert.equal(c.ask({ remote: bad }).exit, 2, bad);
});

// --- the rules that go with it -----------------------------------------------------

const rules = readFileSync(join(root, "skills/bridge/references/parallel.md"), "utf8");
for (const [name, ...texts] of [
  ["BR-06 a branch and a copy each, the user's checkout stays", "never change the user's own checkout", "copies/<KEY>/<repository>", "worktree add --no-track -b <branch>", "core.hooksPath=/dev/null", "No stash, no change to the git config"],
  ["R-02 a resumed spec goes on with its own claim", "`exists` for your own key", "take its id and copy from `running list`", "No second claim and no second copy", "first read `<W>/threads.md`", "another thread of this spec may still be live: show it and ask before you go on"],
  ["R-03 the log is copied last", "cp -a <M>/. <W>/missions/<KEY>/", "the last write before `leftover`", "Later journal lines go to the saved log"],
  ["R-12 release frees the place, and an overlap waits for it", "`running release --key <KEY> --id <id>`, also if the copy stays", "waits until the other is released"],
  ["R-08 planned paths", "from the root of the repository, without `app:`"],
  ["the claim comes before the branch and the copy", "before the branch and the copy exist"],
  ["BR-07 BR-08 AC-10 the user hears it before building", "tell the user before anything is built", "`--third` only after the user's yes in this thread"],
  ["new paths extend the claim first", "before they are edited"],
  ["a claim or lock is never freed by age", "never by age", "`--user-said-yes` only after the user's yes"],
  ["D-10 packages and .env", "a separate answer", "exact command, folder, runtime, reason and source", "Never copy or read a `.env` file", "never ask for its values"],
  ["BR-11 AC-15 approvals", "only when the user writes it in this thread, for the exact list shown here", "ask the user here before you approve a spec, install, push or publish"],
  ["AC-12 removal", "read the remote at that moment", "`removable`", "without force", "Never delete the folder", "say where the copy is", "No helper and no check may still run in it"],
  ["the log is saved first", "missions/<KEY>"],
  ["heavy checks one after the other", "share a port or a database"],
]) test(`parallel.md: ${name}`, () => {
  const holds = (t) => texts.every((x) => t.includes(x));
  for (const x of texts) { assert.ok(rules.includes(x), x); assert.ok(!holds(rules.replaceAll(x, ""))); }
});
test("AC-14: no other harness reads parallel.md, and it stays short", () => {
  assert.ok(rules.length < 5500, `${rules.length}`);
  for (const f of ["skills/bridge/SKILL.md", "skills/bridge/flow.md", "bootstrap/allye.md"]) assert.ok(!readFileSync(join(root, f), "utf8").includes("parallel.md"), f);
});

// --- track copies of one spec (ALY-328 [BR-04] [AC-05] [AC-14] [D-05]) -------------------

const sh = (argv) => execFileSync(argv[0], argv.slice(1), { env: GIT_ENV, stdio: ["ignore", "pipe", "pipe"] });
const why = (r) => [r.exit, r.reasons?.[0].reason];

/** `copy` with the helpers of its track copies. */
function tracked(t) {
  const c = copy(t);
  const at = (n) => join(c.ws, "copies/ALY-1/tracks", String(n));
  const record = join(c.dir, "tracks", `ALY-1.${c.id}.json`);
  const track = ({ id = c.id, branch = "bridge/aly-1-t1", start = c.head, repo = c.at } = {}) => run("track", "--dir", c.dir, "--key", "ALY-1", "--id", id, "--repo", repo, "--branch", branch, "--start", start);
  const make = (o) => { const r = track(o); assert.equal(r.exit, 0, JSON.stringify(r)); sh(r.make); return r; };
  const work = (n) => { put(join(at(n), `t${n}.txt`), "built"); git(at(n), "add", "-A"); git(at(n), "commit", "-qm", `track ${n}`); };
  const merge = (branch) => git(c.at, "merge", "-q", "--no-ff", "-m", "join", branch);
  const left = (n, ...more) => run("leftover", "--dir", c.dir, "--key", "ALY-1", "--id", c.id, "--track", String(n), "--repo-copy", at(n), ...more);
  return { ...c, at, spec: c.at, record, track, make, work, merge, left, release: () => run("release", "--dir", c.dir, "--key", "ALY-1", "--id", c.id), list: () => run("list", "--dir", c.dir) };
}

for (const count of [1, 2, 4, 6]) test(`track: ${count} track copies of one claim are recorded, joined and removed`, (t) => {
  const c = tracked(t), claimFile = join(c.dir, "ALY-1.json"), before = readFileSync(claimFile);
  const numbers = Array.from({ length: count }, (_, i) => i + 1);
  for (const n of numbers) {
    const r = c.track({ branch: `bridge/aly-1-t${n}`, repo: c.spec });
    assert.deepEqual([r.exit, r.n, r.copy, r.branch, r.start], [0, n, c.at(n), `bridge/aly-1-t${n}`, c.head]);
    assert.deepEqual(r.make, ["git", "-C", c.spec, "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "worktree", "add", "--no-track", "-b", `bridge/aly-1-t${n}`, c.at(n), c.head]);
    assert.ok(!existsSync(c.at(n)), "recorded before the copy is made");
    sh(r.make);
    c.work(n);
  }
  assert.deepEqual(readFileSync(claimFile), before, "the claim file is unchanged");
  assert.deepEqual(c.list().tracks, numbers.map((n) => ({ key: "ALY-1", id: c.id, n, copy: c.at(n), branch: `bridge/aly-1-t${n}`, start: c.head, there: true })));
  for (const n of numbers) c.merge(`bridge/aly-1-t${n}`);
  const ofSpec = () => run("leftover", "--dir", c.dir, "--key", "ALY-1", "--id", c.id, "--repo-copy", c.spec, "--log-copy", c.saved, "--remote-head", git(c.spec, "rev-parse", "HEAD"));
  const blocked = ofSpec();
  keeps(blocked, "tracks");
  assert.deepEqual(blocked.reasons, [{ reason: "tracks", count, paths: numbers.map(c.at) }]);
  for (const n of numbers) {
    const r = c.left(n);
    assert.deepEqual([r.exit, r.verdict, r.reasons], [0, "removable", []]);
    assert.deepEqual(r.removeBranch, ["git", "-C", c.spec, "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "branch", "-d", `bridge/aly-1-t${n}`]);
    sh(r.remove); sh(r.removeBranch);
    assert.ok(!existsSync(c.at(n)));
  }
  assert.equal(git(c.main, "for-each-ref", "refs/heads/bridge/aly-1-t*"), "");
  assert.equal(ofSpec().exit, 0);
  assert.deepEqual(c.list().tracks.map((x) => x.there), numbers.map(() => false));
});

test("track: a number is never used twice, also after its copy is removed or was never made", (t) => {
  const c = tracked(t);
  c.make();
  git(c.main, "worktree", "remove", c.at(1));
  assert.equal(c.track({ branch: "b2" }).n, 2);
  assert.equal(c.track({ branch: "b3" }).n, 3);
  assert.equal(JSON.parse(readFileSync(c.record, "utf8")).version, 1);
  assert.equal(statSync(join(c.dir, "tracks")).mode & 0o777, 0o700);
});

test("track: whatever lies at a number, also a copy of an earlier claim of the spec, is left alone and its number skipped", (t) => {
  const c = tracked(t);
  put(c.at(1), "mine"); symlinkSync("nowhere", c.at(2)); put(join(dirname(c.at(1)), "notes.txt"), "x");
  assert.equal(c.make().n, 3);
  assert.equal(readFileSync(c.at(1), "utf8"), "mine");
  c.release();
  put(join(c.ws, "p.json"), '["src"]');
  const again = run("claim", "--dir", c.dir, "--key", "ALY-1", "--branch", "bridge/aly-1-y", "--copy", join(c.ws, "copies/ALY-1/other"), "--paths", join(c.ws, "p.json"));
  assert.equal(again.exit, 0, JSON.stringify(again));
  git(c.main, "worktree", "remove", c.at(3));
  assert.equal(c.track({ id: again.id, branch: "b4" }).n, 4, "the number of the earlier claim is not used again");
});

test("track: only the own running claim records a track", (t) => {
  const c = tracked(t);
  assert.deepEqual(why(c.track({ id: "0".repeat(32) })), [1, "wrong-id"]);
  assert.deepEqual(why(run("track", "--dir", c.dir, "--key", "ALY-2", "--id", c.id, "--repo", c.main, "--branch", "b", "--start", c.head)), [1, "no-claim"]);
  c.release();
  assert.deepEqual(why(c.track()), [1, "released"]);
  assert.ok(!existsSync(c.record));
});

for (const [name, reason, change] of [
  ["the tracks folder is a link", "link", (c) => { mkdirSync(join(c.ws, "real")); symlinkSync(join(c.ws, "real"), dirname(c.at(1))); }],
  ["a folder above it is a link", "link", (c) => { renameSync(join(c.ws, "copies"), join(c.ws, "real")); symlinkSync(join(c.ws, "real"), join(c.ws, "copies")); }],
  ["the branch is the claim's", "claim-branch", () => ({ branch: "bridge/aly-1-x" })],
  ["the branch exists in the repository", "branch-exists", () => ({ branch: "main" })],
  ["a branch lies below that name", "branch-exists", () => ({ branch: "bridge" })],
  ["the folder is no repository", "not-a-repository", (c) => ({ repo: join(c.ws, "missions") })],
  ["the repository does not have the start commit", "no-start", () => ({ start: "1".repeat(40) })],
]) test(`track: refused when ${name}`, (t) => {
  const c = tracked(t);
  assert.deepEqual(why(c.track(change(c) ?? {})), [1, reason]);
  assert.ok(!existsSync(c.record), "nothing is recorded");
});

test("track: a branch name is used once per claim, and wrong calls are told", (t) => {
  const c = tracked(t);
  assert.equal(c.track().exit, 0);
  assert.deepEqual(why(c.track()), [1, "branch-used"]);
  for (const branch of ["-x", "a..b", "a b", "a.lock", "HEAD"]) assert.equal(c.track({ branch }).exit, 2, branch);
  for (const start of ["HEAD", "main", c.head.slice(0, 12), `${c.head}\n`]) assert.equal(c.track({ branch: "b2", start }).exit, 2, start);
  assert.equal(c.track({ branch: "b2", repo: "shop-main" }).exit, 2);
});

for (const [name, spoil] of [
  ["not JSON", (c) => writeFileSync(c.record, "{")],
  ["of another shape", (c) => writeFileSync(c.record, JSON.stringify({ ...JSON.parse(readFileSync(c.record, "utf8")), extra: 1 }))],
  ["with a number twice", (c) => { const r = JSON.parse(readFileSync(c.record, "utf8")); writeFileSync(c.record, JSON.stringify({ ...r, tracks: [...r.tracks, r.tracks[0]] })); }],
  ["a link", (c) => { renameSync(c.record, join(c.ws, "real.json")); symlinkSync(join(c.ws, "real.json"), c.record); }],
  ["in a linked folder", (c) => { renameSync(dirname(c.record), join(c.ws, "real")); symlinkSync(join(c.ws, "real"), dirname(c.record)); }],
]) test(`track: a record file that is ${name} is refused, never overwritten, and shown`, (t) => {
  const c = tracked(t);
  c.make();
  spoil(c);
  const before = readFileSync(c.record, "utf8");
  assert.deepEqual(why(c.track({ branch: "b2" })), [1, "broken-tracks"]);
  assert.equal(readFileSync(c.record, "utf8"), before);
  assert.ok(c.list().broken.some((f) => f.startsWith("tracks")));
  keeps(c.left(1), "broken-tracks");
  keeps(c.ask(), "tracks");
  assert.deepEqual(c.release().tracksStillThere, [c.at(1)], "release works anyway");
});

test("claim: the repository folder cannot be named tracks", (t) => {
  const { ws, dir } = workspace(t);
  put(join(ws, "p.json"), '["a"]');
  for (const name of ["tracks", "Tracks"]) {
    const r = run("claim", "--dir", dir, "--key", "ALY-1", "--branch", "b", "--copy", join(ws, "copies/ALY-1", name), "--paths", join(ws, "p.json"));
    assert.equal(r.exit, 2, name);
    assert.match(r.error, /tracks/);
  }
});

test("list and release: claims without track copies are as before; a released claim shows the copies that stay", (t) => {
  const c = tracked(t);
  assert.deepEqual(c.list().tracks, []);
  c.make(); c.track({ branch: "b2" });
  const r = c.release();
  assert.deepEqual([r.exit, r.copyStillThere, r.tracksStillThere], [0, true, [c.at(1)]]);
  rmSync(c.spec, { recursive: true });
  assert.deepEqual(c.list().tracks.map((x) => [x.n, x.there]), [[1, true]]);
  const d = tracked(t);
  assert.deepEqual(d.release().tracksStillThere, []);
});

test("leftover: without a spec copy the answer stays `missing`", (t) => {
  const c = tracked(t);
  c.make();
  git(c.main, "worktree", "remove", "--force", c.spec);
  assert.deepEqual(c.ask().reasons.map((x) => x.reason), ["missing"]);
});

test("leftover --track: an unjoined track is kept; with the user's yes the copy goes and the branch stays", (t) => {
  const c = tracked(t);
  c.make(); c.work(1);
  keeps(c.left(1), "not-joined");
  const r = c.left(1, "--user-said-yes");
  assert.deepEqual([r.exit, r.verdict, r.removeBranch, r.branchStays], [0, "removable", undefined, "bridge/aly-1-t1"]);
  put(join(c.at(1), "t1.txt"), "not committed");
  keeps(c.left(1, "--user-said-yes"), "changed");
});

test("leftover --track: a copy still at its start commit is removable only when it holds nothing", (t) => {
  const c = tracked(t);
  c.make();
  assert.equal(c.left(1).exit, 0);
  put(join(c.at(1), "new.txt"), "x");
  keeps(c.left(1), "untracked");
  rmSync(join(c.at(1), "new.txt"));
  put(join(c.main, "s.txt"), "s"); git(c.main, "add", "-A"); git(c.main, "commit", "-qm", "not on the mission");
  c.make({ branch: "b2", start: git(c.main, "rev-parse", "HEAD") });
  const r = c.left(2);
  assert.deepEqual([r.exit, r.removeBranch, r.branchStays], [0, undefined, "b2"]);
});

test("leftover --track: the mission files of a track copy are unknown without a saved copy", (t) => {
  const c = tracked(t);
  c.make(); c.work(1); c.merge("bridge/aly-1-t1");
  put(join(c.at(1), ".allye/missions/aly-1/log.md"), "log");
  const r = c.left(1);
  keeps(r, "ignored");
  assert.deepEqual(r.reasons[0].paths, [".allye/missions/aly-1/log.md"]);
});

test("leftover --track: packages, loose commits and another branch count as for the spec copy", (t) => {
  const c = tracked(t);
  c.make(); c.work(1); c.merge("bridge/aly-1-t1");
  put(join(c.at(1), "node_modules/x/i.js"), "x");
  keeps(c.left(1), "ignored");
  assert.equal(c.left(1, "--allow", "node_modules").exit, 0);
  const tip = git(c.at(1), "rev-parse", "HEAD");
  git(c.at(1), "commit", "-q", "--allow-empty", "-m", "lost"); git(c.at(1), "reset", "-q", "--hard", tip);
  keeps(c.left(1, "--allow", "node_modules", "--user-said-yes"), "loose-commits");
  git(c.at(1), "checkout", "-q", "--detach");
  keeps(c.left(1), "head");
});

test("leftover --track: the branch command needs a checkout of the claim branch", (t) => {
  const c = tracked(t);
  c.make(); c.work(1); c.merge("bridge/aly-1-t1");
  git(c.spec, "checkout", "-q", "--detach");
  const r = c.left(1);
  assert.deepEqual([r.exit, r.removeBranch], [0, null]);
});

test("leftover --track: only the recorded copy of a recorded number, and no remote commit", (t) => {
  const c = tracked(t);
  c.make();
  keeps(c.left(2), "track");
  keeps(run("leftover", "--dir", c.dir, "--key", "ALY-1", "--id", c.id, "--track", "1", "--repo-copy", c.spec), "claim");
  for (const bad of [["--remote-head", c.head], ["--merged-head", c.head]]) assert.equal(c.left(1, ...bad).exit, 2, bad[0]);
  for (const n of ["0", "01", "1.5", "x"]) assert.equal(c.left(n).exit, 2, n);
  assert.equal(c.ask({}, "--user-said-yes").exit, 2);
  renameSync(c.at(1), join(c.ws, "real")); symlinkSync(join(c.ws, "real"), c.at(1));
  keeps(c.left(1), "link");
});

// --- what the copies share -----------------------------------------------------

test("shared: each shared part changes the hash, an unnamed branch does not, and no content is printed", (t) => {
  const c = copy(t), common = join(c.main, ".git");
  const ask = (repo = c.at) => { const r = run("shared", "--repo", repo, "--branch", "bridge/aly-1-x", "--branch", "main"); assert.equal(r.exit, 0, JSON.stringify(r)); return r; };
  let before = ask();
  assert.match(before.hash, /^[0-9a-f]{64}$/);
  assert.deepEqual(Object.keys(before.parts), ["config", "hooks", "info", "stash", "branches"]);
  assert.equal(ask(c.main).hash, before.hash, "the checkout and its copy see the same");
  const changes = (part, change) => {
    change();
    const now = ask();
    assert.notEqual(now.hash, before.hash, part);
    assert.deepEqual(Object.keys(now.parts).filter((p) => now.parts[p] !== before.parts[p]), [part]);
    before = now;
  };
  changes("config", () => git(c.main, "config", "user.secret", "never-printed"));
  changes("config", () => put(join(common, "config.worktree"), "[a]\n\tb = 1\n"));
  changes("hooks", () => put(join(common, "hooks/pre-commit"), "#!/bin/sh\necho never-printed\n"));
  changes("hooks", () => chmodSync(join(common, "hooks/pre-commit"), 0o755));
  changes("hooks", () => symlinkSync("one", join(common, "hooks/post-commit")));
  changes("hooks", () => { rmSync(join(common, "hooks/post-commit")); symlinkSync("two", join(common, "hooks/post-commit")); });
  changes("info", () => put(join(common, "info/exclude"), "x\n"));
  for (const text of ["one", "two"]) changes("stash", () => { put(join(c.main, "a.txt"), text); git(c.main, "stash", "push", "-q"); });
  changes("stash", () => git(c.main, "stash", "drop", "-q", "stash@{1}"));
  changes("branches", () => git(c.main, "commit", "-q", "--allow-empty", "-m", "moved"));
  git(c.main, "branch", "unnamed");
  assert.equal(ask().hash, before.hash);
  assert.doesNotMatch(JSON.stringify(ask()), /never-printed/);
  assert.equal(run("shared", "--repo", c.ws).exit, 1);
  assert.equal(run("shared", "--repo", c.main, "--branch", "a..b").exit, 2);
});

test("shared: a hooks folder set outside the repository config changes the hash", (t) => {
  const c = copy(t), home = join(c.ws, "home");
  const ask = () => JSON.parse(spawnSync(process.execPath, [SCRIPT, "shared", "--repo", c.main], { encoding: "utf8", env: { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, "x") } }).stdout);
  mkdirSync(home);
  const before = ask();
  put(join(home, ".gitconfig"), "[core]\n\thooksPath = /somewhere\n");
  assert.notEqual(ask().parts.hooks, before.parts.hooks);
});

// --- a workspace for harnesses without one ---------------------------------------

/** A home folder and a repository named `shop`; `ask` runs `workspace` there. */
function home(t) {
  const c = workspace(t), main = join(c.ws, "shop"), at = join(c.ws, "home");
  mkdirSync(main); mkdirSync(at, { mode: 0o700 });
  git(main, "init", "-q", "-b", "main"); git(main, "commit", "-q", "--allow-empty", "-m", "base");
  const ask = (repo = main, ...more) => {
    const r = spawnSync(process.execPath, [SCRIPT, "workspace", "--repo", repo, ...more], { encoding: "utf8", env: { ...process.env, HOME: at } });
    assert.equal(r.stderr, "");
    return { exit: r.status, ...JSON.parse(r.stdout) };
  };
  const name = `shop-${createHash("sha256").update(join(main, ".git")).digest("hex").slice(0, 8)}`;
  return { ...c, main, home: at, ask, folder: join(at, ".allye/workspaces", name) };
}

test("workspace: one private folder per repository, also for its linked worktrees, and a claim works in it", (t) => {
  const h = home(t), linked = join(h.ws, "elsewhere");
  git(h.main, "worktree", "add", "-q", "-b", "two", linked);
  const r = h.ask(h.main, "--key", "ALY-1");
  assert.deepEqual([r.exit, r.workspace, r.dir, r.copy], [0, h.folder, join(h.folder, "running"), join(h.folder, "copies/ALY-1/shop")]);
  for (const d of [".allye", ".allye/workspaces"]) assert.equal(statSync(join(h.home, d)).mode & 0o777, 0o700, d);
  assert.equal(statSync(h.folder).mode & 0o777, 0o700);
  const again = h.ask(linked);
  assert.deepEqual([again.workspace, again.copy], [h.folder, undefined]);
  put(join(h.ws, "p.json"), '["a"]');
  assert.equal(run("claim", "--dir", r.dir, "--key", "ALY-1", "--branch", "b", "--copy", r.copy, "--paths", join(h.ws, "p.json")).exit, 0);
});

for (const [name, reason, change] of [
  ["a part is a link", "link", (h) => { mkdirSync(join(h.ws, "real")); symlinkSync(join(h.ws, "real"), join(h.home, ".allye")); }],
  ["the folder itself is a link", "link", (h) => { mkdirSync(join(h.home, ".allye/workspaces"), { recursive: true }); symlinkSync(h.ws, h.folder); }],
  ["others can write a part", "writable", (h) => { mkdirSync(join(h.home, ".allye")); chmodSync(join(h.home, ".allye"), 0o770); }],
]) test(`workspace: refused when ${name}`, (t) => {
  const h = home(t);
  change(h);
  assert.deepEqual(why(h.ask()), [1, reason]);
});

test("workspace: never inside a checkout, and no repository folder named tracks", (t) => {
  const h = home(t);
  git(h.home, "init", "-q", "-b", "main");
  assert.deepEqual(why(h.ask(h.home)), [1, "inside-checkout"]);
  assert.ok(!existsSync(join(h.home, ".allye")), "nothing was made");
  const other = join(h.ws, "tracks");
  mkdirSync(other); git(other, "init", "-q");
  assert.deepEqual(why(h.ask(other, "--key", "ALY-1")), [1, "repository-name"]);
  assert.equal(h.ask(h.ws).exit, 1);
});

for (const [name, ...texts] of [
  ["a track copy is recorded before it is made", "`running track --key <KEY> --id <id> --repo <copy> --branch <branch> --start <commit>`", "then run exactly its `make`", "`tracks.md`"],
  ["track copies go before the spec copy", "`running leftover --key <KEY> --id <id> --track <n> --repo-copy <track copy>`", "Only then the spec copy"],
]) test(`parallel.md: ${name}`, () => { for (const x of texts) assert.ok(rules.includes(x), x); });
