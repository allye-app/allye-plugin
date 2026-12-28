#!/usr/bin/env node
// running: places of the specs that run at the same time in one workspace, the track copies of each of them, and the
// check before a code copy is removed.
// Offline, no dependencies. It reads no credentials, runs git without a shell and never deletes a code copy.
//
//   claim    --dir <workspace>/running --key <KEY> --branch <branch> --copy <workspace>/copies/<KEY>/<repository>
//            --paths <JSON file: list of planned paths> [--database] [--third] [--id <id>]
//            takes a place; with --id it adds paths to an own claim. --third: only after the user's yes to one more spec
//   list     --dir <dir>                               running specs, copies kept after a release, broken files, a lock
//   release  --dir <dir> --key <KEY> --id <id>         frees the place; the claim still names the copy for `leftover`
//   track    --dir <dir> --key <KEY> --id <id> --repo <checkout> --branch <branch> --start <commit>
//            records the next track copy <workspace>/copies/<KEY>/tracks/<n> before it is made; `make` is the command
//   unlock   --dir <dir> --user-said-yes               removes a lock that a crash left: only after the user's yes
//   leftover --dir <dir> --key <KEY> --id <id> --repo-copy <path> --log-copy <saved mission folder>
//            [--remote-head <sha>] [--merged-head <sha>] [--allow <package folder>]...
//            says removable or keep, with every reason; without a commit: keep
//   leftover --dir <dir> --key <KEY> --id <id> --track <n> --repo-copy <path> [--allow <package folder>]...
//            [--user-said-yes]
//            the same for a track copy; the proof is the claim's branch. --user-said-yes: a committed track that
//            is not joined may go, its branch stays
//   shared   --repo <dir> [--branch <name>]...         one hash for what all copies of a repository share
//   workspace --repo <checkout> [--key <KEY>]          makes and names the workspace of a harness without its own
//
// One JSON object on stdout. Exit: 0 done or removable, 1 refused or keep, 2 wrong call.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// --- shared with setup.mjs -----------------------------------------------------

export const usage = (message) => Object.assign(new Error(message), { usage: true });
export const KEY = /^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]{0,8}$/;
export const ID = /^[0-9a-f]{32}$/;
export const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
export const CONTROL = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u; // also invisible and direction characters
export const newId = () => randomBytes(16).toString("hex");
/** A match of the whole text: `$` alone would accept a line end. */
export const matches = (re, s) => typeof s === "string" && !CONTROL.test(s) && re.test(s);
export const stat = (path) => { try { return lstatSync(path); } catch (e) { if (e.code === "ENOENT" || e.code === "ENOTDIR") return null; throw e; } };
export const within = (path, root) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

/** Flags of one command: "value", "flag" or "list"; anything else is a wrong call. */
export function options(args, spec) {
  const o = {};
  for (let i = 0; i < args.length; i++) {
    const name = args[i].startsWith("--") ? args[i].slice(2) : "", kind = Object.hasOwn(spec, name) ? spec[name] : null;
    if (!kind) throw usage(`unknown argument: ${JSON.stringify(args[i])}`);
    if (kind === "flag") { o[name] = true; continue; }
    const value = args[++i];
    if (value === undefined || value === "") throw usage(`--${name} needs a value`);
    if (kind === "list") (o[name] ??= []).push(value);
    else if (Object.hasOwn(o, name)) throw usage(`--${name} is given twice`);
    else o[name] = value;
  }
  return o;
}
export const need = (o, ...names) => { for (const n of names) if (o[n] === undefined) throw usage(`missing --${n}`); };
export function readJson(file) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw usage(`cannot read ${file} as JSON: ${e.code ?? "not valid JSON"}`); }
}

/** Written beside the file and moved over it: a reader sees the old or the new text, never half of one. */
export function writeWhole(file, text) {
  const temp = join(dirname(file), `.${basename(file)}.${randomBytes(6).toString("hex")}.tmp`);
  const fd = openSync(temp, "wx", 0o600);
  try {
    try { writeFileSync(fd, text); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(temp, file);
  } catch (e) { try { unlinkSync(temp); } catch { /* already moved */ } throw e; }
}

/** Runs `work` alone. A lock held for more than some seconds is reported, never taken over. */
export function locked(lock, work, wait = 5000) {
  for (const end = Date.now() + wait; ;) {
    let fd;
    try { fd = openSync(lock, "wx", 0o600); } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (Date.now() > end) return { ok: false, reasons: [{ reason: "locked", ...lockInfo(lock) }] };
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      continue;
    }
    try {
      writeFileSync(fd, JSON.stringify({ pid: process.pid, since: new Date().toISOString() }));
      return work();
    } finally { closeSync(fd); unlinkSync(lock); }
  }
}
export function lockInfo(lock) {
  const s = stat(lock);
  if (!s) return null;
  let since = s.mtime.toISOString();
  try { const text = JSON.parse(readFileSync(lock, "utf8")).since; if (!Number.isNaN(Date.parse(text))) since = text; } catch { /* a crash can leave it empty */ }
  return { lock, since };
}

