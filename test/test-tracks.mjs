// The tracks of a spec: waves and places, the user's maximum, and the merge of one track (ALY-328.2).
// Real temporary folders and repositories.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { availableMemory } from "../install/tracks.mjs";

process.env.GIT_CONFIG_GLOBAL = "/dev/null"; // the user's configuration does not change the results
process.env.GIT_CONFIG_NOSYSTEM = "1";
const SCRIPT = fileURLToPath(new URL("../install/tracks.mjs", import.meta.url));

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "tracks-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const read = (file) => readFileSync(file, "utf8");

/** Runs the script with its own configuration folder, so that no real file of the user counts. */
function cli(config, ...args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", env: { ...process.env, XDG_CONFIG_HOME: config } });
  return { exit: r.status, ...JSON.parse(r.stdout || "{}") };
}

// --- plan ---------------------------------------------------------------------

const K = (n) => `ABC-1.${n}`;
const task = (n, { deps = [], files = [`f${n}.js`], ...more } = {}) => ({ key: K(n), status: "todo", dependsOn: deps.map(K), files, alone: null, risky: false, lane: "normal", docs: false, ...more });

function spec(t) {
  const dir = temp(t), repo = join(dir, "repo"), config = join(dir, "config"), file = join(dir, "tasks.json");
  mkdirSync(repo);
  const plan = (tasks, ...args) => {
    writeFileSync(file, JSON.stringify({ version: 1, tasks }));
    return cli(config, "plan", "--tasks", file, "--repo", repo, ...(args.includes("--harness") || args.includes("--no-harness") ? args.filter((a) => a !== "--no-harness") : ["--harness", "claude-code", ...args]));
  };
  return { dir, repo, config, file, plan };
}
/** The waves as task numbers: "1>2 | 3" is one wave of two tracks. */
const shape = (r) => r.waves.map((w) => w.tracks.map((x) => x.tasks.map((k) => k.split(".")[1]).join(">")).join(" | "));
const waits = (r) => Object.fromEntries(r.waiting.map((w) => [w.key.split(".")[1], `${w.reason} ${w.by.map((k) => k.split(".")[1])}`.trim()]));

for (const n of [1, 2, 4, 6]) test(`plan: ${n} independent tasks are ${n} tracks`, (t) => {
  const r = spec(t).plan(Array.from({ length: n }, (_, i) => task(i + 1)));
  assert.equal(r.exit, 0, r.error);
  assert.deepEqual([r.waves.length, r.waves[0].tracks.length, r.engineers, r.waiting, r.blocked, r.one, r.docs], [1, n, n, [], [], null, null]);
  assert.deepEqual(r.waves[0].tracks[0], { n: 1, tasks: [K(1)], files: ["f1.js"] });
});

test("plan: a chain is one track, and a track ends before two tasks that can run together", (t) => {
  const s = spec(t);
  const chain = s.plan([task(1), task(2, { deps: [1] }), task(3, { deps: [2] })]);
  assert.deepEqual([shape(chain), chain.waiting], [["1>2>3"], []]);
  const r = s.plan([task(1), task(2, { deps: [1] }), task(3, { deps: [1] }), task(4, { deps: [2, 3] })]);
  assert.deepEqual(shape(r), ["1", "2 | 3", "4"]);
  assert.deepEqual(r.waves.map((w) => w.dispatch), [1, 2, 3]);
  assert.deepEqual(waits(r), { 2: "dependency 1", 3: "dependency 1", 4: "dependency 2,3" });
  assert.match(r.waiting[0].say, /ABC-1\.2 .*ABC-1\.1/);
});

test("plan: waves of one track that follow each other have the same dispatch", (t) => {
  const r = spec(t).plan([task(1), task(2, { deps: [1], risky: true }), task(3, { deps: [2] })]);
  assert.deepEqual([shape(r), r.waves.map((w) => w.dispatch)], [["1", "2", "3"], [1, 1, 1]]);
});

test("plan: a shared path makes the later task wait; two files of one folder do not clash", (t) => {
  const s = spec(t);
  const r = s.plan([task(1, { files: ["a.js"] }), task(2, { files: ["b.js"] }), task(3, { files: ["a.js", "b.js"] })]);
  assert.deepEqual([shape(r), waits(r)], [["1 | 2", "3"], { 3: "shared file 1,2" }]);
  for (const [a, b, clash] of [["src", "src/x.js", true], ["SRC/A.js", "src/a.js", true], ["é.js", "é.js", true], ["src/a.js", "src/b.js", false], ["src/api2", "src/api", false]]) {
    const x = s.plan([task(1, { files: [a] }), task(2, { files: [b] })]);
    assert.deepEqual(shape(x), clash ? ["1>2"] : ["1 | 2"], `${a} ${b}`);
  }
});

test("plan: the marker, risky, a sensitive lane and a missing lane result each run alone", (t) => {
  const s = spec(t);
  for (const more of [{ alone: "database" }, { risky: true }, { lane: "sensitive" }, { lane: null }]) {
    const r = s.plan([task(1), task(2, more), task(3), task(4, more)]);
    assert.deepEqual(shape(r), ["2", "4", "1 | 3"], JSON.stringify(more));
    assert.ok(r.waves[0].alone && r.waves[1].alone && !r.waves[2].alone);
    assert.deepEqual(waits(r), { 1: "runs alone 2", 3: "runs alone 2", 4: "runs alone" });
    assert.equal(r.engineers, 1);
  }
  // A task that runs alone never joins the track of the task it needs.
  assert.deepEqual(shape(s.plan([task(1), task(2, { deps: [1], risky: true })])), ["1", "2"]);
});

