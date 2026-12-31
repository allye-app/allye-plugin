#!/usr/bin/env node
// setup-look: what the guided setup (docs/setup-tools.md) finds of Allye in one tool, without a value of anybody else.
// It changes nothing and opens no connection itself; it runs only the tool's own version and list commands.
// Settings files can hold keys: nothing of them is printed but the fixed words, host names and versions below.
//
//   tool    <tool> --release <x.y.z> [--commit <sha>]    the tool, its Allye plugin and every connection named allye that counts here
//   folder  <tool> --path <code folder>                  only the connections named allye that this folder brings
//   <tool>: claude-code, codex, opencode, pi, omp
//   For codex and opencode, `tool` also says whether this runs inside OpenBot and whether Live can be offered. Neither stops the setup.
//
// One JSON object on stdout. Exit: 0 go on, 1 stop and show it, 2 wrong call.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { cli, matches, need, options, SHA, stat, usage } from "./running.mjs";

const ADDRESS = "https://mcp.allye.app/mcp", V = "value";
const TOOLS = ["claude-code", "codex", "opencode", "pi", "omp"];
const RELEASE = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const HOME = homedir(), env = process.env;
const isObject = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const own = (x, k) => (isObject(x) && Object.hasOwn(x, k) ? x[k] : undefined);
const list = (x) => (Array.isArray(x) ? x : []);

