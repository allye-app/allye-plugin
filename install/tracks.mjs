#!/usr/bin/env node
// tracks: which tasks of one spec are built at the same time, and the merge of one finished track.
// Offline, no dependencies. It reads no credentials, runs git without a shell and runs no hook of the repository.
//
//   plan   --tasks <file> --repo <dir> [--app <name>] [--harness <id>]... [--max <n>] [--need <MB>] [--lost <n>] [--one]
//          [--together <task>,<task>... | all]...
//            waves and tracks in order, what waits and why, and the places. It writes nothing.
//            tasks: see `form`; `say` holds plain sentences for the user
//            --together: one Engineer gets the tracks of the first wave that hold these tasks, or `all` of them;
//            `possible`: how many Engineers the rules allow at once in that wave without this choice
//   form     what the tasks file holds, field by field, with an example
//   max    [--set <n> | --clear] [--repo <dir>]        the user's saved maximum of Engineers
//   merge  --repo <mission copy> --at <commit> --track <commit> --save <dir>     merges, does not commit
//   commit --repo <dir> --at <commit> --track <commit> --message <text>          commits that open merge
//   where  --repo <dir> --at <commit> --track <commit>    not-begun, open, open-changed, committed or other
//   undo   --repo <dir> --at <commit> --track <commit> --save <dir> [--made <path>]...
//            takes back exactly this merge; --made names each file a check changed or made: saved first
//            it knows only a push that refs/remotes records: after any other push, ask
// --save is created when it is missing and its parent is a real folder.
//
// One JSON object on stdout. Exit: 0 done, 1 refused, 2 wrong call.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { cli, CONTROL, git, KEY, matches, need, options, readJson, SHA, stat, usage, within, writeWhole } from "./running.mjs";

const TASK = /^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]{0,8}\.[1-9][0-9]{0,8}$/;
const STATUS = ["todo", "in_progress", "in_review", "done", "cancelled"];
const LANES = ["small", "normal", "sensitive", null]; // what `bridge-check lane --planned` prints as "lane"
const refuse = (...reasons) => ({ ok: false, reasons });
const object = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const exactly = (x, keys) => object(x) && Object.keys(x).sort().join() === [...keys].sort().join();
const fold = (p) => p.normalize("NFC").toLowerCase(); // some file systems see one file here
const printed = (s) => JSON.stringify(s).replace(new RegExp(CONTROL.source, "gu"), (c) => `\\u{${c.codePointAt(0).toString(16)}}`);

function whole(o, name, least) {
  if (o[name] === undefined) return undefined;
  const n = Number(o[name]);
  if (!/^\d{1,9}$/.test(o[name]) || n < least) throw usage(`--${name} must be a whole number from ${least}`);
  return n;
}

// --- the tasks -------------------------------------------------------------------

const FIELDS = {
  version: "Always 1; the file is {version, tasks}.",
  key: "The task key, such as ABC-1.2.",
  status: `One of ${STATUS.join(", ")}; only done and cancelled are finished. Also done here: a task already joined or checked, whatever Allye says.`,
  dependsOn: "The keys of the tasks that must be finished before this one.",
  files: "The files and folders the task may change, from the root of the repository.",
  alone: 'The reason after "Runs alone:" in the notes of the task, or null.',
  risky: "true when the plan lists the task as risky, else false.",
  lane: 'The "lane" that `bridge-check lane --planned` prints for the files: small, normal or sensitive; null when there is none.',
  docs: "true only for the task that writes the documentation at the end.",
};
const example = (key, more) => ({ key, status: "todo", dependsOn: [], files: ["src/list.js"], alone: null, risky: false, lane: "normal", docs: false, ...more });
function form(args) {
  options(args, {});
  return { ok: true, fields: FIELDS, example: { version: 1, tasks: [example("ABC-1.1"), example("ABC-1.2", { dependsOn: ["ABC-1.1"], files: ["db/schema.sql"], alone: "database", lane: "sensitive" })] } };
}

function readTasks(file) {
  const data = readJson(file);
  if (!exactly(data, ["version", "tasks"]) || data.version !== 1 || !Array.isArray(data.tasks)) throw usage('the tasks file is {"version":1,"tasks":[...]}');
  const tasks = new Map();
  for (const t of data.tasks) {
    if (!exactly(t, ["key", "status", "dependsOn", "files", "alone", "risky", "lane", "docs"]) || !matches(TASK, t.key) || !STATUS.includes(t.status)
      || !Array.isArray(t.dependsOn) || !t.dependsOn.every((k) => matches(TASK, k)) || !Array.isArray(t.files) || !(t.alone === null || typeof t.alone === "string")
      || typeof t.risky !== "boolean" || !LANES.includes(t.lane) || typeof t.docs !== "boolean") {
      throw usage(`not a task of the expected shape: ${printed(t?.key ?? null)}`);
    }
    if (tasks.has(t.key)) throw usage(`the task ${t.key} is listed twice`);
    tasks.set(t.key, t);
  }
  if ([...tasks.values()].filter((t) => t.docs).length > 1) throw usage("more than one docs task");
  return tasks;
}

/** By spec key, then by task number. */
function byNumber(a, b) {
  const x = a.split(/[-.]/), y = b.split(/[-.]/);
  return x[0] !== y[0] ? (x[0] < y[0] ? -1 : 1) : x[1] - y[1] || x[2] - y[2];
}