test("plan: an unclear or refused path makes the task run alone, with the reason", (t) => {
  const s = spec(t);
  mkdirSync(join(s.repo, "real"));
  symlinkSync("real", join(s.repo, "inside"));
  symlinkSync("..", join(s.repo, "out"));
  const bad = [[], ["/etc/x"], ["../x"], ["a/../b"], ["src/*.js"], ["a?"], ["{a,b}"], ["a\\b"], ["a\u200bb"], ["a\nb"], [".git/config"], ["sub/.GIT"], [".allye/missions/x/log.md"], [".Allye"], ["."], ["./"], ["~/x"], ["a//b"], ["other:src/a.js"], [7], ["inside/a.js"], ["INSIDE/a.js"], ["out/a.js"], ["ok.js", "../x"]];
  for (const files of bad) {
    const r = s.plan([task(1, { files }), task(2)]);
    assert.deepEqual(shape(r), ["1", "2"], JSON.stringify(files));
    assert.match(r.waves[0].alone, /^unclear files: /, JSON.stringify(files));
    assert.deepEqual(r.waves[0].tracks[0].files, []);
  }
  const later = s.plan([task(1), task(2, { deps: [1], files: ["out/x"] })]);
  assert.deepEqual(waits(later), { 2: "unclear files 1" });
  assert.match(later.waiting[0].say, /link/);
});

test("plan: the prefix of this app is removed and a trailing slash does not matter", (t) => {
  const s = spec(t);
  const r = s.plan([task(1, { files: ["shop:src/a.js", "./docs/"] })], "--app", "shop");
  assert.deepEqual(r.waves[0].tracks[0].files, ["docs", "src/a.js"]);
  assert.ok(!r.waves[0].alone);
});

test("plan: a cycle, an unknown dependency and what waits for them are blocked, never planned", (t) => {
  const r = spec(t).plan([task(1, { deps: [2] }), task(2, { deps: [1] }), task(3, { deps: [99] }), task(4, { deps: [3] }), task(5, { deps: [5] }), task(6)]);
  assert.deepEqual(shape(r), ["6"]);
  assert.deepEqual(r.blocked.map((b) => b.key), [1, 2, 3, 4, 5].map(K));
  assert.match(r.blocked[0].why, /cycle/); assert.match(r.blocked[2].why, /unknown.*ABC-1\.99/); assert.match(r.blocked[3].why, /ABC-1\.3/); assert.match(r.blocked[4].why, /cycle/);
  assert.deepEqual(r.waiting, []);
});

test("plan: the docs task is in no track, and what needs it waits", (t) => {
  const s = spec(t);
  const r = s.plan([task(1), task(2, { docs: true, deps: [1] }), task(3, { deps: [2] }), task(4, { deps: [3] })]);
  assert.deepEqual([shape(r), r.docs, r.blocked], [["1"], K(2), []]);
  assert.deepEqual(waits(r), { 3: "dependency 2", 4: "dependency 3" });
});

test("plan: only done and cancelled tasks are met", (t) => {
  const r = spec(t).plan([task(1, { status: "done" }), task(2, { status: "cancelled" }), task(3, { status: "in_review" }), task(4, { status: "in_progress" }), task(5, { deps: [1, 2] }), task(6, { deps: [3] })]);
  assert.deepEqual(shape(r), ["3>6 | 4 | 5"]);
});

test("plan: a track that others wait for starts first, then the longest chain, then the lowest number", (t) => {
  const s = spec(t);
  // 3 is waited for (with 4); 5>6 is a chain of two; 1 and 2 are single.
  const r = s.plan([task(1), task(2), task(3), task(4), task(5), task(6, { deps: [5] }), task(7, { deps: [3, 4] })]);
  assert.deepEqual(shape(r), ["3 | 4 | 5>6 | 1 | 2", "7"]);
});

test("plan: the same tasks in another order give the same answer", (t) => {
  const s = spec(t);
  const tasks = [task(1), task(2, { files: ["x", "y"] }), task(10, { deps: [1, 2] }), task(3, { files: ["y"] }), task(4, { risky: true })];
  const a = s.plan(tasks), b = s.plan([...tasks].reverse().map((x) => ({ ...x, dependsOn: [...x.dependsOn].reverse(), files: [...x.files].reverse() })));
  assert.deepEqual(a, b);
});

test("plan: a wrong shape is a wrong call", (t) => {
  const s = spec(t);
  for (const bad of [[task(1), task(1)], [task(1, { status: "open" })], [{ ...task(1), key: "1" }], [{ ...task(1), extra: 1 }], [task(1, { lane: { sensitive: false } })], [task(1, { lane: "high" })], [task(1, { lane: "" })], [task(1, { risky: "no" })], [{ ...task(1), files: "a" }], [task(1, { docs: true }), task(2, { docs: true })], [{ ...task(1), dependsOn: [1] }], [task(1, { alone: true })], [null]]) {
    assert.equal(s.plan(bad).exit, 2, JSON.stringify(bad));
  }
  writeFileSync(s.file, "{");
  assert.equal(cli(s.config, "plan", "--tasks", s.file, "--repo", s.repo).exit, 2);
  assert.equal(cli(s.config, "plan", "--repo", s.repo).exit, 2);
  writeFileSync(s.file, JSON.stringify({ version: 2, tasks: [] }));
  assert.equal(cli(s.config, "plan", "--tasks", s.file, "--repo", s.repo).exit, 2);
  for (const args of [["--max", "0"], ["--max", "x"], ["--need", "0"], ["--lost", "-1"]]) assert.equal(s.plan([task(1)], ...args).exit, 2, args.join(" "));
});

const four = [1, 2, 3, 4].map((n) => task(n));

test("plan: more tracks than places wait for a place, said per task", (t) => {
  const s = spec(t);
  const r = s.plan(four, "--max", "2");
  assert.deepEqual([r.engineers, r.places.count, r.places.by, r.places.user, r.places.harness], [2, 2, "user", 2, 64]);
  assert.deepEqual(r.waves[0].tracks.map((x) => x.waits), [undefined, undefined, "limit", "limit"]);
  assert.deepEqual(waits(r), { 3: "limit 1,2", 4: "limit 1,2" });
});