// Nothing of a repository runs, nothing is fetched and nothing is written.
const PLAIN = ["core.hooksPath=/dev/null", "core.fsmonitor=false", "core.untrackedCache=false", "core.quotepath=off", "color.ui=false",
  "core.trustctime=true", "core.checkStat=default", "core.fileMode=true"]; // no setting of the repository hides a change
export function git(repo, args, ok = [0]) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|NAMESPACE|EXTERNAL_DIFF|CONFIG.*)$/.test(k)));
  const r = spawnSync("git", ["-C", repo, ...PLAIN.flatMap((c) => ["-c", c]), ...args], {
    encoding: "utf8", maxBuffer: 1 << 29, stdio: ["ignore", "pipe", "pipe"],
    env: { ...env, GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1", GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
  });
  if (r.error || !ok.includes(r.status)) throw Object.assign(new Error(`git ${args[0]} failed`), { git: true, status: r.status });
  return r.stdout;
}

/** Runs a command line: prints one JSON object and sets the exit code. */
export function cli(url, commands) {
  if (!process.argv[1]) return;
  try { if (realpathSync(process.argv[1]) !== fileURLToPath(url)) return; } catch { return; }
  const [name, ...args] = process.argv.slice(2);
  let result, exit;
  try {
    if (!Object.hasOwn(commands, name ?? "")) throw usage(`commands: ${Object.keys(commands).join(", ")}; see the header of this file`);
    result = commands[name](args);
    exit = result.ok ? 0 : 1;
  } catch (e) {
    // An unexpected failure is a refusal too: nobody may read it as a yes.
    result = { ok: false, error: e.usage || e.git ? e.message : `unexpected: ${e.code ?? e.message}` };
    exit = e.usage ? 2 : 1;
  }
  console.log(JSON.stringify(result, null, 1));
  process.exitCode = exit;
}

// --- claims ----------------------------------------------------------------------

const BRANCH = /^(?!HEAD$)[A-Za-z0-9](?:[A-Za-z0-9_-]|[./](?![./]|$)){0,199}$/;
const FOLDER = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
const LIMIT = 2; // running specs of one project