/** One planned path as it may be used, or why not. Nothing is corrected by guessing. */
function plannedFile(given, repo, app) {
  const no = (why) => ({ why: `${why}: ${printed(given)}` });
  if (typeof given !== "string" || !given || given.length > 500) return no("not a path");
  if (CONTROL.test(given)) return no("a control or invisible character");
  let path = given;
  const prefix = path.match(/^([A-Za-z0-9._-]+):(.*)$/);
  if (prefix) {
    if (app === undefined || fold(prefix[1]) !== fold(app)) return no("a path of another app");
    path = prefix[2];
  }
  path = path.replace(/^\.\//, "").replace(/\/+$/, "");
  if (path.includes("\\")) return no("a backslash");
  if (/[*?{}]|^!/.test(path)) return no("a pattern");
  if (isAbsolute(given) || isAbsolute(path) || path.startsWith("~") || /^[A-Za-z0-9._-]+:/.test(path)) return no("not relative to the repository");
  const parts = path.split("/");
  if (parts.some((s) => s === "" || s === "." || s === ".." || /^\s|[\s.]$/.test(s))) return no("the root of the repository, \"..\" or an odd name");
  const low = fold(path);
  if (parts.some((s) => fold(s) === ".git")) return no("inside .git");
  if (low === ".allye" || low === ".allye/missions" || low.startsWith(".allye/missions/")) return no("the mission state");
  // Every existing part, whatever its case: a link on the way can lead into another task or out of the repository.
  let folders = [repo];
  for (const part of parts) {
    const next = [];
    for (const folder of folders) {
      let names;
      try { names = readdirSync(folder); } catch (e) { if (e.code === "ENOTDIR" || e.code === "ENOENT") continue; return no("a folder that cannot be read"); }
      for (const name of names.filter((n) => fold(n) === fold(part))) {
        const full = join(folder, name);
        if (stat(full)?.isSymbolicLink()) {
          let out = true;
          try { out = !within(realpathSync(full), repo); } catch { /* a link to nothing */ }
          return no(out ? "a link that leaves the repository" : "a link on the way");
        }
        next.push(full);
      }
    }
    folders = next;
  }
  return { path };
}

// --- waves (D-15) ------------------------------------------------------------

/** What each task may run with, its order, and what can never be planned. */
function prepare(tasks, repo, app) {
  const keys = [...tasks.keys()].sort(byNumber), met = (k) => ["done", "cancelled"].includes(tasks.get(k)?.status);
  const open = keys.filter((k) => !met(k) && !tasks.get(k).docs);
  const deps = new Map(open.map((k) => [k, [...new Set(tasks.get(k).dependsOn)].filter((d) => !met(d)).sort(byNumber)]));

  // Dependency order, the lowest number first among equals. What never gets its turn is not planned.
  const order = [], done = new Set();
  for (let next; (next = open.find((k) => !done.has(k) && deps.get(k).every((d) => done.has(d))));) { order.push(next); done.add(next); }
  const reaches = (from, to, seen = new Set()) => (deps.get(from) ?? []).some((d) => d === to || (!seen.has(d) && seen.add(d) && reaches(d, to, seen)));
  const blocked = new Map(), docsWait = new Map();
  for (const k of open.filter((x) => !done.has(x))) {
    const unknown = deps.get(k).find((d) => !tasks.has(d));
    if (reaches(k, k)) blocked.set(k, "it is in a dependency cycle");
    else if (unknown) blocked.set(k, `unknown dependency ${unknown}`);
  }
  for (let more = true; more;) {
    more = false;
    for (const k of open) {
      if (done.has(k) || blocked.has(k)) continue;
      const behind = deps.get(k).find((d) => blocked.has(d));
      if (behind) { blocked.set(k, `it waits for ${behind}, which cannot be planned`); more = true; }
    }
  }
  // Only the docs task is left to wait for: it is built at the end, so these wait and are not planned.
  for (const k of open) if (!done.has(k) && !blocked.has(k)) docsWait.set(k, deps.get(k).filter((d) => !done.has(d)));

  const info = new Map(order.map((k) => {
    const t = tasks.get(k), checked = t.files.map((f) => plannedFile(f, repo, app));
    const unclear = t.files.length ? checked.find((c) => c.why)?.why : "no files are named";
    const files = unclear ? [] : [...new Set(checked.map((c) => c.path))].sort();
    const alone = unclear ? `unclear files: ${unclear}` : t.alone !== null ? "it is marked to run alone" : t.risky ? "it is listed as risky"
      : !t.lane ? "how much review it needs is not known" : t.lane === "sensitive" ? "it touches a sensitive part" : null;
    const all = new Set(files.map(fold)), above = new Set([...all].flatMap((f) => f.split("/").slice(0, -1).map((_, i, p) => p.slice(0, i + 1).join("/"))));
    return [k, { files, unclear, alone, all, above, real: deps.get(k), shared: [] }];
  }));
  return { order, info, blocked, docsWait };
}

/** One path equals a path of the other or lies inside it (BR-01). */
const clash = (a, b) => [...a.all].some((f) => b.all.has(f) || b.above.has(f) || f.split("/").some((_, i, p) => i && b.all.has(p.slice(0, i).join("/"))));

/** Two tasks with clashing files and no order between them: the later one waits for the earlier one. */
function addShared(order, info) {
  const before = new Map();
  order.forEach((k, j) => {
    const task = info.get(k), seen = new Set(task.real.flatMap((d) => [d, ...before.get(d)]));
    for (let i = j - 1; i >= 0; i--) {
      const other = order[i];
      if (seen.has(other) || !clash(task, info.get(other))) continue;
      task.shared.push(other);
      for (const x of [other, ...before.get(other)]) seen.add(x);
    }
    task.shared.sort(byNumber);
    before.set(k, seen);
  });
}

function waves(order, info) {
  const preds = (k) => [...info.get(k).real, ...info.get(k).shared];
  const next = new Map(order.map((k) => [k, []])), chain = new Map();
  for (const k of order) for (const p of preds(k)) next.get(p).push(k);
  for (const k of [...order].reverse()) chain.set(k, 1 + Math.max(0, ...next.get(k).map((n) => chain.get(n))));

  const placed = new Set(), out = [];
  while (placed.size < order.length) {
    const ready = order.filter((k) => !placed.has(k) && preds(k).every((p) => placed.has(p)));
    const first = ready.find((k) => info.get(k).alone);
    let tracks = [[first]];
    if (!first) {
      tracks = ready.map((k) => [k]);
      for (const track of tracks) {
        const mine = new Set(track);
        for (;;) {
          // Two that could follow here could also run together: the track ends before them.
          const more = order.filter((k) => !placed.has(k) && !ready.includes(k) && !mine.has(k) && !info.get(k).alone && preds(k).every((p) => placed.has(p) || mine.has(p)));
          if (more.length !== 1) break;
          track.push(more[0]); mine.add(more[0]);
        }
      }
    }
    // D-06: a track that work outside this wave waits for starts first; among equals the longest chain
    // of tasks from one of its tasks, then the lowest task number.
    const here = new Set(tracks.flat());
    const rank = (t) => [t.some((k) => next.get(k).some((n) => !here.has(n))) ? 1 : 0, Math.max(...t.map((k) => chain.get(k)))];
    tracks.sort((a, b) => { const x = rank(a), y = rank(b); return y[0] - x[0] || y[1] - x[1] || byNumber(a[0], b[0]); });
    out.push({ tracks, alone: first ? info.get(first).alone : null });
    for (const k of here) placed.add(k);
  }
  return out;
}

// --- places (D-14) -----------------------------------------------------------

const readText = (file) => readFileSync(file, "utf8");
const vmStat = () => spawnSync("vm_stat", [], { encoding: "utf8", timeout: 5000 }).stdout ?? "";

/** Bytes the system can give without swapping, within the limit of a container; null when unknown. */
export function availableMemory({ platform = process.platform, read = readText, run = vmStat } = {}) {
  const text = (file) => { try { return read(file); } catch { return ""; } };
  if (platform === "darwin") {
    let out = "";
    try { out = run(); } catch { return null; }
    const size = Number(out.match(/page size of (\d+) bytes/)?.[1]);
    const pages = ["free", "inactive", "speculative", "purgeable"].map((n) => out.match(new RegExp(`^Pages ${n}:\\s+(\\d+)`, "m"))?.[1]);
    return size && pages.every(Boolean) ? size * pages.reduce((sum, p) => sum + Number(p), 0) : null;
  }
  if (platform !== "linux") return null;
  const kb = text("/proc/meminfo").match(/^MemAvailable:\s+(\d+) kB/m)?.[1];
  if (!kb) return null;
  let free = Number(kb) * 1024;
  const groups = text("/proc/self/cgroup").split("\n").map((l) => l.split(":"));
  const limits = (root, group, max, current, cache) => {
    // A limit can be set on any group above this one.
    for (let parts = group.split("/").filter(Boolean); ; parts = parts.slice(0, -1)) {
      const dir = [root, ...parts].join("/"), limit = text(`${dir}/${max}`).trim(), used = text(`${dir}/${current}`).trim();
      if (/^\d+$/.test(limit) && /^\d+$/.test(used)) free = Math.min(free, Math.max(0, Number(limit) - Number(used) + Number(text(`${dir}/memory.stat`).match(new RegExp(`^${cache} (\\d+)`, "m"))?.[1] ?? 0)));
      if (!parts.length) break;
    }
  };
  for (const [id, controllers, ...path] of groups) {
    if (id === "0" && controllers === "") limits("/sys/fs/cgroup", path.join(":"), "memory.max", "memory.current", "inactive_file");
    else if (controllers?.split(",").includes("memory")) limits("/sys/fs/cgroup/memory", path.join(":"), "memory.limit_in_bytes", "memory.usage_in_bytes", "total_inactive_file");
  }
  return free;
}

/** How many helpers the harness runs at once: 1, its own limit, or null when none is stated. */
function harnessLimit(ids, notes) {
  if (!ids.length) { notes.push("no harness was given, so one Engineer"); return 1; }
  let table;
  try { table = readJson(join(dirname(realpathSync(new URL(import.meta.url))), "..", "crew", "harnesses.json")).harnesses; } catch { table = null; }
  if (!object(table)) { notes.push("the table of harnesses is missing or broken, so one Engineer"); return 1; }
  const limits = ids.map((id) => {
    const p = Object.hasOwn(table, id) ? table[id].parallel : null;
    if (["observed", "documented"].includes(p?.status)) return p.limit ?? null;
    notes.push(`the harness ${printed(id)} is not known to run two helpers at once`);
    return 1;
  }).filter((l) => l !== null);
  return limits.length ? Math.min(...limits) : null;
}

// --- what the user reads -----------------------------------------------------

const list = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const engineers = (n) => `${n} Engineer${n === 1 ? "" : "s"}`;
/** Why these tasks come later, in one sentence. */
function sentence(keys, { reason, by, why }) {
  const one = keys.length === 1, names = list(keys), v = (single, many) => (one ? single : many);
  if (reason === "docs") return `${names} ${v("waits", "wait")} for ${list(by)}: the documentation is built at the end.`;
  if (reason === "limit") return `${names} ${v("starts", "start")} when another Engineer is finished.`;
  if (reason === "unclear files") return `${names} ${v("is", "are")} built with nothing else beside ${v("it", "them")}, because the list of files is missing or unclear.`;
  if (reason === "runs alone" && why) return `${names} ${v("is", "are")} built with nothing else beside ${v("it", "them")}, because ${why}.`;
  if (reason === "runs alone") return `${names} ${v("waits", "wait")} because ${list(by)} is built with nothing else beside it.`;
  if (reason === "dependency") return `${names} ${v("waits", "wait")} until ${list(by)} ${by.length === 1 ? "is" : "are"} done.`;
  return `${names} ${v("changes", "change")} a file that ${list(by)} also ${by.length === 1 ? "changes" : "change"}, so ${v("it comes", "they come")} after.`;
}
const FEWER = { user: "of the maximum you set", harness: "the tool that runs the Engineers cannot run more at once", memory: "this computer does not have memory for more" };

/** The first wave with the chosen tracks put together (ALY-330): it only joins tracks, so no rule of the plan can break. */
function together(tracks, chosen) {
  const no = (say) => ({ refused: refuse({ reason: "together", say }) });
  if (tracks.length < 2) return no("the first wave has no two tracks to put together");
  if (chosen.includes("all")) return chosen.length > 1 ? no("`all` stands alone") : { tracks: [tracks.flat()] };
  const into = new Map(); // the place of a track -> the place of the first track of its group
  for (const value of chosen) {
    const places = [];
    for (const key of value.split(",")) {
      if (!TASK.test(key)) return no(`${printed(key)} is not a task key`);
      const at = tracks.findIndex((t) => t.includes(key));
      if (at < 0) return no(`${key} is not in the first wave`);
      if (into.has(at) || places.includes(at)) return no(`the track of ${key} is named more than once`);
      places.push(at);
    }
    if (places.length < 2) return no(`${value} names only one track`);
    for (const at of places) into.set(at, Math.min(...places));
  }
  return { tracks: tracks.flatMap((track, i) => ((into.get(i) ?? i) === i ? [tracks.filter((t, j) => (into.get(j) ?? j) === i).flat()] : [])) };
}

function plan(args) {
  // An empty choice is refused like any other wrong key, not as a wrong call.
  const o = options(args.map((a, i) => (a === "" && args[i - 1] === "--together" ? "," : a)), { tasks: "value", repo: "value", app: "value", harness: "list", max: "value", need: "value", lost: "value", one: "flag", together: "list" });
  need(o, "tasks", "repo");
  const max = whole(o, "max", 1), lost = whole(o, "lost", 0) ?? 0, peak = o.need === undefined ? undefined : Number(o.need);
  if (peak !== undefined && !(Number.isFinite(peak) && peak > 0)) throw usage("--need must be a number of MB above 0");
  let repo;
  try { repo = realpathSync(o.repo); readdirSync(repo); } catch { throw usage("--repo is not a folder"); }
  const tasks = readTasks(o.tasks);
  const { order, info, blocked, docsWait } = prepare(tasks, repo, o.app);
  addShared(order, info);
  const all = waves(order, info), ready = all[0]?.tracks ?? [], widest = Math.max(1, ...all.map((w) => w.tracks.length));
  if (o.together) {
    const chosen = together(ready, o.together);
    if (chosen.refused) return chosen.refused;
    all[0].tracks = chosen.tracks;
  }

  const notes = [], saved = readMax(repo);
  if (saved.broken) notes.push(`the saved maximum (engineers.json) is not used: ${saved.broken}`);
  const user = o.one ? 1 : max ?? saved.max;
  const harness = harnessLimit(o.harness ?? [], notes);
  const bytes = peak === undefined ? null : availableMemory();
  const memory = bytes === null ? null : Math.max(1, Math.floor(bytes / 1048576 / peak));
  if (memory === null) notes.push(peak === undefined ? "no memory limit: the peak memory of the checks is not known" : "no memory limit: the available memory is not known");
  const sources = [["user", user], ["harness", harness], ["memory", memory]].filter(([, n]) => n !== null);
  let [by, count] = sources.reduce((low, s) => (low[1] === null || s[1] < low[1] ? s : low), [null, null]);
  if (lost) {
    const from = count ?? widest;
    by ??= "memory";
    count = Math.max(1, from - lost);
    notes.push(`${lost} places were lost with helpers that ended`);
  }
  const one = count === 1 ? by : null;
  if (one && ready.length) all[0].tracks = ready; // one place: the choice changes nothing

  let dispatch = 0, joined = false, n = 0;
  const out = all.map((w) => {
    const tracks = one ? [w.tracks.flat()] : w.tracks;
    if (tracks.length > 1 || !joined) dispatch++;
    joined = tracks.length === 1;
    return {
      dispatch, ...(w.alone && { alone: w.alone }),
      tracks: tracks.map((keys, i) => ({ n: ++n, tasks: keys, files: [...new Set(keys.flatMap((k) => info.get(k).files))].sort(), ...(count !== null && i >= count && { waits: "limit" }) })),
    };
  });

  const start = out[0]?.tracks ?? [], running = start.filter((t) => !t.waits), now = new Set(running.flatMap((t) => t.tasks));
  const late = new Set(start.filter((t) => t.waits).flatMap((t) => t.tasks));
  const waits = [...order, ...docsWait.keys()].filter((k) => !now.has(k)).sort(byNumber).map((key) => {
    const task = info.get(key), say = (reason, by_, why) => ({ key, reason, by: by_, why });
    if (!task) return say("docs", docsWait.get(key));
    if (late.has(key)) return say("limit", running.map((t) => t.tasks[0]));
    if (task.unclear) return say("unclear files", task.real, task.unclear);
    if (task.alone) return say("runs alone", task.real, task.alone);
    if (task.real.length) return say("dependency", task.real);
    if (task.shared.length) return say("shared file", task.shared);
    return say("runs alone", [start[0].tasks[0]]);
  });
  // The docs task is a dependency like any other for the caller.
  const waiting = waits.map((w) => ({ key: w.key, reason: w.reason === "docs" ? "dependency" : w.reason, by: w.by, say: `${sentence([w.key], w)}${w.reason === "unclear files" ? ` (${w.why})` : ""}` }));

  const docs = [...tasks.values()].find((t) => t.docs)?.key ?? null, lines = [];
  if (running.length === 1) lines.push(`1 Engineer builds ${running[0].tasks.join(", then ")}.`);
  else if (running.length) lines.push(`${engineers(running.length)} build at the same time: ${running.map((t) => `one builds ${t.tasks.join(", then ")}`).join("; ")}.`);
  const groups = new Map();
  for (const w of waits) {
    const same = JSON.stringify([w.reason, w.by, w.reason === "runs alone" ? w.why : null]);
    groups.set(same, { ...w, keys: [...(groups.get(same)?.keys ?? []), w.key] });
  }
  for (const g of groups.values()) lines.push(sentence(g.keys, g));
  if (count !== null && all.some((w) => w.tracks.length > count)) { // said once
    const why = o.one ? "you asked for one" : by === "user" && saved.broken && max === undefined ? "your saved maximum cannot be read" : FEWER[by];
    lines.push(`Only ${engineers(count)} ${count === 1 ? "works" : "work"} at a time, because ${why}.`);
  }
  for (const [key, why] of [...blocked].sort((a, b) => byNumber(a[0], b[0]))) lines.push(`${key} cannot be planned: ${why.replace("it is in a dependency cycle", "it waits for itself through other tasks").replace(/^unknown dependency (.*)$/, "it waits for $1, which does not exist")}.`);
  if (docs && !["done", "cancelled"].includes(tasks.get(docs).status)) lines.push(`${docs} writes the documentation at the end.`);

  return {
    ok: true, waves: out, waiting,
    blocked: [...blocked.keys()].sort(byNumber).map((key) => ({ key, why: blocked.get(key) })),
    docs, say: lines,
    places: { count, by, user, harness, memory, note: notes.join("; ") || null },
    engineers: running.length, possible: Math.min(ready.length, count ?? ready.length), one,
  };
}

// --- the user's saved maximum ------------------------------------------------

function maxFile() {
  const base = process.env.XDG_CONFIG_HOME;
  return join(base && isAbsolute(base) ? base : join(homedir(), ".config"), "allye", "engineers.json");
}

/** The checkouts of a repository, or the folder itself when it is none. */
function checkouts(repo) {
  let found = [];
  try { found = git(repo, ["worktree", "list", "--porcelain", "-z"]).split("\0").filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9)); } catch (e) { if (!e.git) throw e; }
  return [repo, ...found].flatMap((c) => { try { return [realpathSync(c)]; } catch { return []; } });
}

