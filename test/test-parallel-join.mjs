// A Commander that follows skills/bridge/references/tracks.md on real temporary repositories, with the real scripts
// as separate processes from a plugin copy outside them (ALY-328.4: AC-05, AC-06, AC-07, AC-14). "Engineers" are
// file writes. Nothing is kept between two Commanders except the log, `running list`, `tracks where` and git.
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = realpathSync(mkdtempSync(join(tmpdir(), "parallel-")));
after(() => rmSync(ROOT, { recursive: true, force: true }));
const PLUGIN = join(ROOT, "plugin");
for (const part of ["install", "skills/bridge", "crew"]) cpSync(fileURLToPath(new URL(`../${part}`, import.meta.url)), join(PLUGIN, part), { recursive: true });
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", XDG_CONFIG_HOME: join(ROOT, "config") };
delete ENV.NODE_TEST_CONTEXT;

// --- processes --------------------------------------------------------------

const sh = (file, args) => new Promise((done) => {
  execFile(file, args, { env: ENV, maxBuffer: 1 << 26 }, (e, stdout, stderr) => done({ exit: e ? e.code : 0, stdout, stderr }));
});
const PLAIN = ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false"];
async function git(repo, ...args) {
  const r = await sh("git", ["-C", repo, ...PLAIN, ...args]);
  assert.equal(r.exit, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}
async function script(name, ...args) {
  const r = await sh(process.execPath, [join(PLUGIN, "install", name), ...args]);
  return name === "bridge-check.mjs" ? r : { exit: r.exit, ...JSON.parse(r.stdout) };
}
const tracks = (...args) => script("tracks.mjs", ...args);
const running = (...args) => script("running.mjs", ...args);
const check = (...args) => script("bridge-check.mjs", ...args);
/** A command that a script gave, run exactly as given. */
async function given([file, ...args]) {
  const r = await sh(file, args);
  assert.equal(r.exit, 0, `${args.join(" ")}: ${r.stderr}`);
}
const ok = (r) => (assert.equal(r.exit, 0, JSON.stringify(r)), r);

// --- the repository and the spec ----------------------------------------------

const KEY = "ABC-1", BRANCH = "bridge/abc-1-many-tracks";
const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const TAP = 'console.log("# tests 1\\n# pass 1\\n# fail 0");\n';
const CHECKS = {
  "ok.js": TAP,
  // Green with one registry entry of a number, red with two: only the joined result shows it.
  "unique.js": `const fs = require("fs");\nconst all = fs.existsSync("reg") ? fs.readdirSync("reg").map((f) => fs.readFileSync("reg/" + f, "utf8")) : [];\nif (new Set(all).size !== all.length) process.exit(1);\n${TAP}`,
  // Needs a file that git ignores.
  "needs.js": `const fs = require("fs");\nif (fs.existsSync("src/t2/needs-gen") && !fs.existsSync("src/t2/gen.dat")) process.exit(1);\n${TAP}`,
  // On the open merge of track 2 it changes a tracked file, makes a new one and fails.
  "mutate.js": `const fs = require("fs");\nif (fs.existsSync(".git/MERGE_HEAD") && fs.existsSync("src/t2/new.txt")) { fs.writeFileSync("src/t2/keep.txt", "written by a check\\n"); fs.writeFileSync("made.log", "made by a check\\n"); process.exit(1); }\n${TAP}`,
};
/** What the Engineer of track n does: change, new, delete, rename, mode. It may be done again. */
const usual = (n) => [["write", `src/t${n}/keep.txt`, `changed by ${n}\n`], ["write", `src/t${n}/new.txt`, `new by ${n}\n`], ["rm", `src/t${n}/old.txt`], ["mv", `src/t${n}/name.txt`, `src/t${n}/renamed.txt`], ["chmod", `src/t${n}/run.sh`]];
function apply(dir, ops) {
  for (const [op, path, more] of ops) {
    const file = join(dir, path);
    if (op === "write") put(file, more);
    if (op === "rm") rmSync(file, { force: true });
    if (op === "mv" && existsSync(file)) renameSync(file, join(dir, more));
    if (op === "chmod") chmodSync(file, 0o755);
  }
}

/** A mission copy with `count` independent tasks. `spec` stands for what Allye and the Engineers give. */
async function world(count, { commands = ["node ok.js"], extra = {}, work = {}, correct = {}, finish = {} } = {}) {
  const root = mkdtempSync(join(ROOT, "w-")), repo = join(root, "repo"), W = join(root, "workspace"), M = join(repo, ".allye/missions/abc-1");
  mkdirSync(W);
  for (const [file, text] of Object.entries(CHECKS)) put(join(repo, file), text);
  put(join(repo, ".gitignore"), "gen.dat\n");
  put(join(repo, "shared.txt"), "one line\n");
  for (let n = 1; n <= count; n++) for (const f of ["keep.txt", "old.txt", "name.txt", "run.sh"]) put(join(repo, `src/t${n}/${f}`), `${f} of ${n}\n`);
  await git(root, "init", "-q", "-b", BRANCH, repo);
  for (const [k, v] of [["user.name", "t"], ["user.email", "t@example.invalid"], ["commit.gpgsign", "false"]]) await git(repo, "config", k, v);
  put(join(repo, ".git/info/exclude"), ".allye/missions/\n");
  await git(repo, "add", "-A");
  await git(repo, "commit", "-q", "-m", "base");
  mkdirSync(M, { recursive: true });
  const spec = { count, commands, extra, correct, finish, work: Object.fromEntries(Array.from({ length: count }, (_, i) => [i + 1, work[i + 1] ?? usual(i + 1)])) };
  return { root, repo, W, M, spec, dir: join(W, "running"), base: await git(repo, "rev-parse", "HEAD"), built: {}, truth: {} };
}

// --- the Commander -------------------------------------------------------------

class Stopped extends Error {}
class Ask extends Error {}

/** One conversation. `stop: [step, nth]` ends it after that step; `before` lets somebody else act at a step. */
function commander(w, { stop, before = {} } = {}) {
  const { repo, W, M, dir, spec } = w, file = join(M, "log.json"), memory = new Map(), seen = {};
  let log = existsSync(file) ? json(file) : null;
  const save = (event) => { if (event) log.journal.push(event); put(file, JSON.stringify(log, null, 1)); };
  async function at(step, t) {
    seen[step] = (seen[step] ?? 0) + 1;
    await before[step]?.(t);
    if (stop?.[0] === step && stop[1] === seen[step]) throw new Stopped(step);
  }
  const tip = (branch) => git(repo, "for-each-ref", "--format=%(objectname)", `refs/heads/${branch}`);
  const tree = async (copy) => { const r = await check("tree", "--repo", copy); assert.equal(r.exit, 0, r.stderr); return r.stdout; };
  const shared = async () => ok(await running("shared", "--repo", repo, ...[BRANCH, ...log.tracks.map((t) => t.branch)].flatMap((b) => ["--branch", b]))).hash;
  const missionHash = async (...expect) => {
    const r = await check("hash", "--mission", M, ...expect);
    assert.equal(r.exit, 0, r.stdout + r.stderr);
    return r.stdout.match(/sha256 (\w{64})/)[1];
  };

  /** `check run`, then lane and scan; `good` as join step 2 says. */
  async function checked(name, at_, base, allowed, more = {}) {
    const plan = join(M, `plan-${name}.json`), receipt = join(M, `receipt-${name}.json`);
    put(plan, JSON.stringify({ repo: at_, base, started: log.started, pluginHash: log.plugin, allowed, forbidden: [], commands: spec.commands.map((run) => ({ run, tests: true })), ...more }));
    const r = await check("run", "--plan", plan, "--receipt", receipt), sha = r.stdout.match(/receipt sha256 (\w{64})/)?.[1];
    assert.ok(sha, r.stdout + r.stderr);
    if (more.measure) return { peakMb: json(receipt).peakMb };
    const lane = await check("lane", "--repo", at_, "--base", base), scan = await check("scan", "--repo", at_, "--base", base);
    assert.equal(lane.exit, 0, lane.stderr);
    const good = [0, 3].includes(r.exit) && JSON.parse(lane.stdout).lane !== "sensitive" && scan.exit === 0;
    return { good, sha, file: receipt, receipt: json(receipt), output: r.stdout };
  }
  async function confirmed(c, at_) {
    const r = await check("confirm", "--receipt", c.file, "--sha", c.sha, "--repo", at_);
    assert.equal(r.exit, 0, r.stdout + r.stderr);
    return r.stdout.match(/receipt sha256 (\w{64})/)[1];
  }

  async function open() {
    if (log) return;
    const plugin = (await check("hash", "--plugin")).stdout.match(/sha256 (\w{64})/)[1];
    log = { started: new Date().toISOString(), plugin, base: w.base, head: w.base, claim: null, workspace: W, peakMb: null, places: null, tracks: [], journal: [] };
    save("open");
  }

  async function claim() {
    if (log.claim) return;
    const paths = join(M, "paths.json");
    put(paths, JSON.stringify(Array.from({ length: spec.count }, (_, i) => `src/t${i + 1}`)));
    log.claim = ok(await running("claim", "--dir", dir, "--key", KEY, "--branch", BRANCH, "--copy", join(W, "copies", KEY, "repo"), "--paths", paths)).id;
    save("claim");
  }

  async function plan() {
    if (log.planned) return;
    log.peakMb = (await checked("measure", repo, log.head, ["src"], { measure: true })).peakMb;
    const list = join(M, "tasks.json");
    put(list, JSON.stringify({ version: 1, tasks: Array.from({ length: spec.count }, (_, i) => ({ key: `${KEY}.${i + 1}`, status: "todo", dependsOn: [], files: [`src/t${i + 1}`], alone: null, risky: false, lane: "normal", docs: false })) }));
    const r = ok(await tracks("plan", "--tasks", list, "--repo", repo, "--harness", "claude-code", ...(log.peakMb ? ["--need", String(log.peakMb)] : [])));
    assert.equal(r.waves.length, 1);
    log.planned = r.waves[0].tracks.map((t) => ({ plan: t.n, tasks: t.tasks, files: t.files }));
    log.places = r.places.count;
    save("plan");
  }

  /** Before a wave, step 4. Each track is logged before its `make`: see the open questions of the report. */
  async function copies() {
    for (const p of log.planned) {
      let t = log.tracks.find((x) => x.plan === p.plan);
      if (t && (t.state !== "waiting" || existsSync(t.copy))) continue;
      let branch = `${BRANCH}-t${p.plan}`;
      const record = (b) => running("track", "--dir", dir, "--key", KEY, "--id", log.claim, "--repo", repo, "--branch", b, "--start", log.head);
      if (t) { // recorded, never made: the record cannot be taken again, and its number is used up
        assert.equal((await record(branch)).reasons[0].reason, "branch-used");
        assert.equal(await tip(branch), "");
        log.tracks = log.tracks.filter((x) => x !== t);
        branch += "-again";
      }
      const r = ok(await record(branch));
      t = { ...p, n: r.n, copy: r.copy, branch, start: r.start, state: "waiting", commit: null, join: null };
      log.tracks = [...log.tracks, t].sort((a, b) => a.plan - b.plan);
      save(`waiting ${t.plan}`);
      await at("recorded", t);
      await given(r.make);
      await at("copy", t);
    }
  }

  async function engineers() {
    const open_ = log.tracks.filter((t) => ["waiting", "building"].includes(t.state));
    if (!open_.length) return;
    const hashBefore = await shared(), places = log.places ?? open_.length;
    for (let i = 0; i < open_.length; i += places) {
      const batch = open_.slice(i, i + places);
      for (const t of batch) { t.state = "building"; save(`building ${t.plan}`); }
      const mission = await missionHash();
      await Promise.all(batch.map(async (t) => {
        await new Promise((done) => setImmediate(done)); // all are started before the first one writes
        apply(t.copy, spec.work[t.plan]);
        w.built[t.plan] = (w.built[t.plan] ?? 0) + 1;
      }));
      for (const t of batch) await keepTruth(t);
      await at("engineer");
      await missionHash("--expect", mission);
      for (const t of batch) {
        memory.set(t.plan, await tree(t.copy));
        t.state = "returned";
        save(`returned ${t.plan}`);
        await at("returned", t);
      }
    }
    assert.equal(await shared(), hashBefore, "what the copies share did not change");
  }

  /** The test's own record of what a track made, to prove later that nothing is lost. Not the Commander's. */
  async function keepTruth(t) {
    const names = (await sh("git", ["-C", t.copy, ...PLAIN, "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"])).stdout.split("\0").filter(Boolean).map((l) => l.slice(3));
    w.truth[t.plan] = Object.fromEntries(names.map((p) => [p, read(join(t.copy, p))]));
  }

  const allowed = (t) => [...t.files, ...(spec.extra[t.plan] ?? [])];

  /** Join steps 1 and 2. */
  async function checkTrack(t) {
    const head = await tip(t.branch);
    if (head !== t.start) assert.equal(await git(repo, "rev-list", "--parents", `${t.start}..${head}`), `${head} ${t.start}`, "exactly one commit on the start");
    else if (memory.has(t.plan)) assert.equal(await tree(t.copy), memory.get(t.plan));
    let c = await checked(`t${t.plan}`, t.copy, t.start, allowed(t));
    if (!c.good && spec.correct[t.plan]) { // the one correction round, to the same Engineer in its own copy
      w.refused = { [t.plan]: c.receipt, ...w.refused };
      apply(t.copy, spec.correct[t.plan]);
      await keepTruth(t);
      c = await checked(`t${t.plan}`, t.copy, t.start, allowed(t));
    }
    if (!c.good) { t.state = "stopped"; t.why = c.receipt.problems.join("; "); save(`stopped ${t.plan}`); return; }
    await at("checked", t);
    if (head === t.start) {
      await git(t.copy, "add", "-A");
      await git(t.copy, "commit", "-q", "-m", `track ${t.plan}`);
    }
    await at("committed", t);
    await confirmed(c, t.copy);
    Object.assign(t, { commit: await git(t.copy, "rev-parse", "HEAD"), receipt: c.sha, ignored: c.receipt.ignored });
    save(`track commit ${t.plan}`);
  }

  const joined = () => log.tracks.filter((t) => t.state === "joined");
  const checkJoined = (t) => checked(`join${t.plan}`, repo, log.base, [...joined(), t].flatMap(allowed));
  function done(t, commit) {
    Object.assign(t, { state: "joined", join: commit });
    log.head = commit;
    save(`joined ${t.plan}`);
  }

  /** Join step 5. The log keeps the failure: without it a resume would merge this track again. */
  async function failed(t, pair, why, c) {
    put(join(M, `joins/output-${t.plan}.txt`), `${why}\n${c?.output ?? ""}`);
    const changedByCheck = c?.receipt.problems.flatMap((p) => p.match(/^the code changed while the check was running: (.*)$/)?.[1].split(", ") ?? []) ?? [];
    const undo = () => tracks("undo", ...pair, "--save", join(M, "joins"));
    if (changedByCheck.length) {
      const plain = await undo();
      assert.deepEqual([plain.exit, plain.reasons[0].reason], [1, "changed"], "undo keeps what it was not told about");
    }
    const named = () => tracks("undo", ...pair, "--save", join(M, "joins"), ...changedByCheck.flatMap((p) => ["--made", p]));
    let r = await named();
    // Bug of tracks.mjs (see the `todo` test below): it puts a changed file back and then its own `merge --abort`
    // fails on the old file times. A `git status`, which refreshes the index, and the same call again get through.
    if (r.error === "git merge failed") { await git(repo, "status"); r = await named(); }
    ok(r);
    const saved = changedByCheck.length ? join(M, "joins", readdirSync(join(M, "joins")).find((f) => f.startsWith("undo-"))) : null;
    Object.assign(t, { state: "stopped", why, saved });
    save(`stopped ${t.plan}`);
  }

  /** Join steps 3 and 4, and what Resume says for a `join-start` without `joined`. */
  async function joinTrack(t) {
    if (!t.joinStart) {
      t.joinStart = { at: log.head, track: t.commit }; // "the last mission commit" of the log, never the current HEAD
      save(`join-start ${t.plan}`);
      await at("join-start", t);
    }
    const pair = ["--repo", repo, "--at", t.joinStart.at, "--track", t.joinStart.track];
    const now = ok(await tracks("where", ...pair)).state;
    if (now === "committed") {
      const c = await checkJoined(t);
      if (!c.good) return failed(t, pair, "check", c);
      await confirmed(c, repo);
      return done(t, await git(repo, "rev-parse", "HEAD"));
    }
    if (now === "open") ok(await tracks("undo", ...pair, "--save", join(M, "joins")));
    else if (now !== "not-begun") throw new Ask(now);
    const merge = await tracks("merge", ...pair, "--save", join(M, "joins"));
    if (merge.exit) {
      if (merge.reasons[0].reason !== "conflict") throw new Ask(merge.reasons[0].reason);
      t.conflict = merge;
      return failed(t, pair, "conflict");
    }
    await at("merged", t);
    const c = await checkJoined(t);
    if (!c.good) return failed(t, pair, "check", c);
    await at("passed", t);
    const made = ok(await tracks("commit", ...pair, "--message", `join track ${t.plan}`));
    await at("join-committed", t);
    await confirmed(c, repo);
    done(t, made.commit);
  }

  /** "Parallel work ends": one Engineer finishes a saved track in the mission copy, with its copy to read from. */
  async function finish(t) {
    apply(repo, spec.finish[t.plan](t.copy));
    const c = await checked(`finish${t.plan}`, repo, log.base, [...joined(), ...log.tracks.filter((x) => x.state === "replaced"), t].flatMap(allowed));
    assert.ok(c.good, c.output);
    await git(repo, "add", "-A");
    await git(repo, "commit", "-q", "-m", `finish track ${t.plan}`);
    await confirmed(c, repo);
    log.head = await git(repo, "rev-parse", "HEAD");
    const changed = async (to) => (await git(repo, "diff", "--name-only", "--no-renames", t.start, to)).split("\n");
    const mine = await changed(log.head);
    assert.deepEqual((await changed(t.commit)).filter((p) => !mine.includes(p)), [], "each path of the track is changed on the mission branch");
    Object.assign(t, { state: "replaced", join: log.head });
    save(`replaced ${t.plan}`);
  }

  /** Remove copies. A `replaced` track only with the user's yes. */
  async function remove(userSaidYes = []) {
    const kept = {};
    for (const t of log.tracks) {
      const yes = t.state === "replaced" && userSaidYes.includes(t.plan);
      if (t.state !== "joined" && !yes) continue;
      const r = await running("leftover", "--dir", dir, "--key", KEY, "--id", log.claim, "--track", String(t.n), "--repo-copy", t.copy, ...(yes ? ["--user-said-yes"] : []));
      if (r.verdict === "removable") {
        await given(r.remove);
        await at("removed", t);
        if (r.removeBranch) await given(r.removeBranch);
        await at("branch-removed", t);
      } else if (r.reasons[0].reason === "missing" && await tip(t.branch) && t.state === "joined") {
        await git(repo, "branch", "-q", "-d", t.branch); // no command is given for this: see the report
      } else kept[t.plan] = r.reasons.map((x) => x.reason);
    }
    return kept;
  }

  return {
    get log() { return log; },
    remove,
    /** Everything from wherever the log stands. */
    async run() {
      await open();
      // Resume: joined or replaced only if the logged commit is in the mission branch.
      for (const t of log.tracks) if (t.join) await git(repo, "merge-base", "--is-ancestor", t.join, BRANCH);
      await claim();
      assert.equal(ok(await running("list", "--dir", dir)).running[0].id, log.claim);
      await plan();
      await copies();
      await engineers();
      for (const t of log.tracks) if (t.state === "returned" && !t.commit) await checkTrack(t);
      for (const t of log.tracks) if (t.state === "returned") await joinTrack(t);
      for (const t of log.tracks) if (t.state === "stopped" && spec.finish[t.plan]) await finish(t);
      return this;
    },
  };
}

// --- proofs ----------------------------------------------------------------------

/** Mode and content of a file, or null when it is not there. */
function read(file) {
  return existsSync(file) ? `${lstatSync(file).mode & 0o111 ? "100755" : "100644"} ${readFileSync(file, "base64")}` : null;
}
async function inCommit(repo, commit, path) {
  const mode = (await git(repo, "ls-tree", commit, "--", path)).split(" ")[0];
  if (!mode) return null;
  const r = await sh("git", ["-C", repo, "show", `${commit}:${path}`]);
  return `${mode} ${Buffer.from(r.stdout).toString("base64")}`;
}
/** Each track's work is there byte for byte: in its track commit, which a branch still holds, or else in its copy. */
async function recoverable(w, log) {
  assert.equal(log.tracks.length, w.spec.count, "no track is lost");
  for (const t of log.tracks) {
    const truth = w.truth[t.plan];
    assert.ok(Object.keys(truth).length, `track ${t.plan} made something`);
    if (t.commit) assert.ok(await git(w.repo, "for-each-ref", "--contains", t.commit, "refs/heads"), `a branch holds track ${t.plan}`);
    for (const [path, want] of Object.entries(truth)) {
      assert.equal(t.commit ? await inCommit(w.repo, t.commit, path) : read(join(t.copy, path)), want, `track ${t.plan}: ${path}`);
    }
  }
}
/** Every commit on the first-parent line of the mission branch has a passed receipt of exactly its tree. */
async function onlyChecked(w, except = []) {
  const receipts = readdirSync(w.M).filter((f) => f.startsWith("receipt-")).map((f) => json(join(w.M, f))).filter((r) => r.status === "passed");
  const line = await git(w.repo, "rev-list", "--first-parent", `${w.base}..${BRANCH}`);
  for (const commit of line.split("\n").filter((c) => c && !except.includes(c))) {
    const tree = await git(w.repo, "rev-parse", `${commit}^{tree}`);
    assert.ok(receipts.some((r) => r.commit === commit && r.tree === tree), `no passed receipt for ${commit}`);
  }
}
const states = (log) => log.tracks.map((t) => t.state);
const merges = async (w) => (await git(w.repo, "log", "--first-parent", "--merges", "--format=%P", `${w.base}..${BRANCH}`)).split("\n").filter(Boolean).map((l) => l.split(" ")[1]);
const headOf = (w) => git(w.repo, "rev-parse", "HEAD");
const clean = async (w) => assert.equal(await git(w.repo, "status", "--porcelain"), "");

// --- cases ------------------------------------------------------------------------

describe("parallel tracks, from claim to removed copies", { concurrency: 8 }, () => {
  for (const count of [1, 2, 4, 6]) test(`${count} track(s): all are built, checked, joined and removed`, async () => {
    const w = await world(count), c = await commander(w).run();
    assert.deepEqual(states(c.log), Array(count).fill("joined"));
    assert.deepEqual(w.built, Object.fromEntries(c.log.tracks.map((t) => [t.plan, 1])));
    assert.deepEqual((await merges(w)).sort(), c.log.tracks.map((t) => t.commit).sort());
    await recoverable(w, c.log);
    await onlyChecked(w);
    for (let n = 1; n <= count; n++) for (const [path, want] of Object.entries(w.truth[n])) assert.equal(await inCommit(w.repo, "HEAD", path), want, path);
    assert.deepEqual(await c.remove(), {});
    for (const t of c.log.tracks) assert.deepEqual([existsSync(t.copy), await git(w.repo, "branch", "--list", t.branch)], [false, ""]);
    await recoverable(w, c.log);
    await clean(w);
  });

  test("a conflict in a file both tracks were wrongly allowed to change: the others join, one Engineer finishes it", async () => {
    const shared = (n) => [...usual(n), ["write", "shared.txt", `line of ${n}\n`]];
    const w = await world(3, {
      work: { 1: shared(1), 2: shared(2) }, extra: { 1: ["shared.txt"], 2: ["shared.txt"] },
      finish: { 2: (copy) => [...usual(2), ["write", "shared.txt", `line of 1\n${readFileSync(join(copy, "shared.txt"), "utf8")}`]] },
    });
    const c = await commander(w).run(), [, two] = c.log.tracks;
    assert.deepEqual(states(c.log), ["joined", "replaced", "joined"]);
    assert.deepEqual([two.conflict.reasons[0].paths, two.conflict.undone], [["shared.txt"], true]);
    assert.match(readFileSync(two.conflict.saved, "utf8"), /line of 2/);
    await recoverable(w, c.log);
    await onlyChecked(w);
    assert.deepEqual(await c.remove(), {});
    assert.ok(existsSync(two.copy), "a replaced copy stays without the user's yes");
    assert.deepEqual(await c.remove([2]), { 1: ["missing"], 3: ["missing"] });
    assert.deepEqual([existsSync(two.copy), await git(w.repo, "rev-parse", two.branch)], [false, two.commit]);
    await recoverable(w, c.log);
  });

  test("a check that fails only after joining: undo, the other tracks join, the saved one is replaced", async () => {
    const entry = (n) => [...usual(n), ["write", `reg/t${n}`, n === 3 ? "8\n" : "7\n"]];
    const w = await world(3, {
      commands: ["node unique.js"], work: { 1: entry(1), 2: entry(2), 3: entry(3) }, extra: { 1: ["reg/t1"], 2: ["reg/t2"], 3: ["reg/t3"] },
      finish: { 2: () => [...usual(2), ["write", "reg/t2", "9\n"]] },
    });
    const c = await commander(w).run(), [one, two, three] = c.log.tracks;
    assert.deepEqual(states(c.log), ["joined", "replaced", "joined"]);
    assert.deepEqual(await merges(w), [three.commit, one.commit]);
    assert.equal(two.why, "check");
    assert.match(readFileSync(join(w.M, "joins/output-2.txt"), "utf8"), /FAIL node unique\.js/);
    await recoverable(w, c.log);
    await onlyChecked(w);
    await clean(w);
  });

  test("a file outside the list: check run refuses, it is not joined, and it stays in the copy", async () => {
    const outside = [...usual(2), ["write", "extra.txt", "not mine\n"]];
    const w = await world(3, { work: { 2: outside } });
    const c = await commander(w).run(), [, two] = c.log.tracks;
    assert.deepEqual(states(c.log), ["joined", "stopped", "joined"]);
    assert.match(two.why, /path outside the task: extra\.txt/);
    assert.deepEqual([two.commit, existsSync(join(w.repo, "extra.txt"))], [null, false]);
    await recoverable(w, c.log);
    await onlyChecked(w);
    await c.remove();
    assert.ok(existsSync(join(two.copy, "extra.txt")));

    const x = await world(2, { work: { 2: outside }, correct: { 2: [["rm", "extra.txt"]] } });
    const d = await commander(x).run();
    assert.deepEqual([states(d.log), x.refused[2].status], [["joined", "joined"], "blocked"]);
    await recoverable(x, d.log);
    await onlyChecked(x);
  });

  test("an ignored file that a check needs: listed in the receipt, and the joined check fails without it", async () => {
    const w = await world(2, { commands: ["node needs.js"], work: { 2: [...usual(2), ["write", "src/t2/needs-gen", "yes\n"], ["write", "src/t2/gen.dat", "generated\n"]] } });
    // This Commander did not see that the check needs the file, so it goes on to the join.
    const c = await commander(w).run(), [, two] = c.log.tracks;
    assert.deepEqual(two.ignored, ["src/t2/gen.dat"]);
    assert.deepEqual([states(c.log), two.why], [["joined", "stopped"], "check"]);
    await recoverable(w, c.log);
    await onlyChecked(w);
    await clean(w);
    await c.remove();
    assert.equal(readFileSync(join(two.copy, "src/t2/gen.dat"), "utf8"), "generated\n");
    const r = await running("leftover", "--dir", w.dir, "--key", KEY, "--id", c.log.claim, "--track", String(two.n), "--repo-copy", two.copy, "--user-said-yes");
    assert.deepEqual([r.verdict, r.reasons.map((x) => x.reason)], ["keep", ["ignored"]]);
  });

  test("somebody else moved the mission branch: the merge is refused and nothing changes", async () => {
    const w = await world(2);
    let other;
    const move = async () => {
      if (other) return;
      put(join(w.repo, "other.txt"), "somebody else\n");
      await git(w.repo, "add", "-A");
      await git(w.repo, "commit", "-q", "-m", "not ours");
      other = await headOf(w);
    };
    await assert.rejects(commander(w, { before: { "join-start": move } }).run(), (e) => e instanceof Ask && e.message === "other");
    const log = json(join(w.M, "log.json"));
    const r = await tracks("merge", "--repo", w.repo, "--at", log.head, "--track", log.tracks[0].commit, "--save", join(w.M, "joins"));
    assert.deepEqual([r.exit, r.reasons[0].reason], [1, "not-ready"]);
    assert.deepEqual([await headOf(w), existsSync(join(w.repo, ".git/MERGE_HEAD"))], [other, false]);
    await clean(w);
    await recoverable(w, log);
    await onlyChecked(w, [other]);
  });

  test("a check that changes files on the open merge: undo needs --made and keeps them", async () => {
    const w = await world(3, { commands: ["node mutate.js"], finish: { 2: () => usual(2) } });
    const c = await commander(w).run(), [, two] = c.log.tracks;
    assert.deepEqual(states(c.log), ["joined", "replaced", "joined"]);
    assert.equal(readFileSync(join(two.saved, "files/made.log"), "utf8"), "made by a check\n");
    assert.equal(readFileSync(join(two.saved, "files/src/t2/keep.txt"), "utf8"), "written by a check\n");
    assert.equal(existsSync(join(w.repo, "made.log")), false);
    await recoverable(w, c.log);
    await onlyChecked(w);
    await clean(w);
  });

  // To be a plain test once `undo` calls `checkout-index` with `-u`.
  test("tracks undo takes back a merge in one call after a check changed a merged file", { todo: "install/tracks.mjs: checkout-index without -u" }, async () => {
    const w = await world(1);
    await git(w.repo, "checkout", "-q", "-b", "side");
    put(join(w.repo, "shared.txt"), "from the track\n");
    await git(w.repo, "commit", "-q", "-a", "-m", "track");
    const pair = ["--repo", w.repo, "--at", w.base, "--track", await headOf(w)], save = ["--save", join(w.M, "joins")];
    await git(w.repo, "checkout", "-q", BRANCH);
    ok(await tracks("merge", ...pair, ...save));
    await new Promise((done) => setTimeout(done, 1100)); // later than the second in which git wrote the index
    put(join(w.repo, "shared.txt"), "written by a check\n");
    ok(await tracks("undo", ...pair, ...save, "--made", "shared.txt"));
  });

  test("hooks that would change files run in no git command of the chain", async () => {
    const w = await world(2), marker = join(w.root, "hook-ran");
    const hooks = ["pre-commit", "prepare-commit-msg", "commit-msg", "post-commit", "post-checkout", "pre-merge-commit", "post-merge", "post-index-change", "reference-transaction"];
    for (const name of hooks) {
      const file = join(w.repo, ".git/hooks", name);
      put(file, `#!/bin/sh\necho ${name} >> '${marker}'\necho hook >> shared.txt\n`);
      chmodSync(file, 0o755);
    }
    assert.equal((await sh("git", ["-C", w.repo, "hook", "run", "pre-commit"])).exit, 0);
    assert.ok(existsSync(marker), "the hooks do run without the flags");
    rmSync(marker);
    writeFileSync(join(w.repo, "shared.txt"), "one line\n");
    const c = await commander(w).run();
    assert.deepEqual(await c.remove(), {});
    assert.deepEqual(states(c.log), ["joined", "joined"]);
    assert.equal(existsSync(marker), false, existsSync(marker) ? readFileSync(marker, "utf8") : "");
    await onlyChecked(w);
  });

  for (const [name, edit, state] of [
    ["not staged", async (w) => { put(join(w.repo, "shared.txt"), "my edit\n"); }, "open-changed"],
    ["staged", async (w) => { put(join(w.repo, "shared.txt"), "my edit\n"); await git(w.repo, "add", "shared.txt"); }, "other"],
  ]) test(`the user edits during an open merge (${name}): ${state}, nothing is undone`, async () => {
    const w = await world(2);
    await assert.rejects(commander(w, { stop: ["merged", 1], before: { merged: () => edit(w) } }).run(), Stopped);
    const head = await headOf(w);
    await assert.rejects(commander(w).run(), (e) => e instanceof Ask && e.message === state);
    const log = json(join(w.M, "log.json")), t = log.tracks[0];
    const pair = ["--repo", w.repo, "--at", t.joinStart.at, "--track", t.joinStart.track];
    assert.equal((await tracks("undo", ...pair, "--save", join(w.M, "joins"))).exit, 1);
    assert.equal(readFileSync(join(w.repo, "shared.txt"), "utf8"), "my edit\n");
    assert.deepEqual([await headOf(w), existsSync(join(w.repo, ".git/MERGE_HEAD"))], [head, true]);
    await recoverable(w, log);
  });

  // --- stop and resume ---
  let unbroken;
  const expected = () => (unbroken ??= world(2).then(async (w) => { await (await commander(w).run()).remove(); return git(w.repo, "rev-parse", "HEAD^{tree}"); }));
  for (const [what, ...stop] of [
    ["a track is recorded, its copy is not made", "recorded", 2],
    ["a copy is made", "copy", 2],
    ["the Engineers ended, nothing is logged", "engineer", 1],
    ["a return is logged", "returned", 2],
    ["a track is checked, not committed", "checked", 2],
    ["a track is committed, not logged", "committed", 2],
    ["join-start is logged, no merge", "join-start", 2],
    ["the merge is open", "merged", 2],
    ["the checks passed, no commit", "passed", 2],
    ["the merge is committed, not logged", "join-committed", 2],
    ["a joined copy is removed, its branch is not", "removed", 1],
    ["a joined copy and its branch are removed", "branch-removed", 1],
  ]) test(`stop and resume: ${what}`, async () => {
    const w = await world(2);
    await assert.rejects(async () => { await (await commander(w, { stop }).run()).remove(); }, Stopped);
    const c = await commander(w).run();
    await c.remove();
    assert.deepEqual(states(c.log), ["joined", "joined"]);
    assert.equal(await git(w.repo, "rev-parse", "HEAD^{tree}"), await expected());
    assert.deepEqual((await merges(w)).sort(), c.log.tracks.map((t) => t.commit).sort(), "each track is joined once");
    // Only a `building` track gets an Engineer again, in the same copy, as Resume says.
    assert.deepEqual(w.built, stop[0] === "engineer" ? { 1: 2, 2: 2 } : { 1: 1, 2: 1 });
    assert.equal(await git(w.repo, "branch", "--list", `${BRANCH}-t*`), "");
    await recoverable(w, c.log);
    await onlyChecked(w);
    await clean(w);
  });
});