test("plan: one Engineer gives one track per wave and one dispatch, and says why", (t) => {
  const s = spec(t), tasks = [task(1), task(2), task(3, { risky: true })];
  for (const [args, why] of [[["--one"], "user"], [["--max", "1"], "user"], [["--harness", "pi"], "harness"], [["--harness", "cursor"], "harness"], [["--harness", "nobody"], "harness"], [["--no-harness"], "harness"], [["--harness", "claude-code", "--harness", "pi"], "harness"], [["--harness", "claude-code", "--need", "1000000000"], "memory"]]) {
    const r = s.plan(tasks, ...args);
    assert.deepEqual([r.exit, shape(r), r.waves.map((w) => w.dispatch), r.one, r.engineers, r.places.count], [0, ["3", "1>2"], [1, 1], why, 1, 1], args.join(" "));
  }
  assert.match(s.plan(tasks, "--no-harness").places.note, /harness/);
});

// --- the choice before a wave (ALY-330): the script only applies it -----------

const once = (r) => r.waves[0].tracks.flatMap((x) => x.tasks).sort();

test("plan --together: all tiny, all large and mixed; every task stays in exactly one track", (t) => {
  const s = spec(t), tasks = [task(1), task(2), task(3), task(4, { deps: [3] }), task(5), task(6, { deps: [1, 2] })];
  const free = s.plan(tasks);
  assert.deepEqual([shape(free), free.engineers, free.possible], [["1 | 2 | 3>4 | 5", "6"], 4, 4]);
  const cases = [
    [["all"], ["1>2>3>4>5", "6"], 1],
    [[`${K(5)},${K(1)}`], ["1>5 | 2 | 3>4", "6"], 3],
    [[`${K(2)},${K(4)}`], ["1 | 2>3>4 | 5", "6"], 3],
    [[`${K(2)},${K(3)}`, `${K(5)},${K(1)}`], ["1>5 | 2>3>4", "6"], 2],
  ];
  for (const [choice, waves, engineers] of cases) {
    const r = s.plan(tasks, ...choice.flatMap((c) => ["--together", c]));
    assert.deepEqual([r.exit, shape(r), r.engineers, r.possible], [0, waves, engineers, 4], choice.join(" "));
    assert.deepEqual(once(r), once(free));
    assert.equal(r.waves[0].tracks.length, engineers);
  }
  const one = s.plan(tasks, "--together", "all");
  assert.deepEqual([one.waves.map((w) => w.dispatch), one.one, one.waves[0].tracks[0].files], [[1, 1], null, ["f1.js", "f2.js", "f3.js", "f4.js", "f5.js"]]);
  assert.equal(one.say[0], "1 Engineer builds ABC-1.1, then ABC-1.2, then ABC-1.3, then ABC-1.4, then ABC-1.5.");
});

test("plan --together: a maximum, the harness, memory and lost places stay the upper bound", (t) => {
  const s = spec(t), pair = ["--together", `${K(1)},${K(4)}`];
  const max = s.plan(four, "--max", "2", ...pair);
  assert.deepEqual([shape(max), max.engineers, max.possible, max.waves[0].tracks.map((x) => x.waits)], [["1>4 | 2 | 3"], 2, 2, [undefined, undefined, "limit"]]);
  const fits = s.plan(four, "--max", "3", ...pair);
  assert.deepEqual([fits.engineers, fits.possible, fits.say.some((l) => /^Only/.test(l))], [3, 3, false]);
  assert.equal(s.plan(four, "--harness", "openbot", "--lost", "1", ...pair).places.count, 3, "lost places count from the wave without the choice");
  for (const args of [["--harness", "pi"], ["--one"], ["--max", "3", "--lost", "2"], ["--harness", "claude-code", "--need", "1000000000"]]) {
    const { waves, engineers, possible, places } = s.plan(four, ...args, ...pair), plain = s.plan(four, ...args);
    assert.deepEqual({ waves, engineers, possible, count: places.count }, { waves: plain.waves, engineers: 1, possible: 1, count: 1 }, args.join(" "));
  }
});

test("plan --together: a wrong choice is refused with the reason and without a plan", (t) => {
  const s = spec(t), tasks = [task(1), task(2, { deps: [1] }), task(3), task(4), task(5, { deps: [3, 4] })];
  const bad = [
    [[`${K(1)},${K(5)}`], /1\.5 is not in the first wave/], [[`${K(1)},${K(9)}`], /1\.9 is not in the first wave/],
    [[`${K(1)},${K(3)}`, `${K(2)},${K(4)}`], /1\.2 is named more than once/], [[`${K(1)},${K(2)}`], /named more than once/], [[`${K(1)},${K(1)}`], /named more than once/],
    [[K(1)], /only one track/], [["all", "all"], /stands alone/], [["all", `${K(1)},${K(3)}`], /stands alone/], [[`all,${K(1)}`], /not a task key/],
    [[""], /not a task key/], [[`${K(1)},`], /"" is not a task key/], [["a\u001b[2J,b"], /"a\\u\{?0*1b\}?\[2J" is not a task key/i],
  ];
  for (const [choice, why] of bad) {
    const r = s.plan(tasks, ...choice.flatMap((c) => ["--together", c]));
    assert.deepEqual([r.exit, r.ok, r.waves, r.reasons?.[0].reason], [1, false, undefined, "together"], JSON.stringify(choice));
    assert.match(r.reasons[0].say, why);
  }
  for (const [name, one] of [["a chain", [task(1), task(2, { deps: [1] })]], ["a sensitive task", [task(1, { risky: true }), task(2), task(3)]], ["nothing open", [task(1, { status: "done" })]]]) {
    const r = s.plan(one, "--together", "all");
    assert.deepEqual([r.exit, r.waves], [1, undefined], name);
    assert.match(r.reasons[0].say, /no two tracks/);
  }
});