/** A path with its existing part resolved. */
function real(path) {
  try { return realpathSync(path); } catch { return dirname(path) === path ? path : join(real(dirname(path)), path.slice(dirname(path).length).replace(/^[/\\]/, "")); }
}
const inCheckout = (file, repo) => repo !== undefined && checkouts(resolve(repo)).some((c) => within(real(file), c));

/** {max}, or {max: 1, broken}: in doubt one Engineer. It is never repaired here. */
function readMax(repo) {
  const file = maxFile(), broken = (why) => ({ max: 1, broken: why });
  try {
    const s = stat(file);
    if (!s) return { max: null };
    if (!s.isFile()) return broken("it is a link or no regular file");
    if (process.getuid && s.uid !== process.getuid()) return broken("it belongs to another user");
    if (process.platform !== "win32" && (s.mode & 0o777) !== 0o600) return broken("its mode is not 0600");
    if (inCheckout(file, repo)) return broken("it lies inside a checkout");
    const data = JSON.parse(readText(file));
    if (!exactly(data, ["version", "max"]) || data.version !== 1 || !Number.isSafeInteger(data.max) || data.max < 1) return broken('it is not {"version":1,"max":<whole number from 1>}');
    return { max: data.max };
  } catch (e) {
    return broken(`it cannot be read (${e.code ?? "not valid JSON"})`);
  }
}