/** A planned path: relative, plain, without a trailing slash. */
function plannedPath(p) {
  const path = typeof p === "string" ? p.replace(/^\.\//, "").replace(/\/+$/, "") : "";
  if (!path || path.length > 500 || CONTROL.test(path) || /[\\*?]/.test(path) || /^[A-Za-z0-9._-]+:/.test(path) || isAbsolute(path) || path.split("/").some((s) => s === "" || s === "." || s === "..")) {
    throw usage(`not a planned path (from the root of the repository, no pattern, no app: before it): ${JSON.stringify(p)}`);
  }
  return path;
}
const fold = (p) => p.normalize("NFC").toLowerCase(); // some file systems see one file here
const clash = (a, b) => { const x = fold(a), y = fold(b); return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`); };

/** <workspace>/running, with the workspace as a real path. A link at or below `running` is refused. */
function place(o, create) {
  need(o, "dir");
  if (!isAbsolute(o.dir) || CONTROL.test(o.dir) || basename(resolve(o.dir)) !== "running") throw usage("--dir must be the full path <workspace>/running");
  let ws;
  try { ws = realpathSync(dirname(resolve(o.dir))); } catch { throw usage("the workspace folder does not exist"); }
  const dir = join(ws, "running");
  for (const d of [dir, join(dir, "released")]) {
    if (create && !stat(d)) try { mkdirSync(d, { mode: 0o700 }); } catch (e) { if (e.code !== "EEXIST") throw e; }
    const s = stat(d);
    if (s && !s.isDirectory()) throw usage(`${d} is not a real folder`);
  }
  return { ws, dir, lock: join(dir, ".lock") };
}
function claimKey(o) {
  need(o, "key");
  if (!matches(KEY, o.key)) throw usage("--key must be a spec key such as ABC-12");
  if (o.id !== undefined && !matches(ID, o.id)) throw usage("--id must be the id that claim gave");
  return o.key;
}
/** The one place of a code copy, with the workspace as a real path. */
function copyPath({ ws }, key, given) {
  if (!isAbsolute(given) || CONTROL.test(given)) throw usage("the copy must be a full path");
  const full = resolve(given), rest = [basename(dirname(dirname(full))), basename(dirname(full))];
  let base;
  try { base = realpathSync(dirname(dirname(dirname(full)))); } catch { base = null; }
  if (base !== ws || rest[0] !== "copies" || rest[1] !== key || !FOLDER.test(basename(full))) throw usage(`the copy must be <workspace>/copies/${key}/<repository>`);
  return join(ws, "copies", key, basename(full));
}

function validClaim(c, key) {
  const fields = ["version", "key", "branch", "copy", "paths", "database", "id", "created"];
  return !!c && typeof c === "object" && Object.keys(c).sort().join() === [...fields].sort().join() && c.version === 1 && c.key === key && matches(KEY, key) && matches(BRANCH, c.branch)
    && typeof c.copy === "string" && isAbsolute(c.copy) && Array.isArray(c.paths) && c.paths.length > 0
    && c.paths.every((p) => { try { return plannedPath(p) === p; } catch { return false; } }) && typeof c.database === "boolean" && matches(ID, c.id);
}
function claims(dir) {
  const found = [], broken = [];
  if (!stat(dir)) return { found, broken };
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    let c = null;
    try { if (lstatSync(join(dir, file)).isFile()) c = JSON.parse(readFileSync(join(dir, file), "utf8")); } catch { /* broken */ }
    if (validClaim(c, basename(file, ".json").split(".")[0])) found.push(c); else broken.push(file);
  }
  return { found, broken };
}
const without = ({ id, ...rest }) => rest;
const refuse = (...reasons) => ({ ok: false, reasons });

function claim(args) {
  const o = options(args, { dir: "value", key: "value", branch: "value", copy: "value", paths: "value", id: "value", database: "flag", third: "flag" });
  need(o, "branch", "copy", "paths");
  const key = claimKey(o);
  if (!matches(BRANCH, o.branch) || o.branch.split("/").some((s) => s.endsWith(".lock"))) throw usage("not a plain branch name");
  const list = readJson(o.paths);
  if (!Array.isArray(list) || !list.length) throw usage("--paths must be a JSON file with a list of planned paths, not empty");
  const paths = [...new Set(list.map(plannedPath))];
  const copy = copyPath(place(o, false), key, o.copy);
  if (fold(basename(copy)) === "tracks") throw usage("the repository folder cannot be named tracks: copies/<KEY>/tracks holds the track copies");
  const at = place(o, true);
  return locked(at.lock, () => {
    const { found, broken } = claims(at.dir);
    if (broken.length) return refuse(...broken.map((file) => ({ reason: "broken-claim", file })));
    const own = found.find((c) => c.key === key), others = found.filter((c) => c.key !== key);
    if (own && !o.id) return refuse({ reason: "exists", claim: without(own) });
    if (!own && o.id) return refuse({ reason: "no-claim", key });
    if (own && own.id !== o.id) return refuse({ reason: "wrong-id", key });
    if (own && (own.branch !== o.branch || own.copy !== copy)) return refuse({ reason: "other-branch-or-copy", claim: without(own) });
    const reasons = [], database = !!o.database || !!own?.database;
    for (const c of others) {
      const same = basename(c.copy) === basename(copy);
      const hits = same ? paths.flatMap((mine) => c.paths.filter((p) => clash(mine, p)).map((theirs) => ({ mine, theirs }))) : [];
      if (hits.length) reasons.push({ reason: "overlap", key: c.key, paths: hits });
      if (database && c.database) reasons.push({ reason: "database", key: c.key });
    }
    if (!own) {
      if (others.length >= LIMIT && !o.third) reasons.push({ reason: "third", keys: others.map((c) => c.key) });
      for (const p of [join(at.ws, "copies"), join(at.ws, "copies", key)]) if (stat(p) && !stat(p).isDirectory()) reasons.push({ reason: "link", path: p });
      if (stat(copy)) reasons.push({ reason: "copy-exists", copy });
    }
    if (reasons.length) return refuse(...reasons);
    const c = { version: 1, key, branch: o.branch, copy, paths: [...new Set([...(own?.paths ?? []), ...paths])], database, id: own?.id ?? newId(), created: own?.created ?? new Date().toISOString() };
    writeWhole(join(at.dir, `${key}.json`), `${JSON.stringify(c, null, 1)}\n`);
    return { ok: true, ...c };
  });
}

function list(args) {
  const at = place(options(args, { dir: "value" }), false);
  const now = claims(at.dir), old = claims(join(at.dir, "released"));
  const records = allTracks(at), tracks = [];
  for (const [claimed, running] of [[now.found, true], [old.found, false]]) {
    for (const { key, id } of claimed) {
      for (const t of records.found.find((r) => r.key === key && r.id === id)?.tracks ?? []) {
        const copy = trackCopy(at, key, t.n), there = !!stat(copy);
        if (running || there) tracks.push({ key, id, n: t.n, copy, branch: t.branch, start: t.start, there });
      }
    }
  }
  const broken = [...now.broken, ...old.broken.map((f) => `released/${f}`), ...records.broken];
  return { ok: true, running: now.found, kept: old.found.filter((c) => stat(c.copy)), tracks, broken, lock: lockInfo(at.lock) };
}

function release(args) {
  const o = options(args, { dir: "value", key: "value", id: "value" }), key = claimKey(o);
  need(o, "id");
  const at = place(o, false);
  if (!stat(at.dir)) return refuse({ reason: "no-claim", key });
  place(o, true);
  return locked(at.lock, () => {
    const { found, broken } = claims(at.dir);
    if (broken.includes(`${key}.json`)) return refuse({ reason: "broken-claim", file: `${key}.json` });
    const own = found.find((c) => c.key === key);
    if (!own) return refuse({ reason: "no-claim", key });
    if (own.id !== o.id) return refuse({ reason: "wrong-id", key });
    renameSync(join(at.dir, `${key}.json`), join(at.dir, "released", `${key}.${own.id}.json`));
    return { ok: true, released: key, copy: own.copy, copyStillThere: !!stat(own.copy), tracksStillThere: tracksThere(at, key, own.id) };
  });
}

function unlock(args) {
  const o = options(args, { dir: "value", "user-said-yes": "flag" }), at = place(o, false), info = lockInfo(at.lock);
  if (!info) return refuse({ reason: "no-lock" });
  if (!o["user-said-yes"]) return refuse({ reason: "needs-the-user", ...info });
  if (!stat(at.lock).isFile()) return refuse({ reason: "not-a-lock", ...info });
  unlinkSync(at.lock);
  return { ok: true, unlocked: info };
}

// --- track copies of one claim -----------------------------------------------------
// Their records lie beside the claim file, which keeps exactly its fields.

const trackCopy = ({ ws }, key, n) => join(ws, "copies", key, "tracks", String(n));
const recordFile = ({ dir }, key, id) => join(dir, "tracks", `${key}.${id}.json`);
const plainBranch = (b) => matches(BRANCH, b) && !b.split("/").some((s) => s.endsWith(".lock"));
const fieldsAre = (o, ...names) => !!o && typeof o === "object" && Object.keys(o).sort().join() === names.sort().join();

function validRecord(r, key, id) {
  return fieldsAre(r, "version", "key", "id", "tracks") && r.version === 1 && r.key === key && r.id === id && matches(KEY, key) && matches(ID, id)
    && Array.isArray(r.tracks) && r.tracks.length > 0
    && r.tracks.every((t, i) => fieldsAre(t, "n", "branch", "start") && Number.isSafeInteger(t.n) && t.n > (i ? r.tracks[i - 1].n : 0) && plainBranch(t.branch) && matches(SHA, t.start))
    && new Set(r.tracks.map((t) => t.branch)).size === r.tracks.length;
}
/** The track copies of one claim: [] without a record file, null when it cannot be trusted. */
function readTracks(at, key, id) {
  const folder = stat(join(at.dir, "tracks"));
  if (!folder) return [];
  if (!folder.isDirectory()) return null;
  const file = recordFile(at, key, id), s = stat(file);
  if (!s) return [];
  try {
    const r = s.isFile() ? JSON.parse(readFileSync(file, "utf8")) : null;
    return validRecord(r, key, id) ? r.tracks : null;
  } catch { return null; }
}
function allTracks(at) {
  const found = [], broken = [], folder = join(at.dir, "tracks"), s = stat(folder);
  if (!s) return { found, broken };
  if (!s.isDirectory()) return { found, broken: ["tracks"] };
  for (const file of readdirSync(folder).filter((f) => f.endsWith(".json")).sort()) {
    const [key, id] = file.split(".");
    const tracks = file === `${key}.${id}.json` ? readTracks(at, key, id) : null;
    if (tracks) found.push({ key, id, tracks }); else broken.push(`tracks/${file}`);
  }
  return { found, broken };
}
/** The track copies of a claim that are on disk; with a broken record, everything where they would be. */
function tracksThere(at, key, id) {
  const tracks = readTracks(at, key, id), folder = join(at.ws, "copies", key, "tracks");
  if (tracks) return tracks.map((t) => trackCopy(at, key, t.n)).filter((p) => stat(p));
  try { return readdirSync(folder).sort().map((n) => join(folder, n)); } catch (e) { if (e.code === "ENOENT" || e.code === "ENOTDIR") return []; throw e; }
}

function track(args) {
  const o = options(args, { dir: "value", key: "value", id: "value", repo: "value", branch: "value", start: "value" });
  need(o, "id", "repo", "branch", "start");
  const key = claimKey(o), at = place(o, false);
  if (!plainBranch(o.branch)) throw usage("not a plain branch name");
  if (!matches(SHA, o.start)) throw usage("--start must be a full commit id");
  if (!isAbsolute(o.repo) || CONTROL.test(o.repo)) throw usage("--repo must be a full path");
  const repo = resolve(o.repo);
  if (!stat(at.dir)) return refuse({ reason: "no-claim", key });
  place(o, true);
  return locked(at.lock, () => {
    const { found, broken } = claims(at.dir);
    if (broken.includes(`${key}.json`)) return refuse({ reason: "broken-claim", file: `${key}.json` });
    const own = found.find((c) => c.key === key);
    if (own?.id !== o.id) {
      const released = claims(join(at.dir, "released")).found.some((c) => c.key === key && c.id === o.id);
      return refuse({ reason: released ? "released" : own ? "wrong-id" : "no-claim", key });
    }
    const tracks = readTracks(at, key, own.id);
    if (!tracks) return refuse({ reason: "broken-tracks", file: recordFile(at, key, own.id) });
    const folder = join(at.dir, "tracks"), copies = join(at.ws, "copies", key, "tracks");
    for (const p of [dirname(dirname(copies)), dirname(copies), copies]) if (stat(p) && !stat(p).isDirectory()) return refuse({ reason: "link", path: p });
    // Also past the numbers of an earlier claim of this spec, whose copies may still be there.
    const used = [...allTracks(at).found.filter((r) => r.key === key).flatMap((r) => r.tracks.map((t) => t.n)), ...(stat(copies) ? readdirSync(copies).filter((f) => /^[1-9][0-9]{0,14}$/.test(f)).map(Number) : [])];
    const n = Math.max(0, ...used) + 1, copy = trackCopy(at, key, n);
    if (o.branch === own.branch) return refuse({ reason: "claim-branch", branch: o.branch });
    if (tracks.some((t) => t.branch === o.branch)) return refuse({ reason: "branch-used", branch: o.branch });
    try { git(repo, ["rev-parse", "--git-dir"]); } catch { return refuse({ reason: "not-a-repository", repo }); }
    try { git(repo, ["cat-file", "-e", `${o.start}^{commit}`]); } catch { return refuse({ reason: "no-start", start: o.start }); }
    if (git(repo, ["for-each-ref", "--format=%(refname)", `refs/heads/${o.branch}`])) return refuse({ reason: "branch-exists", branch: o.branch });
    if (!stat(folder)) mkdirSync(folder, { mode: 0o700 });
    writeWhole(recordFile(at, key, own.id), `${JSON.stringify({ version: 1, key, id: own.id, tracks: [...tracks, { n, branch: o.branch, start: o.start }] }, null, 1)}\n`);
    return { ok: true, n, copy, branch: o.branch, start: o.start, make: command(repo, "worktree", "add", "--no-track", "-b", o.branch, copy, o.start) };
  });
}

// --- may a code copy go? -----------------------------------------------------------

/** A git command for the caller to run: no hook and no monitor of the repository. */
const command = (repo, ...args) => ["git", "-C", repo, "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", ...args];

const PACKAGES = ["node_modules", ".venv", "venv", "vendor", ".bundle", "Pods"];

const INTERPRETER = /^python(\d+(\.\d+)?)?$/;
const RUNNING = ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply", "sequencer"];

/** Every entry below a folder, without following a link. `closed` gets the folders that cannot be read. */
function walk(dir, closed, rel = "", out = []) {
  let entries;
  try { entries = readdirSync(join(dir, rel), { withFileTypes: true }); } catch { closed.push(rel); return out; }
  for (const entry of entries) {
    const path = rel ? `${rel}/${entry.name}` : entry.name;
    out.push({ path, name: entry.name, entry });
    if (entry.isDirectory()) walk(dir, closed, path, out);
  }
  return out;
}

/** Commits that only this copy knows: from its own HEAD log and refs, and reachable from no shared ref. */
function looseCommits(copy, gitDir) {
  let log = "";
  try { log = readFileSync(join(gitDir, "logs/HEAD"), "utf8"); } catch (e) { if (e.code !== "ENOENT") throw e; }
  const own = ["refs/worktree", "refs/bisect", "refs/rewritten"];
  const named = [...log.split("\n").flatMap((l) => l.split(" ", 2)), ...git(copy, ["for-each-ref", "--format=%(objectname)", ...own]).split("\n")];
  const commits = [...new Set(named)].filter((sha) => SHA.test(sha) && !/^0+$/.test(sha));
  if (!commits.length) return [];
  return git(copy, ["rev-list", "--ignore-missing", ...commits, "--not", ...own.map((r) => `--exclude=${r}/*`), "--glob=refs/*"]).split("\n").filter(Boolean);
}

function leftover(args) {
  const o = options(args, { dir: "value", key: "value", id: "value", track: "value", "repo-copy": "value", "remote-head": "value", "merged-head": "value", "log-copy": "value", allow: "list", "user-said-yes": "flag" });
  const ofTrack = o.track !== undefined;
  need(o, "id", "repo-copy", ...(ofTrack ? [] : ["log-copy"]));
  if (ofTrack && !matches(/^[1-9][0-9]{0,14}$/, o.track)) throw usage("--track must be the number that track gave");
  if (ofTrack && (o["remote-head"] ?? o["merged-head"]) !== undefined) throw usage("a track copy is proved by the claim's branch: no --remote-head or --merged-head");
  if (!ofTrack && o["user-said-yes"]) throw usage("--user-said-yes is only for --track");
  const key = claimKey(o), at = place(o, false);
  for (const f of ["remote-head", "merged-head"]) if (o[f] !== undefined && !matches(SHA, o[f])) throw usage(`--${f} must be a full commit id`);
  const allow = (o.allow ?? []).map(plannedPath);
  for (const a of allow) if (!PACKAGES.includes(basename(a))) throw usage(`--allow takes only package folders (${PACKAGES.join(", ")})`);
  if (!isAbsolute(o["repo-copy"]) || (o["log-copy"] !== undefined && !isAbsolute(o["log-copy"]))) throw usage("--repo-copy and --log-copy must be full paths");

  const reasons = [], keep = (reason, detail) => reasons.push({ reason, ...detail });
  const answer = (more) => ({ ok: !reasons.length, verdict: reasons.length ? "keep" : "removable", copy: o["repo-copy"], reasons, ...(reasons.length ? {} : more) });

  // The claim, running or released, names exactly this folder.
  const own = [...claims(at.dir).found, ...claims(join(at.dir, "released")).found].find((c) => c.key === key && c.id === o.id);
  if (!own) { keep("claim", { say: "no claim with this key and id" }); return answer(); }
  let copy = own.copy, recorded = null;
  if (ofTrack) {
    const tracks = readTracks(at, key, own.id);
    if (!tracks) { keep("broken-tracks", { file: recordFile(at, key, own.id) }); return answer(); }
    recorded = tracks.find((t) => t.n === Number(o.track));
    if (!recorded) { keep("track", { say: "no track copy with this number is recorded" }); return answer(); }
    copy = trackCopy(at, key, recorded.n);
  }
  if (resolve(o["repo-copy"]) !== copy) {
    let same = false;
    const parts = relative(at.ws, copy).split(sep);
    try { same = join(realpathSync(resolve(o["repo-copy"], ...parts.map(() => ".."))), ...resolve(o["repo-copy"]).split(sep).slice(-parts.length)) === copy; } catch { /* not the same */ }
    if (!same) { keep("claim", { say: "the claim names another folder", claimed: copy }); return answer(); }
  }
  for (const p of [join(at.ws, "copies"), join(at.ws, "copies", key), ...(ofTrack ? [dirname(copy)] : []), copy]) {
    const s = stat(p);
    if (!s) { keep("missing", { path: p }); return answer(); }
    if (!s.isDirectory()) { keep("link", { path: p }); return answer(); }
  }

  // A linked worktree of a repository, not a checkout of its own.
  let main, gitDir;
  try {
    let top, common;
    [top, gitDir, common] = git(copy, ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-dir", "--git-common-dir"]).trimEnd().split("\n");
    if (realpathSync(top) !== copy || !stat(join(copy, ".git"))?.isFile() || realpathSync(gitDir) === realpathSync(common)) { keep("not-a-copy"); return answer(); }
    if (stat(join(gitDir, "locked"))) keep("locked");
    main = realpathSync(common);
  } catch { keep("not-a-copy"); return answer(); }

  // The last commit is safe elsewhere: on the remote, or for a track copy on the claim's branch.
  const expected = recorded?.branch ?? own.branch;
  const branch = git(copy, ["symbolic-ref", "-q", "HEAD"], [0, 1]).trim();
  if (branch !== `refs/heads/${expected}`) keep("head", { say: branch ? "HEAD is on another branch" : "HEAD is on no branch", expected });
  const head = git(copy, ["rev-parse", "--verify", "HEAD^{commit}"]).trim(), given = [o["remote-head"], o["merged-head"]].filter(Boolean);
  let joined = false;
  if (ofTrack) {
    joined = isAncestor(copy, head, `refs/heads/${own.branch}`);
    // Still at its start: nothing was built.
    if (!joined && head !== recorded.start && !o["user-said-yes"]) keep("not-joined", { head, into: own.branch });
  } else {
    const there = tracksThere(at, key, own.id);
    if (there.length) keep("tracks", some(there));
    if (!given.length) keep("no-remote-commit");
    // 128: a commit that is not in this repository proves nothing.
    else if (!given.some((sha) => sha === head || isAncestor(copy, head, sha))) keep("not-pushed", { head });
  }

  const loose = looseCommits(copy, gitDir);
  if (loose.length) keep("loose-commits", { count: loose.length, commits: loose.slice(0, 20) });
  const busy = RUNNING.filter((f) => stat(join(gitDir, f)));
  if (busy.length) keep("in-progress", { found: busy });

  // Changes, also those that git was told not to show.
  const hidden = git(copy, ["ls-files", "-v", "-z"]).split("\0").filter((l) => /^[a-zS] /.test(l)).map((l) => l.slice(2));
  if (hidden.length) keep("hidden", some(hidden));
  const staged = git(copy, ["ls-files", "-s", "-z"]).split("\0").filter(Boolean).map((l) => ({ mode: l.slice(0, 6), path: l.slice(l.indexOf("\t") + 1) }));
  const closed = [], all = walk(copy, closed), outside = [], secret = [];
  const nested = [...new Set([...staged.filter((f) => f.mode === "160000").map((f) => f.path), ...all.filter((f) => f.path !== ".git" && f.name.toLowerCase() === ".git").map((f) => f.path)])];
  const pointsOut = (path) => {
    const target = resolve(dirname(join(copy, path)), readlinkSync(join(copy, path)));
    let real = target;
    try { real = realpathSync(join(copy, path)); } catch { /* it points to nothing */ }
    return !within(target, copy) || !within(real, copy);
  };
  for (const f of staged) if (stat(join(copy, f.path))?.isSymbolicLink() && pointsOut(f.path)) outside.push(f.path);

  // The link of a virtual environment to the Python of the system: git removes the link, never its target.
  const interpreter = (path) => {
    const [name, bin, venv] = path.split("/").reverse();
    try { return INTERPRETER.test(name) && bin === "bin" && [".venv", "venv"].includes(venv) && statSync(join(copy, path)).isFile(); } catch { return false; }
  };

  const changed = [], untracked = [], ignored = [], log = [], mission = `.allye/missions/${key.toLowerCase()}`;
  let saved = null;
  try { saved = realpathSync(o["log-copy"]); if (!stat(resolve(o["log-copy"])).isDirectory() || within(saved, copy)) saved = null; } catch { /* no copy */ }
  const logFile = (path) => {
    // A track copy has no log of its own to save: a mission file there is unknown.
    if (ofTrack && o["log-copy"] === undefined) { ignored.push(path); return; }
    let same = false;
    try {
      const twin = saved && join(saved, path.slice(mission.length + 1));
      same = !!twin && stat(join(copy, path)).isFile() && stat(twin).isFile() && realpathSync(twin) === twin;
      if (same) {
        const mine = readFileSync(join(copy, path)), there = readFileSync(twin);
        // Later journal lines go to the saved log: it may be longer, never different.
        same = mine.equals(path === `${mission}/log.md` ? there.subarray(0, mine.length) : there);
      }
    } catch { /* gone or not readable: not saved */ }
    if (!same) log.push(path);
  };
  const entries = git(copy, ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--ignored=matching", "--ignore-submodules=none"]).split("\0").filter(Boolean);
  for (const e of entries) {
    const code = e.slice(0, 2), path = e.slice(3).replace(/\/$/, "");
    if (code === "??") { untracked.push(path); continue; }
    if (code !== "!!") { changed.push(path); continue; }
    const s = stat(join(copy, path));
    if (allow.some((a) => within(path, a)) && !s.isSymbolicLink()) {
      for (const f of all.filter((x) => within(x.path, path))) {
        if (f.entry.isSymbolicLink() && pointsOut(f.path) && !interpreter(f.path)) outside.push(f.path);
        if (/^\.env/i.test(f.name) && allow.includes(dirname(f.path))) secret.push(f.path);
      }
    } else if (s.isDirectory() && (within(path, mission) || within(mission, path))) {
      for (const f of all.filter((x) => x.path.startsWith(`${path}/`) && !x.entry.isDirectory())) {
        if (within(f.path, mission)) logFile(f.path); else ignored.push(f.path);
      }
    } else if (within(path, mission)) logFile(path);
    else ignored.push(path);
  }
  for (const [reason, paths] of Object.entries({ changed, untracked, ignored, log, submodule: nested, "outside-link": outside, "private-file": secret, unreadable: closed })) if (paths.length) keep(reason, some(paths));
  const remove = command(main, "worktree", "remove", copy);
  if (!ofTrack) return answer({ head, remove });
  if (!joined) return answer({ head, remove, branchStays: recorded.branch });
  const checkout = checkoutOf(copy, own.branch);
  return answer({ head, remove, removeBranch: checkout && command(checkout, "branch", "-d", recorded.branch) });
}
/** The checkout that has this branch checked out, or null. */
function checkoutOf(repo, branch) {
  for (const entry of git(repo, ["worktree", "list", "--porcelain"]).split("\n\n")) {
    const lines = entry.split("\n"), path = lines[0].slice("worktree ".length);
    if (lines.includes(`branch refs/heads/${branch}`) && stat(path)) return path;
  }
  return null;
}
const some = (paths) => ({ count: paths.length, paths: paths.slice(0, 20) });
function isAncestor(repo, older, newer) {
  try { git(repo, ["merge-base", "--is-ancestor", older, newer]); return true; } catch { return false; }
}

// --- what all copies of a repository share -------------------------------------------

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const repository = (o) => {
  need(o, "repo");
  if (!isAbsolute(o.repo) || CONTROL.test(o.repo)) throw usage("--repo must be a full path");
  return realpathSync(git(o.repo, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).trimEnd());
};

/** Name, mode and content or link target of a file or folder and everything in it; only hashed, never shown. */
function contents(root) {
  const entry = (name) => {
    const path = join(root, name), s = stat(path);
    if (!s) return [name, "none"];
    if (s.isSymbolicLink()) {
      let text = null;
      try { if (statSync(path).isFile()) text = sha256(readFileSync(path)); } catch { /* it points to nothing */ }
      return [name, "link", readlinkSync(path), text];
    }
    return [name, s.mode, s.isFile() ? sha256(readFileSync(path)) : null];
  };
  const closed = [], top = stat(root), folder = top?.isDirectory() || (top?.isSymbolicLink() && statSync(root, { throwIfNoEntry: false })?.isDirectory());
  const all = folder ? walk(root, closed).map((f) => f.path).sort() : [];
  if (closed.length) throw usage(`cannot read a folder below ${root}`);
  return [entry(""), ...all.map(entry)];
}

function shared(args) {
  const o = options(args, { repo: "value", branch: "list" }), branches = [...new Set(o.branch ?? [])].sort();
  if (!branches.every(plainBranch)) throw usage("not a plain branch name");
  const common = repository(o);
  // Without the settings of this script itself: they would hide the hooks folder of the repository.
  const values = git(common, ["config", "--show-scope", "-z", "--get-all", "core.hooksPath"]).split("\0");
  const hooksPath = values.flatMap((v, i) => (i % 2 && values[i - 1] !== "command" ? [v] : [])).at(-1) ?? null;
  const stashed = git(common, ["for-each-ref", "refs/stash"]) ? git(common, ["rev-list", "--walk-reflogs", "refs/stash"]) : "";
  const parts = Object.fromEntries(Object.entries({
    config: [contents(join(common, "config")), contents(join(common, "config.worktree"))],
    hooks: [contents(join(common, "hooks")), hooksPath],
    info: contents(join(common, "info")),
    stash: stashed,
    branches: branches.map((b) => [b, git(common, ["for-each-ref", "--format=%(refname) %(objectname)", `refs/heads/${b}`])]),
  }).map(([name, value]) => [name, sha256(JSON.stringify(value))]));
  return { ok: true, hash: sha256(JSON.stringify(parts)), parts };
}

// --- the workspace of a harness without one ------------------------------------------

function workspace(args) {
  const o = options(args, { repo: "value", key: "value" });
  const key = o.key === undefined ? null : claimKey(o), common = repository(o);
  // The first is the main checkout, also when --repo is a linked worktree.
  const checkouts = git(common, ["worktree", "list", "--porcelain"]).split("\n").filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9));
  const name = basename(checkouts[0]);
  if (CONTROL.test(name) || (key && (!FOLDER.test(name) || fold(name) === "tracks"))) return refuse({ reason: "repository-name", name });
  let path = realpathSync(homedir());
  const parts = [".allye", "workspaces", `${name}-${sha256(common).slice(0, 8)}`], folder = join(path, ...parts);
  const inside = [common, ...checkouts.map((c) => { try { return realpathSync(c); } catch { return resolve(c); } })].find((c) => within(folder, c));
  if (inside) return refuse({ reason: "inside-checkout", path: folder, checkout: inside });
  for (const part of [...parts, "running"]) {
    path = join(path, part);
    if (part !== "running" && !stat(path)) try { mkdirSync(path, { mode: 0o700 }); } catch (e) { if (e.code !== "EEXIST") throw e; }
    const s = stat(path);
    if (!s) continue;
    if (!s.isDirectory()) return refuse({ reason: "link", path });
    if (process.getuid && s.uid !== process.getuid()) return refuse({ reason: "owner", path });
    if (process.platform !== "win32" && s.mode & 0o022) return refuse({ reason: "writable", path });
  }
  return { ok: true, workspace: folder, dir: join(folder, "running"), ...(key ? { copy: join(folder, "copies", key, name) } : {}) };
}

cli(import.meta.url, { claim, list, release, unlock, leftover, track, shared, workspace });