test("plan: without a readable table of harnesses one Engineer builds", (t) => {
  const s = spec(t), bare = join(s.dir, "bare");
  for (const f of ["tracks", "running"]) put(join(bare, `install/${f}.mjs`), read(fileURLToPath(new URL(`../install/${f}.mjs`, import.meta.url))));
  writeFileSync(s.file, JSON.stringify({ version: 1, tasks: [task(1), task(2)] }));
  for (const table of [null, "broken", '{"harnesses":[]}']) {
    if (table) put(join(bare, "crew/harnesses.json"), table);
    const r = spawnSync(process.execPath, [join(bare, "install/tracks.mjs"), "plan", "--tasks", s.file, "--repo", s.repo, "--harness", "codex"], { encoding: "utf8", env: { ...process.env, XDG_CONFIG_HOME: s.config } });
    const found = JSON.parse(r.stdout);
    assert.deepEqual([r.status, found.engineers, found.one], [0, 1, "harness"], r.stdout);
    assert.match(found.places.note, /table of harnesses is missing or broken/);
  }
});

test("plan: the strictest of two harness entries counts, and no stated limit is none", (t) => {
  const s = spec(t);
  const none = s.plan(four, "--harness", "openbot");
  assert.deepEqual([none.places.count, none.places.by, none.engineers], [null, null, 4]);
  assert.equal(s.plan(four, "--harness", "openbot", "--harness", "claude-code").places.count, 64);
  assert.equal(s.plan(four, "--harness", "claude-code", "--harness", "omp").places.count, 32);
});

test("plan: places from memory, and every lost helper takes one away, never below one", (t) => {
  const s = spec(t);
  const unknown = s.plan(four);
  assert.equal(unknown.places.memory, null); assert.match(unknown.places.note, /memory/);
  const some = s.plan(four, "--need", "0.001");
  assert.ok(some.places.memory > 4); assert.equal(some.places.count, 64); assert.equal(some.places.by, "harness");
  assert.equal(s.plan(four, "--max", "3", "--lost", "1").places.count, 2);
  assert.equal(s.plan(four, "--max", "3", "--lost", "9").places.count, 1);
  assert.equal(s.plan(four, "--harness", "openbot", "--lost", "1").places.count, 3, "with no limit, from the widest wave");
});

test("plan: the saved maximum counts, --max wins over it, and a broken file means one", (t) => {
  const s = spec(t);
  assert.equal(cli(s.config, "max", "--set", "3").exit, 0);
  assert.deepEqual([s.plan(four).places.count, s.plan(four).places.by], [3, "user"]);
  assert.equal(s.plan(four, "--max", "4").places.count, 4);
  writeFileSync(join(s.config, "allye/engineers.json"), "{}");
  const broken = s.plan(four);
  assert.deepEqual([broken.places.count, broken.one], [1, "user"]); assert.match(broken.places.note, /engineers\.json/);
});

test("plan: says in plain words who builds what, what waits and why, and once why fewer start", (t) => {
  const s = spec(t);
  const r = s.plan([task(1), task(2), task(3, { deps: [1, 2] }), task(4, { deps: [1, 2] }), task(5, { docs: true })]);
  assert.deepEqual(r.say, [
    "2 Engineers build at the same time: one builds ABC-1.1; one builds ABC-1.2.",
    "ABC-1.3 and ABC-1.4 wait until ABC-1.1 and ABC-1.2 are done.",
    "ABC-1.5 writes the documentation at the end.",
  ]);
  assert.equal(s.plan([task(1), task(2, { deps: [1] })]).say[0], "1 Engineer builds ABC-1.1, then ABC-1.2.");
  const limits = [[["--max", "2"], /only 2 Engineers.*maximum you set/i], [["--one"], /only 1 Engineer.*you asked/i], [["--harness", "pi"], /only 1 Engineer.*tool that runs/i], [["--harness", "claude-code", "--need", "1000000000"], /only 1 Engineer.*memory/i]];
  for (const [args, why] of limits) {
    const x = s.plan(four, ...args);
    assert.equal(x.say.filter((l) => why.test(l)).length, 1, `${args.join(" ")} ${x.say.join(" ")}`);
  }
  assert.ok(!s.plan(four).say.some((l) => /only \d/i.test(l)));
  const all = s.plan([task(1, { lane: null }), task(2, { files: [] }), task(3, { lane: "sensitive" }), task(4, { deps: [4] }), task(5, { deps: [99] }), task(6, { files: ["a"] }), task(7, { files: ["a"] })], "--max", "1").say.join(" ");
  assert.doesNotMatch(all, /track|wave|lane|harness|dependenc|dispatch/i);
  assert.match(all, /ABC-1\.4/); assert.match(all, /ABC-1\.5/);
});

test("form: explains the tasks file, and its example is a valid plan", (t) => {
  const s = spec(t), r = cli(s.config, "form");
  assert.equal(r.exit, 0);
  assert.deepEqual(Object.keys(r.fields), ["version", "key", "status", "dependsOn", "files", "alone", "risky", "lane", "docs"]);
  assert.ok(Object.values(r.fields).every((v) => typeof v === "string" && v.length < 200));
  assert.equal(r.example.tasks.length, 2);
  assert.equal(s.plan(r.example.tasks).exit, 0);
  assert.equal(cli(s.config, "form", "--x").exit, 2);
});

test("plan: 50 tasks in under a second", (t) => {
  const s = spec(t);
  const tasks = Array.from({ length: 50 }, (_, i) => task(i + 1, { deps: i > 3 ? [i - 2, i - 3] : [], files: Array.from({ length: 40 }, (_, j) => `src/m${(i * 7 + j) % 300}/f.js`) }));
  const start = Date.now(), r = s.plan(tasks);
  assert.equal(r.exit, 0, r.error);
  assert.ok(Date.now() - start < 1000, `${Date.now() - start} ms`);
});