function max(args) {
  const o = options(args, { set: "value", clear: "flag", repo: "value" }), value = whole(o, "set", 1), file = maxFile();
  if (value !== undefined && o.clear) throw usage("--set and --clear exclude each other");
  const now = readMax(o.repo);
  if (value === undefined && !o.clear) return { ok: true, ...now };
  if (now.broken) return refuse({ reason: "broken", file, why: now.broken });
  if (o.clear) {
    if (now.max !== null) unlinkSync(file);
    return { ok: true, max: null };
  }
  if (inCheckout(file, o.repo)) return refuse({ reason: "in-checkout", file });
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeWhole(file, `${JSON.stringify({ version: 1, max: value })}\n`);
  return { ok: true, max: value };
}

// --- the merge of one track (D-16) ---------------------------------------------

// Nothing is guessed or remembered: the merge of two commits is the same each time.
const MERGE = ["merge.renames=false", "merge.directoryRenames=false", "rerere.enabled=false", "merge.autostash=false"].flatMap((c) => ["-c", c]);
// "ort" ignores the settings against rename guesses in some git versions; this one does not. Its diff is that of merge-tree.
const STRATEGY = ["-s", "recursive", "-X", "no-renames", "-X", "diff-algorithm=histogram"];
const OPERATIONS = ["CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply", "sequencer"];
const nul = (text) => text.split("\0").filter(Boolean);
const gitPath = (repo, name) => resolve(repo, git(repo, ["rev-parse", "--git-path", name]).trimEnd());

