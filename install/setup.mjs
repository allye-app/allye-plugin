#!/usr/bin/env node
// setup: the exact parts of the project setup, so that no agent has to do them from memory.
// Offline, no dependencies. It reads no credentials and changes nothing but the files named in the call.
//
// Shared by every harness:
//   record init|release   --file <record> --release-version <x.y.z> --commit <sha> --package <sha256>
//   record project        --file <record> --key <PROJECT> [--provider <p> --model <m> --effort <e>] [--folder <path>]...
//   record intent         --file <record> --type connection|skill|section|commander --name <name> [--project <PROJECT>]   before a creation
//   record done           --file <record> --type <type> --id <id> [--project <PROJECT>]    right after it, or after an update
//   record step           --file <record> --project <PROJECT> --step skill|section|instructions|checked
//   record forget         --file <record> --type <type> [--project <PROJECT>] [--id <id>]  only the entry, after the item is gone
//   record check          --file <record> --live <JSON: {items: [{type, id, name, description?}]}>   the id of a connection is its name
//   record show           --file <record>          record unlock --file <record> --user-said-yes
//   next                  --file <record>          the first missing step
//   match    --folders <JSON list of folders> --repositories <JSON list of {project, url}>
//   address  --in <JSON list of addresses> [--into <folder>]      checks clone addresses; never repeats a refused one
//   inspect  --repo <fresh clone>                                 agent settings, hooks and MCP files, by path
// OpenBot only:
//   package  --plugin <root> --out <new folder> [--commit <sha>]    verify-package --folder <folder> [--expect <sha256>]
//   snapshot --in <JSON: {agents, sections, skills, connections}>   exactly the fields of FIELDS below; ids and hashes, no texts
//   compare  --before <snapshot> --after <snapshot> --record <record> [--setup-bot <id>]
//
// One JSON object on stdout. Exit: 0 fine, 1 refused, different or something to look at, 2 wrong call.
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { cli, CONTROL, git, ID, locked, lockInfo, matches, need, newId, options, readJson, SHA, stat, usage, writeWhole } from "./running.mjs";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const refuse = (...reasons) => ({ ok: false, reasons });
const isObject = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const fields = (x, required, optional = []) => isObject(x) && required.every((k) => Object.hasOwn(x, k)) && Object.keys(x).every((k) => required.includes(k) || optional.includes(k));

// --- record -------------------------------------------------------------------------