test("available memory: Linux, the limit of a container, macOS, and unknown", () => {
  const files = (set) => (file) => { if (!(file in set)) throw Object.assign(new Error("none"), { code: "ENOENT" }); return set[file]; };
  const linux = { "/proc/meminfo": "MemTotal: 9000 kB\nMemAvailable:    4000 kB\n" };
  assert.equal(availableMemory({ platform: "linux", read: files(linux) }), 4000 * 1024);
  const v2 = { ...linux, "/proc/self/cgroup": "0::/a/b\n", "/sys/fs/cgroup/a/memory.max": "3000000\n", "/sys/fs/cgroup/a/memory.current": "2000000\n", "/sys/fs/cgroup/a/memory.stat": "anon 1\ninactive_file 500000\n", "/sys/fs/cgroup/a/b/memory.max": "max\n" };
  assert.equal(availableMemory({ platform: "linux", read: files(v2) }), 1500000);
  const v1 = { ...linux, "/proc/self/cgroup": "5:cpu:/\n4:memory:/c\n", "/sys/fs/cgroup/memory/c/memory.limit_in_bytes": "2000000", "/sys/fs/cgroup/memory/c/memory.usage_in_bytes": "1500000", "/sys/fs/cgroup/memory/c/memory.stat": "total_inactive_file 100000\n" };
  assert.equal(availableMemory({ platform: "linux", read: files(v1) }), 600000);
  const vm = "Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free: 10.\nPages active: 99.\nPages inactive: 20.\nPages speculative: 3.\nPages purgeable: 4.\n";
  assert.equal(availableMemory({ platform: "darwin", run: () => vm }), 37 * 16384);
  assert.equal(availableMemory({ platform: "darwin", run: () => "?" }), null);
  assert.equal(availableMemory({ platform: "linux", read: files({}) }), null);
  assert.equal(availableMemory({ platform: "win32", read: files(linux) }), null);
});

// --- the user's maximum ----------------------------------------------------------

test("max: none, set, read and clear, in a private file", (t) => {
  const config = temp(t), file = join(config, "allye/engineers.json");
  assert.deepEqual(cli(config, "max"), { exit: 0, ok: true, max: null });
  assert.deepEqual(cli(config, "max", "--set", "3"), { exit: 0, ok: true, max: 3 });
  assert.deepEqual(JSON.parse(read(file)), { version: 1, max: 3 });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(statSync(dirname(file)).mode & 0o777, 0o700);
  assert.equal(cli(config, "max").max, 3);
  assert.deepEqual(cli(config, "max", "--clear"), { exit: 0, ok: true, max: null });
  assert.ok(!existsSync(file));
  assert.equal(cli(config, "max", "--clear").exit, 0);
  for (const args of [["--set", "0"], ["--set", "1.5"], ["--set", "2", "--clear"]]) assert.equal(cli(config, "max", ...args).exit, 2, args.join(" "));
});

test("max: a file that is not exactly this is broken: one Engineer, and it is not touched", (t) => {
  const config = temp(t), file = join(config, "allye/engineers.json"), other = join(temp(t), "x.json");
  put(other, '{"version":1,"max":5}');
  const cases = [
    () => put(file, "no"), () => put(file, '{"version":1,"max":0}'), () => put(file, '{"version":1,"max":2,"x":1}'), () => put(file, '{"version":2,"max":2}'),
    () => { put(file, '{"version":1,"max":2}'); chmodSync(file, 0o644); },
    () => { mkdirSync(dirname(file), { recursive: true }); symlinkSync(other, file); },
    () => mkdirSync(file, { recursive: true }),
  ];
  for (const make of cases) {
    rmSync(file, { recursive: true, force: true });
    make(); if (statSync(file).isFile() && !read(file).includes('"max":2}')) chmodSync(file, 0o600);
    const r = cli(config, "max");
    assert.deepEqual([r.exit, r.max, typeof r.broken], [0, 1, "string"], String(make));
    assert.equal(cli(config, "max", "--clear").exit, 1); assert.equal(cli(config, "max", "--set", "4").exit, 1);
    assert.ok(existsSync(file));
  }
  assert.equal(read(other), '{"version":1,"max":5}');
});

test("max: a file inside a checkout of the repository does not count and is not written", (t) => {
  const r = repo(t), config = join(r.dir, "local");
  const set = cli(config, "max", "--set", "3", "--repo", r.dir);
  assert.equal(set.exit, 1); assert.ok(!existsSync(join(config, "allye/engineers.json")));
  put(join(config, "allye/engineers.json"), '{"version":1,"max":3}'); chmodSync(join(config, "allye/engineers.json"), 0o600);
  assert.deepEqual([cli(config, "max", "--repo", r.dir).max, cli(config, "max").max], [1, 3]);
});

// --- the merge of one track ------------------------------------------------------

function repo(t, start = { "a.txt": "a\n", "b.txt": "b\n", ".gitignore": "*.log\nmission/\n" }) {
  const root = temp(t), dir = join(root, "repo"), save = join(root, "save"), config = join(root, "config");
  mkdirSync(dir); mkdirSync(save);
  const git = (...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "-q", "-b", "main"); git("config", "user.name", "t"); git("config", "user.email", "t@example.invalid"); git("config", "commit.gpgsign", "false");
  const commit = (files, remove = []) => {
    for (const p of remove) unlinkSync(join(dir, p));
    for (const [p, s] of Object.entries(files)) put(join(dir, p), s);
    git("add", "-A"); git("commit", "-qm", "c", "--allow-empty"); return git("rev-parse", "HEAD");
  };
  return { root, dir, save, config, git, commit, base: commit(start) };
}
/** A mission branch at `at` and a track commit beside it, both after one base. */
function pair(t, track = { "new.txt": "n\n", "a.txt": "A\n" }, mine = { "mine.txt": "m\n" }, remove = []) {
  const r = repo(t);
  r.git("checkout", "-q", "-b", "track"); const theirs = r.commit(track, remove);
  r.git("checkout", "-q", "main"); const at = r.commit(mine);
  const common = ["--repo", r.dir, "--at", at, "--track", theirs];
  const go = (name, ...more) => cli(r.config, name, ...common, ...more);
  const untouched = () => { assert.equal(r.git("rev-parse", "HEAD"), at); assert.equal(r.git("status", "--porcelain"), ""); assert.ok(!existsSync(join(r.dir, ".git/MERGE_HEAD"))); };
  return { ...r, at, track: theirs, go, untouched, merge: () => go("merge", "--save", r.save), where: () => go("where"), join: () => go("commit", "--message", "join the track"), undo: (...more) => go("undo", "--save", r.save, ...more) };
}