function copy(args, extra = {}) {
  const o = options(args, { repo: "value", at: "value", track: "value", ...extra });
  need(o, "repo", "at", "track");
  for (const f of ["at", "track"]) if (!matches(SHA, o[f])) throw usage(`--${f} must be a full commit id`);
  let repo;
  try { repo = realpathSync(o.repo); } catch { throw usage("--repo is not a folder"); }
  if (realpathSync(git(repo, ["rev-parse", "--show-toplevel"]).trimEnd()) !== repo) throw usage("--repo must be the top folder of a checkout");
  return { o, repo, at: o.at, track: o.track };
}

function status(repo) {
  const entries = nul(git(repo, ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--ignore-submodules=none"]));
  return entries.map((e) => ({ x: e[0], y: e[1], path: e.slice(3) }));
}
/** Files that git was told not to look at. */
const hidden = (repo) => nul(git(repo, ["ls-files", "-v", "-z"])).filter((l) => /^[a-zS] /.test(l)).map((l) => l.slice(2));
const headOf = (repo) => git(repo, ["rev-parse", "HEAD"]).trim();
const parents = (repo) => git(repo, ["rev-list", "--parents", "-1", "HEAD"]).trim().split(" ").slice(1);

/** The tree that the merge of the two commits gives, or null when it has a conflict. */
function mergedTree(repo, at, track) {
  const out = git(repo, [...MERGE, "merge-tree", "--write-tree", "--no-messages", at, track], [0, 1]).split("\n");
  const id = out[0];
  return out.length === 2 && SHA.test(id) ? id : null;
}
function indexIs(repo, tree) {
  const index = git(repo, ["ls-files", "-s", "-z"]), listed = nul(git(repo, ["ls-tree", "-r", "-z", "--full-tree", tree]))
    .map((l) => { const [meta, path] = l.split(/\t([^]*)/); const [mode, , id] = meta.split(" "); return `${mode} ${id} 0\t${path}\0`; }).join("");
  return index === listed;
}

/** Where this merge got. It changes nothing. */
function state({ repo, at, track }) {
  const head = headOf(repo), branch = git(repo, ["symbolic-ref", "-q", "HEAD"], [0, 1]).trim() || null;
  const file = gitPath(repo, "MERGE_HEAD"), mergeHead = stat(file) ? readText(file).split("\n").filter(Boolean) : [];
  const busy = OPERATIONS.filter((f) => stat(gitPath(repo, f))), entries = status(repo), unseen = hidden(repo);
  const changed = entries.filter((e) => e.y !== " " && e.y !== "?").map((e) => e.path), made = entries.filter((e) => e.y === "?").map((e) => e.path);
  const other = () => ({ state: "other", seen: { head, branch, mergeHead, busy, hidden: unseen, status: entries.slice(0, 40).map((e) => `${e.x}${e.y} ${e.path}`) } });
  if (!branch || busy.length || unseen.length) return other();
  if (head === at && !mergeHead.length) return entries.length ? other() : { state: "not-begun" };
  if (head === at) {
    const tree = mergeHead.join() === track && !entries.some((e) => e.x === "U" || e.y === "U") ? mergedTree(repo, at, track) : null;
    if (!tree || !indexIs(repo, tree)) return other();
    return changed.length || made.length ? { state: "open-changed", changed, made } : { state: "open" };
  }
  // An amended commit has the same parents: only the merged tree makes it ours.
  const ours = parents(repo).join() === [at, track].join() && !mergeHead.length && !entries.length && git(repo, ["rev-parse", "HEAD^{tree}"]).trim() === mergedTree(repo, at, track);
  return ours ? { state: "committed", commit: head } : other();
}

function where(args) {
  const c = copy(args);
  return { ok: true, ...state(c) };
}

/** A real folder that git does not see, made when it is missing below a real folder; else null. */
function saveFolder(repo, dir) {
  const full = resolve(dir);
  if (stat(full)) return unseen(repo, full);
  if (!stat(dirname(full))?.isDirectory()) return null;
  mkdirSync(full, { mode: 0o700 });
  const found = unseen(repo, full);
  if (!found) rmdirSync(full);
  return found;
}
function unseen(repo, full) {
  if (!stat(full).isDirectory()) return null;
  const path = realpathSync(full), inside = checkouts(repo).find((c) => within(path, c));
  const gitDirs = git(repo, ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"]).trimEnd().split("\n").map(real);
  if (gitDirs.some((d) => within(path, d))) return null;
  if (inside && (path === inside || !ignored(inside, join(path, "probe")))) return null;
  return path;
}
const ignored = (repo, path) => { try { git(repo, ["check-ignore", "-q", "--", path]); return true; } catch (e) { if (e.status === 1) return false; throw e; } };

/** Paths that git would write where something else is, an ignored file too: git overwrites those without a word.
 * `removed` are the tracked paths that leave in the same step. Names are compared without case. */
function inTheWay(repo, added, removed) {
  const found = new Set(), leaves = (rel) => (stat(join(repo, rel)).isDirectory() ? readdirSync(join(repo, rel)).every((n) => leaves(`${rel}/${n}`)) : removed.has(rel));
  for (const path of added) {
    const parts = path.split("/");
    let folders = [""];
    for (let i = 0; i < parts.length; i++) {
      const next = [];
      for (const folder of folders) for (const name of readdirSync(join(repo, folder)).filter((n) => fold(n) === fold(parts[i]))) {
        const rel = folder ? `${folder}/${name}` : name;
        if (i === parts.length - 1) { if (!leaves(rel)) found.add(rel); }
        else if (stat(join(repo, rel)).isDirectory()) next.push(rel);
        else if (!removed.has(rel)) found.add(rel);
      }
      folders = next;
    }
  }
  return [...found];
}
const paths = (repo, filter, from, to) => nul(git(repo, ["diff-tree", "-r", "-z", "--no-renames", "--name-only", `--diff-filter=${filter}`, from, to]));

/** Merge drivers and filters of the configuration that would run for a path of this merge. */
function drivers(repo, changed) {
  const config = new Map(nul(git(repo, ["config", "-z", "--get-regexp", "^(merge\\..*\\.driver|filter\\..*\\.(clean|smudge|process)|merge\\.default)$"], [0, 1])).map((e) => { const [k, ...v] = e.split("\n"); return [k, v.join("\n")]; }));
  const named = (kind) => new Set([...config].filter(([k, v]) => k.startsWith(`${kind}.`) && k !== "merge.default" && v && !(k.startsWith("filter.lfs.") && /^git-lfs (clean|smudge|filter-process)( --( %f)?)?$|^git-lfs (clean|smudge) -- %f$/.test(v))).map(([k]) => k.slice(kind.length + 1, k.lastIndexOf("."))));
  const merge = named("merge"), filter = named("filter");
  if (!merge.size && !filter.size) return [];
  // A merge that changes the attributes can give a path a driver that cannot be seen before it.
  const found = new Set(changed.filter((p) => /(^|\/)\.gitattributes$/.test(p)));
  if (merge.has(config.get("merge.default"))) for (const p of changed) found.add(p);
  for (const path of changed) {
    const out = git(repo, ["check-attr", "-z", "merge", "filter", "--", path]).split("\0");
    for (let i = 0; i + 2 < out.length; i += 3) if ((out[i + 1] === "merge" ? merge : filter).has(out[i + 2])) found.add(path);
  }
  return [...found];
}

function merge(args) {
  const c = copy(args, { save: "value" }), { o, repo, at, track } = c;
  need(o, "save");
  for (const sha of [at, track]) if (git(repo, ["cat-file", "-t", sha], [0, 128]).trim() !== "commit") return refuse({ reason: "no-commit", commit: sha });
  const base = git(repo, ["merge-base", at, track], [0, 1]).trim();
  if (!base) return refuse({ reason: "unrelated" });
  if (base === track) return refuse({ reason: "already-joined" });
  const save = saveFolder(repo, o.save);
  if (!save) return refuse({ reason: "save-folder", say: "--save must be a real folder that git ignores or outside the repository" });
  const now = state(c);
  if (now.state !== "not-begun") return refuse({ reason: "not-ready", say: "the mission copy is not clean at --at on a branch", ...now });
  const way = inTheWay(repo, paths(repo, "A", at, track), new Set(paths(repo, "D", at, track)));
  if (way.length) return refuse({ reason: "in-the-way", paths: way });
  const run = drivers(repo, [...new Set([...paths(repo, "AMDT", base, at), ...paths(repo, "AMDT", base, track), ...paths(repo, "AMDT", at, track)])]);
  if (run.length) return refuse({ reason: "driver", paths: run });

  git(repo, [...MERGE, "merge", "--no-ff", "--no-commit", "--no-autostash", ...STRATEGY, track], [0, 1, 2, 128]);
  const conflicts = [...new Set(nul(git(repo, ["diff", "--name-only", "-z", "--no-renames", "--diff-filter=U"])))];
  if (!conflicts.length && state(c).state === "open") return { ok: true, state: "open", at, track };
  let saved;
  if (conflicts.length) {
    saved = join(mkdtempSync(join(save, "conflict-")), "conflict.diff");
    writeWhole(saved, git(repo, ["diff", "--no-ext-diff", "--no-textconv"])); // git ignores --output for a combined diff
  }
  if (stat(gitPath(repo, "MERGE_HEAD"))) git(repo, ["merge", "--abort"]);
  const undone = state(c).state === "not-begun";
  return { ...refuse(conflicts.length ? { reason: "conflict", paths: conflicts } : { reason: "merge-failed" }), undone, ...(saved && { saved }) };
}

function commit(args) {
  const c = copy(args, { message: "value" }), { o, repo, at, track } = c;
  need(o, "message");
  if (CONTROL.test(o.message.replaceAll("\n", " "))) throw usage("--message holds a control or invisible character");
  const now = state(c);
  if (now.state !== "open") return refuse({ reason: "not-open", ...now });
  const tree = git(repo, ["write-tree"]).trim();
  git(repo, ["commit", "--no-verify", "-m", o.message]); // the signing setting of the user stays
  const made = headOf(repo);
  if (parents(repo).join() !== [at, track].join() || git(repo, ["rev-parse", "HEAD^{tree}"]).trim() !== tree) return refuse({ reason: "not-the-merge", commit: made });
  return { ok: true, commit: made, tree };
}

/** A new folder below --save with every changed and made file, links as links, and a diff of the changes. */
function keep(repo, save, files) {
  const to = mkdtempSync(join(save, "undo-"));
  git(repo, ["diff", "--binary", "--no-ext-diff", "--no-textconv", `--output=${join(to, "changes.diff")}`]);
  for (const path of files) {
    const from = join(repo, path), parts = path.split("/");
    // Behind a link there is no file of this copy.
    if (parts.slice(0, -1).some((_, i) => stat(join(repo, ...parts.slice(0, i + 1)))?.isSymbolicLink())) continue;
    const s = stat(from);
    if (!s || s.isDirectory()) continue;
    const target = join(to, "files", path);
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
    if (s.isSymbolicLink()) symlinkSync(readlinkSync(from), target); else copyFileSync(from, target);
  }
  return to;
}

function undo(args) {
  const c = copy(args, { save: "value", made: "list" }), { o, repo, at } = c;
  need(o, "save");
  const now = state(c), was = now.state;
  if (was === "not-begun") return { ok: true, state: was, say: "nothing to undo" };
  if (was === "other") return refuse({ reason: "not-this-merge", seen: now.seen });
  const save = saveFolder(repo, o.save);
  if (!save) return refuse({ reason: "save-folder", say: "--save must be a real folder that git ignores or outside the repository" });
  if (was === "committed" && git(repo, ["for-each-ref", "--count=1", "--contains", now.commit, "refs/remotes"]).trim()) return refuse({ reason: "pushed", commit: now.commit });
  const files = was === "open-changed" ? [...now.changed, ...now.made] : [];
  const unnamed = files.filter((p) => !(o.made ?? []).includes(p));
  if (unnamed.length) return refuse({ reason: "changed", paths: unnamed });
  // What the merge removed comes back: an ignored file at such a place would be overwritten.
  const current = was === "committed" ? "HEAD" : git(repo, ["write-tree"]).trim();
  const way = inTheWay(repo, paths(repo, "A", current, at), new Set([...paths(repo, "D", current, at), ...(now.made ?? [])]));
  // Something else, an ignored file too, may lie where a check moved a tracked file away.
  if (files.length) way.push(...inTheWay(repo, now.changed, new Set(files)));
  if (way.length) return refuse({ reason: "in-the-way", paths: way });
  const run = drivers(repo, now.changed ?? []);
  if (run.length) return refuse({ reason: "driver", paths: run });

  let saved;
  if (files.length) {
    const entries = nul(git(repo, ["ls-files", "-s", "-z"]));
    const nested = files.filter((p) => p.endsWith("/") || entries.some((e) => e.startsWith("160000 ") && e.slice(e.indexOf("\t") + 1) === p));
    if (nested.length) return refuse({ reason: "nested-repository", paths: nested });
    saved = keep(repo, save, files);
    for (const path of now.made) {
      unlinkSync(join(repo, path));
      for (let dir = dirname(path); dir !== "."; dir = dirname(dir)) { try { rmdirSync(join(repo, dir)); } catch { break; } }
    }
    if (now.changed.length) git(repo, ["checkout-index", "-f", "-u", "--", ...now.changed]);
  }
  try { git(repo, was === "committed" ? ["reset", "-q", "--keep", at] : ["merge", "--abort"]); } catch (e) { if (!e.git) throw e; }
  const after = state(c);
  if (after.state !== "not-begun") return { ...refuse({ reason: "not-restored", seen: after.seen }), ...(saved && { saved }) };
  return { ok: true, state: "not-begun", was, ...(saved && { saved }) };
}

cli(import.meta.url, { plan, form, max, merge, commit, where, undo });