const TYPES = ["connection", "skill", "section", "commander"];
const STEPS = ["skill", "section", "instructions", "checked"]; // of a Commander, after it exists
const PROJECT = /^[A-Z][A-Z0-9]{1,9}$/, VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/, HASH = /^[0-9a-f]{64}$/;
const ITEM_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/, MODEL = /^[A-Za-z0-9~][A-Za-z0-9._:@/-]{0,199}$/;
const MARKER = /allye-setup:[A-Z][A-Z0-9]{1,9}:[0-9a-f]{32}(?![0-9a-f])/g;
const marker = (record, project) => `allye-setup:${project}:${record.setupId}`;
// The usual forms of keys and tokens. A bare sk- needs length and a digit: `sk-learn-examples` is a plain name.
const TOKEN = /\b(?:(?:gh[pousr]_|github_pat_|glpat-|xox[a-z]-)[A-Za-z0-9_-]{8,}|sk-(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{12,}|eyJ[A-Za-z0-9_-]{16,}|[0-9a-f]{40,}\b)/i;
// An e-mail address, or an address with a user.
const PERSONAL = /[^\s@/]+@[^\s@/]+\.[^\s@/]+|:\/\/[^/\s]*@|\bbearer\s/i;
const PRIVATE = { test: (s) => TOKEN.test(s) || PERSONAL.test(s) };
const plain = (s, max) => typeof s === "string" && s.length > 0 && s.length <= max && s.trim() === s && !CONTROL.test(s) && !PRIVATE.test(s);

function problem(r) {
  if (!fields(r, ["version", "setupId", "release", "projects", "items"]) || r.version !== 1 || !matches(ID, r.setupId)) return "form";
  if (!fields(r.release, ["version", "commit", "package"]) || !matches(VERSION, r.release.version) || !matches(SHA, r.release.commit) || !matches(HASH, r.release.package)) return "release";
  if (!isObject(r.projects) || !Array.isArray(r.items)) return "form";
  for (const [key, p] of Object.entries(r.projects)) {
    if (!matches(PROJECT, key) || !fields(p, ["folders"], ["provider", "model", "effort"])) return "project";
    if (!Array.isArray(p.folders) || !p.folders.every((f) => plain(f, 1000) && isAbsolute(f))) return "folder";
    if ([p.provider, p.model, p.effort].some((v) => v !== undefined && (!matches(MODEL, v) || PRIVATE.test(v)))) return "model";
  }
  const seen = new Set();
  for (const i of r.items) {
    if (!fields(i, ["type", "id", "name", "project", "marker", "state"], ["steps"]) || !TYPES.includes(i.type) || !plain(i.name, 80)) return "item";
    if (!["intent", "done", "update"].includes(i.state) || (i.state === "intent" ? i.id !== null : !matches(ITEM_ID, i.id) || PRIVATE.test(i.id))) return "item";
    const bot = i.type === "commander";
    if (bot ? !Object.hasOwn(r.projects, i.project) || i.marker !== marker(r, i.project) || !Array.isArray(i.steps) || i.steps.some((s) => !STEPS.includes(s)) : i.project !== null || i.marker !== null || i.steps) return "item";
    const place = `${i.type} ${i.project}`;
    if (seen.has(place)) return "item twice";
    seen.add(place);
  }
  return null;
}

function recordFile(o) {
  need(o, "file");
  if (!isAbsolute(o.file) || CONTROL.test(o.file)) throw usage("--file must be a full path");
  const dir = stat(dirname(resolve(o.file))), s = stat(o.file);
  if (!dir?.isDirectory() || (s && !s.isFile())) throw usage("the record must be a real file in a real folder, no link");
  return { file: resolve(o.file), there: !!s, lock: `${resolve(o.file)}.lock` };
}
function load({ file, there }) {
  if (!there) return { stop: refuse({ reason: "no-record" }) };
  let r, why;
  try { r = JSON.parse(readFileSync(file, "utf8")); why = problem(r); } catch { why = "not JSON"; }
  return why ? { stop: refuse({ reason: "unreadable-record", why }) } : { r };
}
/** Reads, changes and writes under the lock. `change` returns the answer; a refusal writes nothing. */
function edit(o, change) {
  const at = recordFile(o);
  return locked(at.lock, () => {
    const { r, stop } = load(recordFile(o));
    if (stop) return stop;
    const answer = change(r);
    if (!answer.ok) return answer;
    const why = problem(r);
    if (why) throw usage(`refused: the ${why} holds a value that does not belong in the record`);
    writeWhole(at.file, `${JSON.stringify(r, null, 1)}\n`);
    return answer;
  });
}
function release(o) {
  need(o, "release-version", "commit", "package");
  const r = { version: o["release-version"], commit: o.commit, package: o.package };
  if (!matches(VERSION, r.version) || !matches(SHA, r.commit) || !matches(HASH, r.package)) throw usage("a release needs x.y.z, a full commit id and the package hash");
  return r;
}
/** Below 0: a is older than b. */
const byVersion = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
function which(o) {
  need(o, "type");
  if (!TYPES.includes(o.type)) throw usage(`--type is one of ${TYPES.join(", ")}`);
  if ((o.type === "commander") !== (o.project !== undefined)) throw usage("--project belongs to a commander, and only there");
  if (o.project !== undefined && !matches(PROJECT, o.project)) throw usage("--project must be a project key");
  if (o.id !== undefined && !matches(ITEM_ID, o.id)) throw usage("--id is not an id");
  return (i) => i.type === o.type && i.project === (o.project ?? null);
}
const V = "value";
const RELEASE = { file: V, "release-version": V, commit: V, package: V }, ITEM = { file: V, type: V, project: V, id: V, name: V };

const RECORD = {
  init(args) {
    const o = options(args, RELEASE), at = recordFile(o), to = release(o);
    return locked(at.lock, () => {
      if (stat(at.file)) return refuse({ reason: "exists" });
      const r = { version: 1, setupId: newId(), release: to, projects: {}, items: [] };
      writeWhole(at.file, `${JSON.stringify(r, null, 1)}\n`);
      return { ok: true, setupId: r.setupId };
    });
  },
  release(args) {
    const o = options(args, RELEASE), to = release(o);
    return edit(o, (r) => {
      const now = r.release, order = byVersion(to.version, now.version);
      if (order < 0) return refuse({ reason: "older", recorded: now.version });
      if (!order && to.commit !== now.commit) return refuse({ reason: "other-commit", recorded: now.commit });
      if (!order && to.package !== now.package) return refuse({ reason: "other-package", recorded: now.package });
      if (!order) return { ok: true, same: true };
      r.release = to;
      for (const i of r.items) {
        if (i.type === "skill" && i.state === "done") i.state = "update";
        if (i.steps) i.steps = i.steps.filter((s) => s === "section");
      }
      return { ok: true, from: now.version, to: to.version };
    });
  },
  project(args) {
    const o = options(args, { file: V, key: V, provider: V, model: V, effort: V, folder: "list" });
    need(o, "key");
    if (!matches(PROJECT, o.key)) throw usage("--key must be a project key");
    return edit(o, (r) => {
      const { folders = [], ...old } = r.projects[o.key] ?? {};
      r.projects[o.key] = { ...old, ...Object.fromEntries(["provider", "model", "effort"].filter((k) => o[k]).map((k) => [k, o[k]])), folders: o.folder ?? folders };
      return { ok: true, key: o.key, ...r.projects[o.key] };
    });
  },
  intent(args) {
    const o = options(args, ITEM), own = which(o);
    need(o, "name");
    return edit(o, (r) => {
      if (o.project && !Object.hasOwn(r.projects, o.project)) return refuse({ reason: "no-project", project: o.project });
      const there = r.items.find(own);
      if (there) return refuse({ reason: "exists", item: there });
      const i = { type: o.type, id: null, name: o.name, project: o.project ?? null, marker: o.project ? marker(r, o.project) : null, state: "intent", ...(o.project && { steps: [] }) };
      r.items.push(i);
      return { ok: true, ...i };
    });
  },
  done(args) {
    const o = options(args, ITEM), own = which(o);
    need(o, "id");
    return edit(o, (r) => {
      const i = r.items.find(own);
      if (!i) return refuse({ reason: "no-intent" });
      if (i.id !== null && i.id !== o.id) return refuse({ reason: "other-id", recorded: i.id });
      Object.assign(i, { id: o.id, state: "done" });
      return { ok: true, ...i };
    });
  },
  step(args) {
    const o = options(args, { file: V, project: V, step: V });
    need(o, "project", "step");
    if (!STEPS.includes(o.step)) throw usage(`--step is one of ${STEPS.join(", ")}`);
    return edit(o, (r) => {
      const i = r.items.find((x) => x.type === "commander" && x.project === o.project);
      if (i?.state !== "done") return refuse({ reason: "not-created" });
      const missing = STEPS.slice(0, STEPS.indexOf(o.step)).filter((s) => !i.steps.includes(s));
      if (missing.length) return refuse({ reason: "earlier-step-missing", missing });
      i.steps = STEPS.filter((s) => s === o.step || i.steps.includes(s));
      return { ok: true, project: o.project, steps: i.steps };
    });
  },
  forget(args) {
    const o = options(args, ITEM), own = which(o);
    return edit(o, (r) => {
      const i = r.items.find(own);
      if (!i) return refuse({ reason: "not-in-record" });
      if (i.id !== (o.id ?? null)) return refuse({ reason: "other-id", recorded: i.id });
      r.items = r.items.filter((x) => x !== i);
      return { ok: true, forgotten: i };
    });
  },
  show(args) {
    const { r, stop } = load(recordFile(options(args, { file: V })));
    return stop ?? { ok: true, record: r };
  },
  check(args) {
    const o = options(args, { file: V, live: V }), { r, stop } = load(recordFile(o));
    if (stop) return stop;
    need(o, "live");
    const live = readJson(o.live)?.items;
    if (!Array.isArray(live) || !live.every((x) => isObject(x) && TYPES.includes(x.type) && typeof x.id === "string" && x.id && typeof x.name === "string")) throw usage("--live needs {items: [{type, id, name, description?}]}");
    const marks = (x) => [...new Set(String(x.description ?? "").match(MARKER) ?? [])];
    const items = r.items.map((i) => {
      const say = (result, more) => ({ type: i.type, project: i.project, name: i.name, id: i.id, result, ...more });
      const same = live.filter((x) => x.type === i.type);
      if (i.id === null) {
        const found = same.filter((x) => x.name === i.name || (i.marker && marks(x).includes(i.marker))).map((x) => x.id);
        return found.length ? say("unclear", { found }) : say("not-created");
      }
      const x = same.find((y) => y.id === i.id);
      if (!x) return say("missing");
      const wrong = [...(x.name === i.name ? [] : ["name"]), ...(i.marker === null || marks(x).join() === i.marker ? [] : ["marker"])];
      return wrong.length ? say("mismatch", { fields: wrong }) : say("matches");
    });
    const known = new Set(items.flatMap((i) => [i.id, ...(i.found ?? [])]));
    const unrecorded = live.filter((x) => x.type === "commander" && marks(x).length && !known.has(x.id)).map((x) => ({ id: x.id, name: x.name, marker: marks(x).join(" ") }));
    return { ok: !unrecorded.length && items.every((i) => ["matches", "not-created"].includes(i.result)), items, unrecorded };
  },
  unlock(args) {
    const o = options(args, { file: V, "user-said-yes": "flag" }), { lock } = recordFile(o), info = lockInfo(lock);
    if (!info) return refuse({ reason: "no-lock" });
    if (!o["user-said-yes"] || !stat(lock).isFile()) return refuse({ reason: "needs-the-user", ...info });
    unlinkSync(lock);
    return { ok: true, unlocked: info };
  },
};

function record([name, ...args]) {
  if (!Object.hasOwn(RECORD, name ?? "")) throw usage(`record operations: ${Object.keys(RECORD).join(", ")}`);
  return RECORD[name](args);
}

/** create: write the intent, then create. look: an intent without an id, so read the live list first. */
function next(args) {
  const { r, stop } = load(recordFile(options(args, { file: V })));
  if (stop) return stop;
  const item = (type, project = null) => r.items.find((i) => i.type === type && i.project === project);
  const open = (type, project) => {
    const i = item(type, project), at = { type, ...(project && { project }) };
    if (!i) return { step: "create", ...at };
    if (i.state === "intent") return { step: "look", ...at, name: i.name };
    if (i.state === "update") return { step: "update", ...at, id: i.id };
    const missing = i.steps && STEPS.find((s) => !i.steps.includes(s));
    return missing ? { step: missing, ...at, id: i.id } : null;
  };
  const projects = Object.keys(r.projects), bots = projects.map((p) => open("commander", p)).filter(Boolean);
  const found = (item("connection") && open("connection")) || (!projects.length && { step: "choose-projects" }) || open("skill") || open("section")
    // All Commanders first: their later steps wait for an answer, and a tool may take folders only in this turn.
    || bots.find((b) => ["create", "look"].includes(b.step)) || bots[0] || { step: "none" };
  return { ok: true, ...found };
}

// --- addresses and folders ------------------------------------------------------------------

const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;
const SEGMENT = /^(?!\.{1,2}$)[A-Za-z0-9._~][A-Za-z0-9._~-]*$/;

/** The parts of an https, ssh:// or scp address, or why it is none. `strict` also refuses what only a local remote may hold. */
function parseAddress(url, strict) {
  const no = (why) => ({ refused: why });
  if (typeof url !== "string" || !url || url.length > 1000) return no("not an address");
  if (CONTROL.test(url) || /\s/.test(url)) return no("spaces or control characters");
  if (url.startsWith("-")) return no("a leading -");
  const full = url.match(/^(https|ssh):\/\/(?:([^/?#]*)@)?([^/?#@:]+)(?::([0-9]{1,5}))?\/([^?#]*)([?#].*)?$/i);
  const scp = full ? null : url.match(/^(?:([^/?#@:]+)@)?([^/?#@:]+):(?!\/)([^?#]*)([?#].*)?$/);
  if (!full && (!scp || url.includes("::") || (strict && !scp[1]))) return no("only https:// and SSH addresses");
  const [scheme, user, rawHost, port, rawPath, tail] = full ? [full[1].toLowerCase(), ...full.slice(2)] : ["scp", scp[1], scp[2], undefined, scp[3], scp[4]];
  if (strict && user !== undefined && (scheme === "https" || !/^[A-Za-z_][A-Za-z0-9_-]{0,31}$/.test(user) || PRIVATE.test(user))) return no("it holds a user name, password or token");
  if (strict && tail) return no("a query or fragment, which can hold a token");
  const host = rawHost.toLowerCase(), path = rawPath.replace(/\/+$/, ""), parts = path.split("/");
  if (!HOST.test(host) || (port && !(+port > 0 && +port < 65536))) return no("not a plain host name");
  if (parts.length < 2 || !parts.every((p) => SEGMENT.test(p))) return no("not a plain owner and repository");
  if (strict && EXAMPLE.test(host)) return no("an example address, which leads to no repository");
  const repository = parts.at(-1).replace(/\.git$/i, "");
  if (parts.some((p) => TOKEN.test(p)) || TOKEN.test(host)) return no("a part of it looks like a key or token");
  if (!SEGMENT.test(repository)) return no("not a plain owner and repository");
  const where = port ? `${host}:${port}` : host, login = user === undefined || !strict ? "git" : user;
  const address = scheme === "https" ? `https://${where}/${path}` : scheme === "ssh" ? `ssh://${login}@${where}/${path}` : `${login}@${host}:${path}`;
  const standard = !port || +port === (scheme === "https" ? 443 : 22);
  return { host: where, owner: parts.slice(0, -1).join("/"), repository, address, scheme, same: `${standard ? host : where}/${[...parts.slice(0, -1), repository].join("/")}`.toLowerCase() };
}
// Names that are reserved for examples and never lead to a repository.
const EXAMPLE = /(^|\.)(example(\.(com|net|org))?|test|invalid|localhost)$/;
const folderName = (repository) => repository.toLowerCase().replace(/[^a-z0-9._-]/g, "-").replace(/^[.-]+/, "").slice(0, 100) || "repository";
function realFolder(path, flag) {
  if (typeof path !== "string" || !isAbsolute(path) || CONTROL.test(path) || !stat(path)?.isDirectory()) throw usage(`${flag} must be the full path of a real folder`);
  return resolve(path);
}

function address(args) {
  const o = options(args, { in: V, into: V });
  need(o, "in");
  const list = readJson(o.in);
  if (!Array.isArray(list) || !list.length) throw usage("--in needs a JSON list of addresses");
  // A missing folder is fine when its parent is there: git makes it with the first clone.
  const missing = o.into !== undefined && typeof o.into === "string" && isAbsolute(o.into) && !CONTROL.test(o.into) && !stat(o.into);
  const into = o.into === undefined ? null : missing ? join(realFolder(dirname(resolve(o.into)), "the parent of --into"), basename(resolve(o.into))) : realFolder(o.into, "--into"), used = new Set();
  const addresses = list.map((url, index) => {
    const { refused, same, scheme, ...a } = parseAddress(url, true);
    if (refused) return { index, refused };
    a.folder = folderName(a.repository);
    if (!into) return { index, ...a };
    const target = join(into, a.folder), taken = !!stat(target) || used.has(target);
    used.add(target);
    if (taken) return { index, ...a, target, taken };
    const transport = scheme === "https" ? "https" : "ssh";
    return { index, ...a, target, clone: ["git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "protocol.allow=never", "-c", `protocol.${transport}.allow=always`,
      "clone", "--no-recurse-submodules", "--template=", "--", a.address, target] };
  });
  return { ok: addresses.every((a) => !a.refused && !a.taken), addresses };
}

function match(args) {
  const o = options(args, { folders: V, repositories: V });
  need(o, "folders", "repositories");
  const folders = readJson(o.folders), wanted = readJson(o.repositories);
  if (!Array.isArray(folders) || !folders.every((f) => typeof f === "string" && isAbsolute(f))) throw usage("--folders needs a JSON list of full paths");
  if (!Array.isArray(wanted) || !wanted.every((w) => isObject(w) && matches(PROJECT, w.project))) throw usage("--repositories needs a JSON list of {project, url}");
  const repositories = wanted.map((w) => { const a = parseAddress(w.url, false); return { project: w.project, ...(a.refused ? { refused: a.refused } : { address: a.address }), folders: [], same: a.same }; });
  const others = [];
  for (const folder of folders) {
    let top, url;
    try { top = realpathSync(git(folder, ["rev-parse", "--show-toplevel"]).trimEnd()); } catch { others.push({ folder, reason: "no-repository" }); continue; }
    if (top !== realpathSync(folder)) { others.push({ folder, reason: "not-the-top-folder" }); continue; }
    url = git(folder, ["config", "--get", "remote.origin.url"], [0, 1]).trim();
    const a = parseAddress(url, false), hits = a.same ? repositories.filter((r) => r.same === a.same) : [];
    for (const r of hits) r.folders.push(folder);
    if (!hits.length) others.push(a.same ? { folder, reason: "another-repository", address: a.address } : { folder, reason: "no-usable-address" });
  }
  return { ok: true, repositories: repositories.map(({ same, ...r }) => r), others };
}

// What another tool would load or run by itself after a clone.
const LOADED = [
  ["mcp", /(^|\/)\.?mcp\.json$|(^|\/)mcp[_-]?(config|servers)\.json$/i],
  ["submodules", /^\.gitmodules$/i],
  ["hooks", /(^|\/)(\.husky|\.githooks|git-hooks)\/|(^|\/)(\.?lefthook(-local)?\.ya?ml|\.pre-commit-config\.ya?ml|\.envrc)$|(^|\/)\.vscode\/(tasks|settings|launch)\.json$|(^|\/)\.devcontainer(\/|\.json$)/i],
  ["agents", /(^|\/)(AGENTS(\.override)?|CLAUDE(\.local)?|GEMINI|SKILL)\.md$|(^|\/)\.(claude|codex|opencode|cursor|pi|omp|omo|gemini|agents|openbot|windsurf|continue|roo|cline|kiro|devin|allye)(\/|$)|(^|\/)\.(cursorrules|windsurfrules|clinerules)(\/|$)|(^|\/)opencode\.jsonc?$|(^|\/)copilot-instructions\.md$/i],
];
function inspect(args) {
  const o = options(args, { repo: V });
  need(o, "repo");
  const repo = realFolder(o.repo, "--repo"), found = { agents: [], hooks: [], mcp: [], submodules: [] };
  try { if (realpathSync(git(repo, ["rev-parse", "--show-toplevel"]).trimEnd()) !== realpathSync(repo)) throw new Error(); } catch { throw usage("--repo must be the top folder of a repository"); }
  // A stopped clone has no finished file list, so an empty answer would only look clean.
  const paths = new Set(git(repo, ["ls-files", "-z"]).split("\0").filter(Boolean));
  if (!git(repo, ["rev-parse", "--verify", "-q", "HEAD"], [0, 1]).trim() || stat(resolve(repo, git(repo, ["rev-parse", "--git-path", "index.lock"]).trimEnd())) || !paths.size) return refuse({ reason: "incomplete" });
  for (const path of paths) {
    const kind = LOADED.find(([, re]) => re.test(path))?.[0];
    if (kind) found[kind].push(path);
    if (/(^|\/)package\.json$/.test(path) && stat(join(repo, path))?.isFile()) {
      let scripts = {};
      try { scripts = JSON.parse(readFileSync(join(repo, path), "utf8")).scripts ?? {}; } catch { /* not a package file */ }
      if (["preinstall", "install", "postinstall", "prepare"].some((s) => Object.hasOwn(scripts, s))) found.hooks.push(path);
    }
  }
  const own = resolve(repo, git(repo, ["rev-parse", "--git-dir"]).trimEnd(), "hooks");
  if (stat(own)?.isDirectory()) for (const f of readdirSync(own)) if (!f.endsWith(".sample")) found.hooks.push(`.git/hooks/${f}`);
  for (const list of Object.values(found)) list.sort();
  return { ok: true, repo, found };
}

// --- the skill folder of OpenBot ------------------------------------------------------------

const FOLDERS = ["skills/bridge", "crew", "templates"];
const FILES = [["manifests/openbot/SKILL.md", "SKILL.md"], ["manifests/openbot/AGENTS.md", "manifests/openbot/AGENTS.md"],
  ...["bridge-check", "crew-models", "docs-check", "running", "setup", "tracks"].map((s) => [`install/${s}.mjs`, `install/${s}.mjs`])];
const NEEDED = [...FILES.map(([, to]) => to), "release.json", "skills/bridge/SKILL.md", "skills/bridge/flow.md", "skills/bridge/references/parallel.md", "skills/bridge/references/tracks.md", "crew/models.json", "crew/harnesses.json"];

/** Every file below a folder as "a/b", and every entry that is neither a file nor a folder. */
function tree(dir, rel = "", out = { files: [], links: [] }) {
  for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const path = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) tree(dir, path, out); else (e.isFile() ? out.files : out.links).push(path);
  }
  return out;
}
const folderHash = (dir, files) => sha256([...files].sort().map((f) => `${sha256(readFileSync(join(dir, f)))} ${f}\n`).join(""));

function pack(args) {
  const o = options(args, { plugin: V, out: V, commit: V });
  need(o, "plugin", "out");
  const from = realFolder(o.plugin, "--plugin"), out = resolve(o.out);
  if (!isAbsolute(o.out) || stat(out) || !stat(dirname(out))?.isDirectory()) throw usage("--out must be a new folder in a folder that exists");
  if (o.commit !== undefined && !matches(SHA, o.commit)) throw usage("--commit must be a full commit id");
  const { version } = readJson(join(from, "package.json"));
  if (!matches(VERSION, version)) throw usage("the plugin has no x.y.z version");
  const copies = [...FILES], problems = [];
  for (const f of FOLDERS) {
    if (!stat(join(from, f))?.isDirectory()) { problems.push({ reason: "missing", path: f }); continue; }
    const { files, links } = tree(join(from, f));
    copies.push(...files.map((x) => [`${f}/${x}`, `${f}/${x}`]));
    problems.push(...links.map((x) => ({ reason: "link", path: `${f}/${x}` })));
  }
  for (const [path] of FILES) if (!stat(join(from, path))?.isFile()) problems.push({ reason: "missing", path });
  if (problems.length) return refuse(...problems);
  try {
    mkdirSync(out);
    const put = (to, data) => { mkdirSync(dirname(join(out, to)), { recursive: true }); writeFileSync(join(out, to), data, { flag: "wx" }); chmodSync(join(out, to), 0o644); };
    for (const [path, to] of copies) put(to, readFileSync(join(from, path)));
    put("release.json", `${JSON.stringify({ version, commit: o.commit ?? null })}\n`);
    const result = verify(out);
    if (!result.ok) rmSync(out, { recursive: true });
    return result.ok ? { ...result, version, folder: out } : result;
  } catch (e) { rmSync(out, { recursive: true, force: true }); throw e; }
}

function verify(folder, expect) {
  const { files, links } = tree(folder), reasons = links.map((path) => ({ reason: "link", path }));
  if (links.length) return refuse(...reasons);
  for (const path of NEEDED) if (!files.includes(path)) reasons.push({ reason: "missing", path });
  for (const path of files) if (!NEEDED.includes(path) && !FOLDERS.some((f) => path.startsWith(`${f}/`))) reasons.push({ reason: "unexpected", path });
  const text = (f) => (files.includes(f) ? readFileSync(join(folder, f), "utf8") : ""), head = text("SKILL.md").match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? "";
  if (!/^name: allye-commander$/m.test(head)) reasons.push({ reason: "skill-name" });
  const about = head.match(/^description: (.+)$/m)?.[1] ?? "";
  if (!about || [...about].length > 500) reasons.push({ reason: "description" });
  if (!/^<!-- allye:start \S+ -->\n[\s\S]*\n<!-- allye:end -->\n$/.test(text("manifests/openbot/AGENTS.md"))) reasons.push({ reason: "markers" });
  const hash = folderHash(folder, files);
  if (expect && expect !== hash) reasons.push({ reason: "hash", hash });
  return reasons.length ? refuse(...reasons) : { ok: true, hash, files: files.length };
}
function verifyPackage(args) {
  const o = options(args, { folder: V, expect: V });
  need(o, "folder");
  if (o.expect !== undefined && !matches(HASH, o.expect)) throw usage("--expect must be a sha256");
  return verify(realFolder(o.folder, "--folder"), o.expect);
}

// --- before and after ------------------------------------------------------------------------

const LISTS = { agents: "commander", sections: "section", skills: "skill", connections: "connection" };
// Exactly these fields: small enough to copy without an error, and no place for instructions or a memory.
// A description is only ever kept as a hash; of a bot's, a tool may give no more than the first 300 characters.
const FIELDS = {
  agents: ["id", "name", "title", "provider", "model", "reasoningEffort", "access", "section", "skills", "description", "computerUse", "notifications", "routines", "mcpServers"], sections: ["id", "name", "parentId"],
  skills: ["id", "name", "version", "description"], connections: ["name", "url", "enabled"],
};
const INSTALLED = /^(\S{1,200})@([^\s@:]{1,40}):(on|off)$/; // <skill id>@<installed version>:<on|off>

function snapshot(args) {
  const o = options(args, { in: V });
  need(o, "in");
  const given = readJson(o.in);
  if (!isObject(given) || Object.keys(given).some((k) => !Object.hasOwn(LISTS, k))) throw usage(`--in holds only ${Object.keys(LISTS).join(", ")}`);
  const lists = {};
  for (const [name, items] of Object.entries(given)) {
    if (!Array.isArray(items)) throw usage(`${name} must be a list`);
    lists[name] = {};
    for (const x of items) {
      if (!fields(x, FIELDS[name])) throw usage(`${name}: each entry holds exactly ${FIELDS[name].join(", ")}`);
      if (name === "agents" && !(Array.isArray(x.skills) && x.skills.every((s) => matches(INSTALLED, s)))) throw usage('agents: skills is a list of "<skill id>@<installed version>:<on|off>"');
      for (const k of name === "agents" ? ["routines", "mcpServers"] : []) if (!Array.isArray(x[k]) || !x[k].every((s) => typeof s === "string" && s)) throw usage(`agents: ${k} is a list of ids or names`);
      if (Object.hasOwn(x, "description") && x.description !== null && typeof x.description !== "string") throw usage(`${name}: description is a text or null`);
      const own = name === "connections" ? x.name : x.id;
      if (typeof own !== "string" || !own) throw usage(`${name}: an entry has no id`);
      const id = matches(ITEM_ID, own) ? own : `name:${sha256(own)}`; // a name with spaces is kept as a hash
      if (Object.hasOwn(lists[name], id)) throw usage(`${name}: an id is there twice`);
      // The skills of a bot stay readable: `compare` must see which one is new.
      lists[name][id] = Object.fromEntries(FIELDS[name].map((k) => {
        if (k === "skills") return [k, [...x.skills].sort()];
        if (k === "mcpServers") return [k, x[k].map((s) => sha256(s)).sort()];
        const value = k === "routines" ? [...x.routines].sort() : k === "description" && name === "agents" ? x[k] && [...x[k]].slice(0, 300).join("") : x[k];
        return [k, sha256(JSON.stringify(value))];
      }));
    }
  }
  return { ok: true, snapshot: 1, lists, notListed: Object.keys(LISTS).filter((l) => !lists[l]) };
}

function compare(args) {
  const o = options(args, { before: V, after: V, record: V, "setup-bot": V });
  need(o, "before", "after", "record");
  const [a, b] = [o.before, o.after].map((f) => { const s = readJson(f); if (s?.snapshot !== 1 || !isObject(s.lists)) throw usage("--before and --after must be answers of snapshot"); return s.lists; });
  const { r, stop } = load(recordFile({ file: o.record }));
  if (stop) return stop;
  const added = [], changed = [], gone = [], notCompared = [], skill = r.items.find((i) => i.type === "skill")?.id;
  const others = (bot) => JSON.stringify(bot.skills.filter((s) => !skill || s.match(INSTALLED)?.[1] !== skill)); // all but the skill of this setup
  const server = r.items.find((i) => i.type === "connection" && i.id !== null)?.id;
  /** What this setup itself does to a bot: its skill on the setup bot, its connection on every bot. */
  const reason = (id, k, x, y) => {
    if (k === "skills" && id === o["setup-bot"] && others(x) === others(y)) return "the skill of the setup bot";
    if (k === "mcpServers" && server && JSON.stringify([...x[k], sha256(server)].sort()) === JSON.stringify(y[k])) return "the connection of this setup";
    return null;
  };
  for (const [list, type] of Object.entries(LISTS)) {
    if (!a[list] || !b[list]) { notCompared.push(list); continue; }
    const at = (id) => ({ list, id, inRecord: r.items.some((i) => i.type === type && i.id === id) });
    for (const id of new Set([...Object.keys(a[list]), ...Object.keys(b[list])])) {
      const x = a[list][id], y = b[list][id];
      if (!x) { added.push(at(id)); continue; }
      if (!y) { gone.push(at(id)); continue; }
      const differ = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
      const { inRecord } = at(id), why = list === "agents" ? differ.map((k) => reason(id, k, x, y)) : [null];
      if (differ.length) changed.push({ list, id, fields: differ, inRecord, ...(why.every(Boolean) && { expected: why.join(", ") }) });
    }
  }
  const foreign = [...added, ...changed, ...gone].filter((x) => !x.inRecord && !x.expected).length;
  return { ok: !foreign && !notCompared.length, foreign, added, changed, gone, notCompared };
}

cli(import.meta.url, { record, next, match, address, inspect, package: pack, "verify-package": verifyPackage, snapshot, compare });