test("merge, commit, where and undo: the state after each step", (t) => {
  const r = pair(t);
  assert.deepEqual([r.where().state, r.undo().state], ["not-begun", "not-begun"]);
  r.untouched();
  const merged = r.merge();
  assert.deepEqual([merged.exit, merged.state], [0, "open"], JSON.stringify(merged));
  assert.equal(r.where().state, "open");
  assert.equal(r.git("rev-parse", "HEAD"), r.at);
  assert.equal(r.undo().exit, 0); r.untouched();
  assert.equal(r.merge().exit, 0);
  const c = r.join();
  assert.equal(c.exit, 0, JSON.stringify(c));
  assert.equal(r.git("rev-list", "--parents", "-1", "HEAD"), `${c.commit} ${r.at} ${r.track}`);
  assert.equal(r.git("log", "-1", "--format=%s"), "join the track");
  assert.equal(r.where().state, "committed");
  const undone = r.undo();
  assert.equal(undone.exit, 0, JSON.stringify(undone)); r.untouched();
  assert.equal(r.where().state, "not-begun");
});

test("merge: refused and nothing changed for a dirty copy, hidden files, another commit, a detached head or a running operation", (t) => {
  const cases = {
    untracked: (r) => put(join(r.dir, "x.txt"), "x"),
    edited: (r) => put(join(r.dir, "b.txt"), "B\n"),
    hidden: (r) => { r.git("update-index", "--assume-unchanged", "b.txt"); put(join(r.dir, "b.txt"), "B\n"); },
    skipped: (r) => r.git("update-index", "--skip-worktree", "b.txt"),
    detached: (r) => r.git("checkout", "-q", "--detach"),
    moved: (r) => r.commit({ "later.txt": "1" }),
    busy: (r) => put(join(r.dir, ".git/CHERRY_PICK_HEAD"), `${r.base}\n`),
  };
  for (const [name, spoil] of Object.entries(cases)) {
    const r = pair(t); spoil(r);
    const head = r.git("rev-parse", "HEAD"), status = r.git("status", "--porcelain"), x = r.merge();
    assert.equal(x.exit, 1, `${name} ${JSON.stringify(x)}`);
    assert.deepEqual([r.git("rev-parse", "HEAD"), r.git("status", "--porcelain")], [head, status], name);
    assert.ok(!existsSync(join(r.dir, ".git/MERGE_HEAD")), name);
  }
});

test("merge: a file that is in the way of an added path, also an ignored one, stays as it is", (t) => {
  for (const [added, there] of [["x.log", "x.log"], ["X.log", "x.log"], ["logs.log/a.txt", "logs.log"], ["Dir.log/a.txt", "dir.log"]]) {
    const r = repo(t);
    r.git("checkout", "-q", "-b", "track"); put(join(r.dir, added), "theirs\n"); r.git("add", "-f", added); r.git("commit", "-qm", "t"); const track = r.git("rev-parse", "HEAD");
    r.git("checkout", "-q", "main"); put(join(r.dir, there), "mine, ignored\n");
    const x = cli(r.config, "merge", "--repo", r.dir, "--at", r.base, "--track", track, "--save", r.save);
    assert.deepEqual([x.exit, x.reasons[0].reason], [1, "in-the-way"], added);
    assert.equal(read(join(r.dir, there)), "mine, ignored\n");
    assert.equal(r.git("status", "--porcelain"), "");
  }
});

test("merge: a track that replaces a file with a folder, or changes only the case of a name, is joined", (t) => {
  for (const [name, track] of [["folder", { "a.txt/in.txt": "x\n" }], ["case", { "A.txt": "a\n" }]]) {
    const r = pair(t, track, { "mine.txt": "m\n" }, ["a.txt"]);
    const x = r.merge();
    assert.equal(x.exit, 0, `${name} ${JSON.stringify(x)}`);
    assert.equal(r.undo().exit, 0, name); r.untouched();
  }
});

test("merge: unknown, unrelated or already joined commits are refused", (t) => {
  const r = pair(t);
  const call = (at, track) => cli(r.config, "merge", "--repo", r.dir, "--at", at, "--track", track, "--save", r.save);
  assert.equal(call("HEAD", r.track).exit, 2);
  assert.equal(call(r.at, "0".repeat(40)).exit, 1);
  assert.equal(call(r.at, r.base).reasons[0].reason, "already-joined");
  r.git("checkout", "-q", "--orphan", "alone"); const alone = r.commit({ "o.txt": "o" }); r.git("checkout", "-q", "main");
  assert.equal(call(r.at, alone).reasons[0].reason, "unrelated");
});

test("merge and commit: no hook of the repository runs", (t) => {
  for (const path of [".git/hooks", "custom-hooks"]) {
    const r = pair(t), mark = join(r.root, "ran");
    for (const name of ["pre-merge-commit", "pre-commit", "prepare-commit-msg", "commit-msg", "post-commit", "post-merge", "post-checkout", "post-index-change", "reference-transaction"]) {
      const hook = path === ".git/hooks" ? join(r.dir, path, name) : join(r.root, path, name);
      put(hook, `#!/bin/sh\necho ${name} >> "${mark}"\nexit 1\n`); chmodSync(hook, 0o755);
    }
    if (path !== ".git/hooks") r.git("config", "core.hooksPath", join(r.root, path));
    assert.equal(r.merge().exit, 0); assert.equal(r.join().exit, 0); assert.equal(r.undo().exit, 0);
    assert.ok(!existsSync(mark), existsSync(mark) ? read(mark) : "");
  }
});