// OpenCode puts {env:…} and {file:…} into the text before it reads it: in a name, one can hide what the name is.
const PLACE = /\{(?:env|file):/i;
const hidden = (x) => typeof x === "object" && x !== null && Object.entries(x).some(([k, v]) => PLACE.test(k) || hidden(v));
/** undefined: not there. null: there, but not to be read. `openCode`: with comments, a last comma and placeholders. */
function json(file, openCode) {
  if (!stat(file)) return undefined;
  try {
    let text = readFileSync(file, "utf8");
    if (openCode && /\{(?:env|file):[^}]*["\r\n]/i.test(text)) return null;
    // A placeholder in a comment can end that comment before OpenCode reads the rest.
    if (openCode && [...text.matchAll(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g)].some(([m]) => m[0] === "/" && PLACE.test(m))) return null;
    if (openCode) for (const re of [/("(?:\\.|[^"\\])*")|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, /("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g]) text = text.replace(re, (_, string) => string ?? "");
    const j = JSON.parse(text);
    return openCode && hidden(j) ? null : j;
  } catch { return null; }
}
function run(command, ...args) {
  const r = spawnSync(command, args, { encoding: "utf8", timeout: 60_000, maxBuffer: 32 << 20, stdio: ["ignore", "pipe", "ignore"] });
  return r.error?.code === "ENOENT" ? { missing: true } : { out: r.status === 0 ? r.stdout : null };
}
function runJson(...call) {
  const r = run(...call);
  if (r.missing) return undefined;
  try { return JSON.parse(r.out); } catch { return null; }
}

// --- connections -----------------------------------------------------------------------

// Fields that name no other server and no way to sign in. Any other field stops the setup; only known names are printed.
const HARMLESS = ["type", "url", "enabled", "transport", "description", "timeout", "exposure", "toolExposure"];
// OpenCode: exactly what its install guide leaves as it is, under the key of version 1 and under the one of version 2.
const OPENCODE = { "mcp.allye": ["type", "url", "enabled"], "mcp.servers.allye": ["type", "url", "disabled"] };
const KNOWN = ["headers", "http_headers", "env_http_headers", "http_headers_helper", "bearer_token_env_var", "headersHelper", "auth", "oauth", "command", "args", "env", "cwd", "enabled", "disabled"];
const REMOTE = [undefined, "http", "remote", "streamable_http", "streamable-http"];

const UNREADABLE = Symbol("a settings file that cannot be read"), TWICE = Symbol("an old and a new key in one file");
/** Is this entry exactly the connection to Allye? The reasons hold no value of the entry but the host. */
function judge(tool, c, key) {
  if (c === TWICE) return ["allye stands under mcp.allye and under mcp.servers.allye, and only one may stay: the install guide asks which"];
  if (c === UNREADABLE) return ["the settings cannot be read, so it is not known whether they hold an allye"];
  if (!isObject(c)) return ["the entry allye cannot be read"];
  const why = [];
  if (c.url !== ADDRESS) {
    let host = "no web address";
    try { host = new URL(c.url).hostname || host; } catch { /* not an address */ }
    why.push(`another address, at ${/^[a-z0-9.-]{1,100}$/.test(host) || host === "no web address" ? host : "an unusual host"}`);
  }
  if (!(key ? ["remote"] : REMOTE).includes(c.type) || !REMOTE.includes(c.transport)) why.push("another kind of connection");
  if (Object.hasOwn(c, "enabled") && c.enabled !== true && key !== "mcp.servers.allye") why.push("switched off");
  if (key === "mcp.servers.allye" && Object.hasOwn(c, "disabled") && c.disabled !== false) why.push("switched off");
  const signedIn = tool === "omp" && isObject(c.auth) && c.auth.type === "oauth" && Object.keys(c.auth).every((k) => ["type", "credentialId"].includes(k)); // what OMP itself writes after a sign-in
  const extra = Object.keys(c).filter((k) => !(OPENCODE[key] ?? HARMLESS).includes(k) && !(k === "auth" && signedIn));
  if (extra.length) why.push(`other settings: ${[...new Set(extra.map((k) => (KNOWN.includes(k) ? k : "one more")))].join(", ")}`);
  return why;
}

/** The folder and all above it: the tools differ in how far up they look for project settings, so look everywhere. */
function above(folder) {
  const dirs = [resolve(folder)];
  while (dirname(dirs[0]) !== dirs[0]) dirs.unshift(dirname(dirs[0]));
  return dirs.reverse();
}
const claudeFile = () => join(env.CLAUDE_CONFIG_DIR || HOME, ".claude.json");
const openCodeDir = () => join(isAbsolute(env.XDG_CONFIG_HOME ?? "") ? env.XDG_CONFIG_HOME : join(HOME, ".config"), "opencode");
const piDir = () => env.PI_CODING_AGENT_DIR || join(HOME, ".pi/agent");

/** Has the user's Codex entry fixed sign-in data? Its list does not say. Not in the usual form: any such word counts. */
function codexSignIn() {
  const file = join(HOME, ".codex/config.toml");
  if (!stat(file)) return false;
  let text;
  try { text = readFileSync(file, "utf8"); } catch { return true; }
  let inside = false, usual = false, found = false;
  for (const line of text.split(/\r?\n/)) {
    const table = /^\s*\[([^[\]]+)\]\s*(#.*)?$/.exec(line)?.[1].replace(/[\s"']/g, "");
    if (table !== undefined) { inside = /^mcp_servers\.allye(\.|$)/.test(table); usual ||= inside; found ||= inside && /^mcp_servers\.allye\.oauth/.test(table); }
    else if (inside && /^\s*["']?oauth/.test(line)) found = true;
  }
  return found || (!usual && /oauth|client_id|client_secret/i.test(text));
}

/** Every entry named allye that the tool would read here, as [where, entry], for OpenCode with its key. */
function entries(tool, folder, withUser) {
  const found = [], dirs = above(folder);
  const add = (where, file, pick) => {
    const j = json(file, tool === "opencode");
    if (j === undefined) return;
    if (!isObject(j)) { found.push([where, UNREADABLE]); return; }
    for (const [c, key] of pick(j)) if (c !== undefined) found.push([where, c, key]);
  };
  const servers = (j) => [[own(own(j, "mcpServers"), "allye")]];
  const openCode = (j) => {
    // With a type of its own, `servers` is the name of a server.
    const m = own(j, "mcp"), s = own(m, "servers"), one = own(m, "allye"), two = ["local", "remote"].includes(own(s, "type")) ? undefined : own(s, "allye");
    return [[one, "mcp.allye"], [two, "mcp.servers.allye"], [one !== undefined && two !== undefined ? TWICE : undefined]];
  };
  if (tool === "claude-code") {
    add("local settings of a folder", claudeFile(), (j) => dirs.flatMap((d) => servers(own(own(j, "projects"), d))));
    for (const d of dirs) add("project file .mcp.json", join(d, ".mcp.json"), servers);
    if (withUser) add("your settings", claudeFile(), servers);
  }
  if (tool === "opencode") {
    for (const d of dirs) for (const f of ["opencode.json", "opencode.jsonc", ".opencode/opencode.json", ".opencode/opencode.jsonc"]) if (join(d, f) !== join(openCodeDir(), f)) add(d === HOME && f.startsWith(".") ? `your ${f}` : `project file ${f}`, join(d, f), openCode);
    if (withUser) for (const f of ["opencode.json", "opencode.jsonc"]) add(`your ${f}`, join(openCodeDir(), f), openCode);
    if (withUser) for (const f of ["opencode.json", "opencode.jsonc"]) if (!dirs.includes(HOME)) add(`your .opencode/${f}`, join(HOME, ".opencode", f), openCode);
    if (withUser && (env.OPENCODE_CONFIG_CONTENT || env.OPENCODE_CONFIG_DIR)) found.push(["OPENCODE_CONFIG_CONTENT or OPENCODE_CONFIG_DIR", UNREADABLE]);
    if (withUser && env.OPENCODE_CONFIG) add("the file in OPENCODE_CONFIG", resolve(env.OPENCODE_CONFIG), openCode);
  }
  if (tool === "pi" || tool === "omp") {
    for (const d of dirs) for (const f of tool === "pi" ? [".pi/mcp.json"] : [".omp/mcp.json", ".mcp.json"]) add(`project file ${f}`, join(d, f), servers);
    if (withUser) add("your settings", tool === "pi" ? join(piDir(), "mcp.json") : join(HOME, ".omp/agent/mcp.json"), servers);
  }
  if (tool === "codex") {
    for (const d of dirs) {
      const file = join(d, ".codex/config.toml");
      if (d === HOME || !stat(file)) continue;
      let text = null;
      try { text = readFileSync(file, "utf8"); } catch { /* cannot be read */ }
      // Not read as TOML: the name anywhere beside servers, or an escaped letter that could hide it, is enough to stop.
      if (text === null || /\\u/i.test(text) || (/mcp_servers/.test(text) && /allye/i.test(text))) found.push(["project file .codex/config.toml", UNREADABLE]);
    }
    if (withUser) {
      const all = runJson("codex", "mcp", "list", "--json");
      if (!Array.isArray(all)) found.push(["your settings", UNREADABLE]);
      else for (const x of all.filter((s) => own(s, "name") === "allye")) {
        const t = Object.fromEntries(Object.entries(own(x, "transport") ?? {}).filter(([, v]) => v !== null)); // Codex lists unused fields as null
        found.push(["your settings", { ...t, enabled: x.enabled, ...(codexSignIn() && { oauth: true }) }]);
      }
    }
  }
  return found;
}
/** `one`: OpenCode 1 runs here, which does not read the keys of version 2. */
function connection(tool, folder, withUser, one) {
  const unread = (key) => (one && key === "mcp.servers.allye" ? ["under mcp.servers, which OpenCode 1 does not read"] : []);
  const all = entries(tool, folder, withUser).map(([where, c, key]) => ({ where, why: [...judge(tool, c, key), ...unread(key)] })), wrong = all.filter((e) => e.why.length);
  if (wrong.length) return { state: "stop", wrong };
  // Asked for the whole tool, an entry that only this folder brings is not enough: the next folder has none.
  return { state: all.some((e) => !withUser || !/^(project file|local settings)/.test(e.where)) ? "ready" : "missing", ...(all.length && { where: [...new Set(all.map((e) => e.where))] }) };
}

// --- plugin ------------------------------------------------------------------------------

const byVersion = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
const stop = (why) => ({ state: "stop", why });
function against(release, version) {
  if (!matches(RELEASE, version)) return stop("an Allye plugin without a plain version, or from another source");
  const d = byVersion(version, release);
  return { state: d < 0 ? "older" : d > 0 ? "newer" : "current", version };
}
// Until 4.2.0 the npm packages had other names, and the repository another address. Allye publishes nothing there any more, so what stands
// there is never current or newer (ALY-369).
const PI = "@allye/pi", NEW_OPENCODE = "@allye/opencode", OLD_PI = "allye-pi", OLD_OPENCODE = "allye-opencode", OLD_LAST = "4.2.0";
const replaced = (old, version, source) => (matches(RELEASE, version) && byVersion(version, OLD_LAST) <= 0 ? { state: "older", version, old, ...(source && { source }) } : stop(`the old package ${old}, above ${OLD_LAST} or without a version, is not from Allye`));
/** Exact names only; undefined for every other text, which is never shown. */
const piSource = (s) => { const m = s.match(/^(?:npm:(@allye\/pi|allye-pi)(?:@(.+))?|git:github\.com\/((?:devshire-inc|allye-app)\/allye-plugin)(?:@v(.+))?)$/); return m ? { name: m[1] ?? m[3], version: m[2] ?? m[4] } : {}; };
const openCodeSource = (s) => { const m = s.match(/^(@allye\/opencode|allye-opencode)(?:@(.+))?$/); return m ? { name: m[1], version: m[2] } : {}; };
const several = (names) => stop(`more than one Allye package: ${names.map((n) => n ?? "another source").join(" and ")}`);
const files = (dir, rel = "") => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`])).sort();
const print = (dir) => { const h = createHash("sha256"); for (const f of files(dir)) h.update(`${f}\0`).update(readFileSync(join(dir, f))).update("\0"); return h.digest("hex"); };

const PLUGIN = {
  "claude-code"({ release, commit }) {
    const file = json(join(env.CLAUDE_CONFIG_DIR || join(HOME, ".claude"), "plugins/installed_plugins.json")), plugins = own(file, "plugins") ?? {};
    const installed = list(own(plugins, "allye@allye-marketplace"));
    const listed = runJson("claude", "plugin", "list", "--json");
    // A desktop app without the command: its file of installed plugins.
    const all = listed === undefined && file !== null ? Object.entries(plugins).flatMap(([id, at]) => list(at).map((p) => ({ id, version: own(p, "version"), enabled: true }))) : listed;
    if (!Array.isArray(all)) return stop("the list of plugins cannot be read");
    const mine = all.filter((p) => /^allye@/.test(own(p, "id") ?? ""));
    if (mine.some((p) => p.id !== "allye@allye-marketplace")) return stop("a plugin named allye from another marketplace");
    const markets = listed === undefined ? [] : runJson("claude", "plugin", "marketplace", "list", "--json");
    if (!Array.isArray(markets)) return stop("the list of marketplaces cannot be read");
    const market = markets.find((m) => own(m, "name") === "allye-marketplace");
    if (market && !(market.source === "github" && market.repo === "devshire-inc/allye-plugin")) return stop("a marketplace named allye-marketplace from another source");
    if (!mine.length) return { state: "missing" };
    if (mine.some((p) => p.enabled !== true)) return stop("the Allye plugin is switched off");
    const versions = mine.map((p) => against(release, p.version)), first = versions.find((v) => v.state !== "current") ?? versions[0];
    if (first.state !== "current") return first;
    const same = !!commit && installed.length > 0 && installed.every((p) => own(p, "gitCommitSha") === commit);
    return { ...first, commit: same ? "same as the release" : "not verified" };
  },
  codex() {
    if (env.CODEX_HOME && resolve(env.CODEX_HOME) !== join(HOME, ".codex")) return stop("CODEX_HOME names another folder than ~/.codex, which the install guide does not support");
    const skill = join(HOME, ".codex/skills/bridge"), notes = join(HOME, ".codex/AGENTS.md"), release = join(import.meta.dirname, "../skills/bridge");
    let text = "";
    try { if (stat(notes)) text = readFileSync(notes, "utf8"); } catch { return stop("~/.codex/AGENTS.md cannot be read"); }
    const count = (line) => text.split(/\r?\n/).filter((l) => l === line).length, begin = count("<!-- allye:begin -->"), end = count("<!-- allye:end -->");
    if (begin !== end || begin > 1) return stop("the Allye marks in ~/.codex/AGENTS.md are not one pair");
    if (!stat(skill)) return { state: begin ? "older" : "missing" };
    let theirs = !stat(skill).isDirectory();
    try { theirs ||= !/^name: bridge$/m.test(readFileSync(join(skill, "SKILL.md"), "utf8")); } catch { theirs = true; }
    if (theirs) return stop("~/.codex/skills/bridge is not Allye's");
    return { state: begin && print(skill) === print(release) ? "current" : "older" };
  },
  opencode({ release }, one) {
    const specs = [], keys = new Set();
    for (const f of ["opencode.json", "opencode.jsonc"]) {
      const j = json(join(openCodeDir(), f), true);
      if (j === undefined) continue;
      if (!isObject(j)) return stop(`${f} cannot be read`);
      for (const key of ["plugin", "plugins"]) {
        const mine = list(own(j, key)).map((p) => (Array.isArray(p) ? p[0] : own(p, "package") ?? p)).filter((s) => typeof s === "string" && /(^|[/:@])allye[\w.-]*-(opencode|plugin)|@allye[\w.-]*\/(opencode|plugin)/.test(s));
        specs.push(...mine);
        if (mine.length) keys.add(key);
      }
    }
    if (!specs.length) return { state: "missing" };
    if (keys.size > 1) return stop("an Allye plugin entry under plugin and under plugins, and only one may stay: the install guide asks which");
    if (specs.length > 1) return several(specs.map((s) => openCodeSource(s).name));
    if (one && keys.has("plugins")) return stop("the Allye plugin stands under plugins, which OpenCode 1 does not read");
    const { name, version } = openCodeSource(specs[0]);
    if (name === OLD_OPENCODE) return replaced(name, version);
    return specs[0] === NEW_OPENCODE ? { state: "older" } : against(release, version);
  },
  pi({ release }) {
    const j = json(join(piDir(), "settings.json"));
    if (j === undefined) return { state: "missing" };
    if (!isObject(j)) return stop("the settings of Pi cannot be read");
    const specs = list(j.packages).map((p) => own(p, "source") ?? p).filter((s) => typeof s === "string" && /allye[\w.-]*-(pi|plugin)|@allye[\w.-]*\/(pi|plugin)/.test(s));
    if (!specs.length) return { state: "missing" };
    if (specs.length > 1) return several(specs.map((s) => piSource(s).name));
    if (specs[0] === `npm:${PI}`) return { state: "older", source: specs[0] };
    const { name, version } = piSource(specs[0]);
    if (name === OLD_PI || name === "allye-app/allye-plugin") return replaced(name, version, specs[0]);
    return matches(RELEASE, version) ? { ...against(release, version), source: specs[0] } : stop("an Allye package from another source");
  },
  omp({ release }) {
    const j = runJson("omp", "plugin", "list", "--json");
    if (!isObject(j) || !Array.isArray(j.npm)) return stop("the list of plugins cannot be read");
    const mine = [...j.npm, ...list(j.marketplace)].filter((p) => /allye[\w.-]*-(pi|plugin)|@allye[\w.-]*\/(pi|plugin)/.test(`${own(p, "name") ?? ""} ${own(p, "id") ?? ""}`));
    if (!mine.length) return { state: "missing" };
    const names = mine.map((p) => [PI, OLD_PI].find((n) => n === own(p, "name")));
    if (mine.length > 1) return several(names);
    if (!names[0]) return stop("an Allye plugin from another source");
    const found = names[0] === OLD_PI ? replaced(OLD_PI, mine[0].version) : against(release, mine[0].version);
    return mine[0].enabled === false && found.state !== "stop" ? stop("the Allye plugin is switched off") : found;
  },
};

// --- the tool itself -----------------------------------------------------------------------

/** The versions of OpenCode that Allye 4 runs in, as the table in docs/install-opencode.md. */
function openCodeVersion(text) {
  const v = text?.match(/(?:^|[^\d.])(\d{1,6})\.(\d{1,6})\.(\d{1,6})/);
  if (!v) return { state: "unknown" };
  const at = v.slice(1).map(Number).join("."), before = (x) => byVersion(at, x) < 0;
  if (+v[1] >= 2 && before("2.6.7")) return { state: "stop", version: at, why: "Allye needs OpenCode 2.6.7 or newer: update OpenCode first" };
  if (before("1.18.29")) return { state: "stop", version: at, why: "Allye needs OpenCode 1.18.29 or newer: update OpenCode first. An Allye that is already installed keeps working" };
  return { state: "ok", version: at };
}
const COMMAND = { "claude-code": "claude" };
const askVersion = (tool) => run(COMMAND[tool] ?? tool, "--version");
function version(tool, r) {
  const v = r.out?.match(/(?:^|[^\d.])(\d+)\.(\d+)(?:\.\d+)?/);
  if (r.missing) return tool === "claude-code" ? { state: "no-command" } : { state: "stop", why: `the command ${tool} is not found here` };
  if (tool === "opencode") return openCodeVersion(r.out);
  if (!v) return { state: "unknown" };
  const [major, minor] = [+v[1], +v[2]], at = `${major}.${minor}`;
  if (tool === "pi" && major === 0 && minor < 99) return { state: "stop", version: at, why: "this setup needs Pi 0.99 or newer" };
  return { state: "ok", version: at };
}

// --- Live in Codex (ALY-354) -----------------------------------------------------------------

const LIVE_SINCE = "0.180.0", SOURCE = /^\s*source\s*=\s*(["'])https:\/\/github\.com\/devshire-inc\/allye-plugin\.git\1\s*(#.*)?$/;
/** The lines of one table of the user's Codex settings, undefined without it, null when the file cannot be read. */
function codexTable(name) {
  const file = join(HOME, ".codex/config.toml");
  if (!stat(file)) return undefined;
  let text, inside = false, lines;
  try { text = readFileSync(file, "utf8"); } catch { return null; }
  for (const line of text.split(/\r?\n/)) {
    const table = /^\s*\[([^[\]]+)\]\s*(#.*)?$/.exec(line)?.[1].replace(/[\s"']/g, "");
    if (table !== undefined) { inside = table === name; if (inside) lines ??= []; } else if (inside) lines.push(line);
  }
  return lines;
}
/** A plugin of the marketplace allye-marketplace as Codex keeps it: a folder per version, and a table in the settings. */
function codexPlugin(name) {
  const dir = join(HOME, ".codex/plugins/cache/allye-marketplace", name), table = codexTable(`plugins.${name}@allye-marketplace`);
  let versions = [];
  try { if (stat(dir)) versions = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { /* seen as there, below */ }
  return { there: !!stat(dir) || !!table, version: versions.length === 1 && matches(RELEASE, versions[0]) ? versions[0] : undefined, off: !!table?.some((l) => /^\s*enabled\s*=\s*false\b/.test(l)) };
}
/** missing: it can be offered. installed. no: it is not offered, and why. */
function codexLive(answer, openbot) {
  const no = (why) => ({ state: "no", why }), v = answer.out?.match(/(?:^|[^\d.])(\d{1,6}\.\d{1,6}\.\d{1,6})(-)?/);
  if (openbot) return no("not available for Codex inside OpenBot");
  if (!v) return no("the version of Codex cannot be read");
  const at = byVersion(v[1].split(".").map(Number).join("."), LIVE_SINCE);
  if (at < 0 || (at === 0 && v[2])) return no(`Live needs Codex ${LIVE_SINCE} or newer`);
  if (codexTable("") === null) return no("the settings of Codex cannot be read");
  if (codexPlugin("allye").there) return no("the plugin allye@allye-marketplace, which is made for Claude Code, is installed in Codex: the user removes it first");
  const market = codexTable("marketplaces.allye-marketplace"), live = codexPlugin("allye-live");
  if (market && !market.some((l) => SOURCE.test(l))) return no("a marketplace named allye-marketplace from another source");
  if (live.off) return no("the plugin allye-live is switched off in Codex");
  return live.there ? { state: "installed", ...(live.version && { version: live.version }) } : { state: "missing" };
}

// --- Live in OpenCode 2 (ALY-356) --------------------------------------------------------------

/** available: it can be offered, for it is part of the Allye plugin. no: it is not offered, and why. */
function openCodeLive(at, openbot) {
  const no = (why) => ({ state: "no", why });
  if (openbot) return no("not available for OpenCode inside OpenBot");
  if (!at.version) return no("the version of OpenCode cannot be read");
  if (/^[01]\./.test(at.version)) return no("Live needs OpenCode 2");
  return at.state === "ok" ? { state: "available" } : no("Live needs OpenCode 2.6.7 or newer");
}

function toolName(args) {
  if (!TOOLS.includes(args[0])) throw usage(`the tool is one of ${TOOLS.join(", ")}`);
  return [args[0], args.slice(1)];
}
function look(args) {
  const [name, rest] = toolName(args), o = options(rest, { release: V, commit: V });
  need(o, "release");
  if (!matches(RELEASE, o.release) || (o.commit !== undefined && !matches(SHA, o.commit))) throw usage("--release needs x.y.z and --commit a full commit id");
  const answer = askVersion(name), at = version(name, answer), one = name === "opencode" && /^[01]\./.test(at.version ?? "");
  const found = { tool: at, plugin: PLUGIN[name](o, one), connection: connection(name, process.cwd(), true, one) };
  const byHand = "there is an opencode.jsonc, which this setup cannot change: the user adds the lines by hand";
  if (name === "opencode" && stat(join(openCodeDir(), "opencode.jsonc"))) {
    if (["missing", "older"].includes(found.plugin.state)) found.plugin = stop(byHand);
    if (found.connection.state === "missing") found.connection = { state: "stop", wrong: [{ where: "your opencode.jsonc", why: [byHand] }] };
  }
  if (name === "claude-code" && found.connection.state === "missing" && !["missing", "stop"].includes(found.plugin.state)) found.connection = { state: "ready", where: ["the plugin, as plugin:allye:allye"] };
  const ok = Object.values(found).every((x) => x.state !== "stop");
  if (name !== "codex" && name !== "opencode") return { ok, ...found };
  const openbot = Object.hasOwn(env, "OPENBOT_AGENT_PROCESS"); // only whether it is set, never its value
  return { ok, ...found, openbot: openbot ? "yes" : "no", live: name === "codex" ? codexLive(answer, openbot) : openCodeLive(at, openbot) };
}
function folder(args) {
  const [name, rest] = toolName(args), o = options(rest, { path: V });
  need(o, "path");
  if (!isAbsolute(o.path) || !stat(o.path)?.isDirectory()) throw usage("--path must be the full path of a real folder");
  const c = connection(name, realpathSync(o.path), false);
  return { ok: c.state !== "stop", connection: c };
}

cli(import.meta.url, { tool: look, folder });