test("merge: a configured merge driver or filter for a changed path is refused and does not run", (t) => {
  for (const [attribute, key] of [["merge=mine", "merge.mine.driver"], ["filter=mine", "filter.mine.smudge"]]) {
    const r = pair(t, { "a.txt": "A\n" }), mark = join(r.root, "ran");
    put(join(r.dir, ".git/info/attributes"), `a.txt ${attribute}\n`); r.git("config", key, `touch "${mark}"`);
    const x = r.merge();
    assert.deepEqual([x.exit, x.reasons[0].reason], [1, "driver"], attribute);
    r.untouched(); assert.ok(!existsSync(mark));
  }
});

test("merge: a rename is not guessed", (t) => {
  const long = "1\n2\n3\n4\n5\n6\n7\n8\n";
  const r = repo(t, { "old.txt": long });
  r.git("checkout", "-q", "-b", "track"); const track = r.commit({ "old.txt": long.replace("1", "one") });
  r.git("checkout", "-q", "main"); r.git("mv", "old.txt", "new.txt"); const at = r.commit({});
  const x = cli(r.config, "merge", "--repo", r.dir, "--at", at, "--track", track, "--save", r.save);
  assert.deepEqual([x.exit, x.reasons[0].reason], [1, "conflict"]);
  assert.equal(read(join(r.dir, "new.txt")), long);
});

test("merge: a result that rename guesses would give differently is refused, not committed", (t) => {
  const long = "1\n2\n3\n4\n5\n6\n7\n8\n";
  const r = repo(t, { "old.txt": long });
  r.git("checkout", "-q", "-b", "track"); r.git("mv", "old.txt", "one.txt"); const track = r.commit({});
  r.git("checkout", "-q", "main"); r.git("mv", "old.txt", "two.txt"); const at = r.commit({});
  const x = cli(r.config, "merge", "--repo", r.dir, "--at", at, "--track", track, "--save", r.save);
  assert.deepEqual([x.exit, x.undone, r.git("status", "--porcelain"), r.git("rev-parse", "HEAD")], [1, true, "", at], JSON.stringify(x));
});

test("merge: a conflict is listed, saved and undone", (t) => {
  const r = pair(t, { "a.txt": "theirs\n" }, { "a.txt": "mine\n" });
  const x = r.merge();
  assert.deepEqual([x.exit, x.reasons, x.undone], [1, [{ reason: "conflict", paths: ["a.txt"] }], true]);
  r.untouched();
  assert.match(read(x.saved), /theirs/);
  assert.equal(dirname(dirname(x.saved)), r.save);
});

test("merge: --save must be a real folder that git does not see", (t) => {
  const r = pair(t);
  for (const save of [join(r.root, "no/such"), r.dir, join(r.dir, ".git"), join(r.dir, "seen")]) assert.equal(r.go("merge", "--save", save).exit, 1, save);
  symlinkSync(r.save, join(r.root, "link"));
  assert.equal(r.go("merge", "--save", join(r.root, "link")).exit, 1);
  r.untouched();
  assert.ok(!existsSync(join(r.dir, "seen")) && !existsSync(join(r.root, "no")));
  mkdirSync(join(r.dir, "mission"));
  const joins = join(r.dir, "mission/joins"); // missing, ignored, and its parent is a real folder: created
  assert.equal(r.go("merge", "--save", joins).exit, 0);
  assert.ok(statSync(joins).isDirectory());
  assert.equal(r.go("undo", "--save", join(r.dir, "mission/undone")).exit, 0);
  symlinkSync(r.save, join(r.dir, "mission/linked"));
  assert.equal(r.go("merge", "--save", join(r.dir, "mission/linked/x")).exit, 1, "a link as parent");
  assert.ok(!existsSync(join(r.save, "x")));
});

test("an open merge with edits of the user is neither committed nor undone, and the edits stay", (t) => {
  for (const staged of [false, true]) {
    const r = pair(t);
    r.merge();
    put(join(r.dir, "b.txt"), "my edit\n"); if (staged) r.git("add", "b.txt");
    const w = r.where();
    assert.equal(w.state, staged ? "other" : "open-changed");
    if (!staged) assert.deepEqual([w.changed, w.made], [["b.txt"], []]);
    assert.equal(r.join().exit, 1);
    const u = r.undo();
    assert.equal(u.exit, 1, JSON.stringify(u));
    assert.equal(read(join(r.dir, "b.txt")), "my edit\n");
    assert.ok(existsSync(join(r.dir, ".git/MERGE_HEAD")));
    assert.deepEqual(readdirSync(r.save), []);
  }
});

test("undo: files that a check changed or made are saved first and then undone, only when all are named", (t) => {
  const r = pair(t);
  r.merge();
  put(join(r.dir, "b.txt"), "by the check\n"); put(join(r.dir, "new.txt"), "rewritten\n"); unlinkSync(join(r.dir, "mine.txt"));
  put(join(r.dir, "out/report.txt"), "made\n"); symlinkSync("../b.txt", join(r.dir, "out/link")); put(join(r.dir, "out/keep.log"), "ignored\n");
  const names = ["b.txt", "new.txt", "mine.txt", "out/report.txt", "out/link"];
  const w = r.where();
  assert.deepEqual([w.state, w.changed.sort(), w.made.sort()], ["open-changed", ["b.txt", "mine.txt", "new.txt"], ["out/link", "out/report.txt"]]);
  const part = r.undo(...names.slice(1).flatMap((n) => ["--made", n]));
  assert.deepEqual([part.exit, part.reasons[0].paths], [1, ["b.txt"]]);
  assert.equal(read(join(r.dir, "b.txt")), "by the check\n");
  const u = r.undo(...names.flatMap((n) => ["--made", n]));
  assert.equal(u.exit, 0, JSON.stringify(u)); r.untouched();
  assert.equal(dirname(u.saved), r.save);
  assert.equal(read(join(u.saved, "files/b.txt")), "by the check\n");
  assert.equal(read(join(u.saved, "files/out/report.txt")), "made\n");
  assert.match(read(join(u.saved, "changes.diff")), /by the check/);
  assert.equal(read(join(r.dir, "out/keep.log")), "ignored\n");
  assert.ok(!existsSync(join(r.dir, "out/report.txt")));
});

test("undo: an ignored file where the merge removed one is not overwritten", (t) => {
  const r = pair(t, { ".gitignore": "*.log\nmission/\nb.txt\n" }, { "mine.txt": "m\n" }, ["b.txt"]);
  r.merge();
  put(join(r.dir, "b.txt"), "ignored now\n");
  for (const step of ["open", "committed"]) {
    const u = r.undo();
    assert.deepEqual([u.exit, u.reasons[0].reason], [1, "in-the-way"], step);
    assert.equal(read(join(r.dir, "b.txt")), "ignored now\n");
    if (step === "open") assert.equal(r.join().exit, 0);
  }
});

test("undo: a pushed commit, a later commit or another merge stays", (t) => {
  const r = pair(t);
  r.merge(); const c = r.join();
  r.git("update-ref", "refs/remotes/origin/main", c.commit);
  const pushed = r.undo();
  assert.deepEqual([pushed.exit, pushed.reasons[0].reason], [1, "pushed"]);
  assert.equal(r.git("rev-parse", "HEAD"), c.commit);
  r.git("update-ref", "-d", "refs/remotes/origin/main");
  const later = r.commit({ "z.txt": "z" });
  assert.equal(r.where().state, "other");
  const u = r.undo();
  assert.deepEqual([u.exit, u.reasons[0].reason], [1, "not-this-merge"]);
  assert.equal(r.git("rev-parse", "HEAD"), later);

  const o = pair(t);
  o.git("merge", "-q", "--no-commit", "--no-ff", o.track); // then it is not this merge any more
  put(join(o.dir, ".git/MERGE_HEAD"), `${o.base}\n`);
  assert.equal(o.undo().exit, 1);
  assert.equal(read(join(o.dir, "new.txt")), "n\n");
});

test("commit: needs a message and an open merge", (t) => {
  const r = pair(t);
  assert.equal(r.join().exit, 1);
  assert.equal(r.go("commit").exit, 2);
  assert.equal(r.go("nothing").exit, 2);
});

test("undo: an ignored file that lies where a check moved a tracked file away is never lost", (t) => {
  for (const [name, change, place] of [
    ["a folder in the place of a file", (r) => { unlinkSync(join(r.dir, "a.txt")); put(join(r.dir, "a.txt/user.log"), "mine\n"); }, "a.txt/user.log"],
    ["an ignored file in the place of a folder", (r) => { rmSync(join(r.dir, "x.log"), { recursive: true }); put(join(r.dir, "x.log"), "mine\n"); }, "x.log"],
  ]) {
    const r = pair(t, { "a.txt": "A\n", "n.txt": "n\n" }, { "mine.txt": "m\n" });
    if (place === "x.log") { r.git("checkout", "-q", "track"); put(join(r.dir, "x.log/f"), "f\n"); r.git("add", "-f", "x.log/f"); r.git("commit", "-qm", "f"); r.track = r.git("rev-parse", "HEAD"); r.git("checkout", "-q", "main"); }
    const go = (cmd, ...more) => cli(r.config, cmd, "--repo", r.dir, "--at", r.at, "--track", r.track, ...more);
    assert.equal(go("merge", "--save", r.save).state, "open", name);
    change(r);
    const now = go("where");
    const u = go("undo", "--save", r.save, ...[...(now.changed ?? []), ...(now.made ?? [])].flatMap((p) => ["--made", p]));
    assert.deepEqual([u.exit, u.reasons[0].reason], [1, "in-the-way"], `${name}: ${JSON.stringify(u)}`);
    assert.equal(read(join(r.dir, place)), "mine\n", name);
  }
});

test("where and undo: an amended join commit is not ours", (t) => {
  const r = pair(t);
  r.merge(); r.join();
  put(join(r.dir, "user.txt"), "mine\n"); r.git("add", "-A"); r.git("commit", "-q", "--amend", "--no-edit");
  const head = r.git("rev-parse", "HEAD");
  assert.equal(r.where().state, "other");
  assert.deepEqual([r.undo().exit, r.git("rev-parse", "HEAD"), read(join(r.dir, "user.txt"))], [1, head, "mine\n"]);
});

test("plan: a saved maximum that cannot be read is told as that, and a joined task is not planned again", (t) => {
  const s = spec(t), file = join(s.config, "allye/engineers.json"), two = [task(1), task(2)];
  put(file, "broken");
  assert.match(s.plan(two).say.join(" "), /only 1 Engineer.*your saved maximum cannot be read/i);
  assert.match(s.plan(two, "--max", "1").say.join(" "), /maximum you set/);
  unlinkSync(file);
  // Task 1 waits for CI in Allye; the mission joined it, so the file says done.
  const next = [{ ...task(1), status: "done" }, task(2, { deps: [1] }), task(3)];
  assert.deepEqual(shape(s.plan(next)), ["2 | 3"]);
  assert.match(cli(s.config, "form").fields.status, /already joined or checked, whatever Allye says/);
});

test("undo: a changed file with a configured filter is refused, and the filter does not run", (t) => {
  const r = pair(t), ran = join(r.root, "filter-ran");
  assert.equal(r.merge().state, "open");
  put(join(r.dir, ".git/info/attributes"), "a.txt filter=mine\n");
  r.git("config", "filter.mine.smudge", `sh -c 'touch "${ran}"; cat'`);
  put(join(r.dir, "a.txt"), "by a check\n");
  const u = r.undo("--made", "a.txt");
  assert.deepEqual([u.exit, u.reasons[0].reason, u.reasons[0].paths], [1, "driver", ["a.txt"]], JSON.stringify(u));
  assert.deepEqual([existsSync(ran), read(join(r.dir, "a.txt")), existsSync(join(r.dir, ".git/MERGE_HEAD"))], [false, "by a check\n", true]);
});
