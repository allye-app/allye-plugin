#!/usr/bin/env node
// bridge-check: the check script of the lean Bridge flow. It proves scope and execution without an AI.
// No dependencies, no network. It is not a sandbox: commands run with the user's rights.
//
//   run     --plan <file> [--receipt <file>] [--previous <receipt> --previous-sha <sha256>]   check the paths, run the commands
//   confirm --receipt <file> --sha <sha256> --repo <dir> [--commit <rev>]   the commit holds the checked tree
//   reuse   --plan <file> --receipt <file> --sha <sha256>               is a passed receipt still valid?
//   since   --repo <dir> --from <commit> --started <time>              which reviews a later change needs
//   scan    --repo <dir> --base <commit>  |  scan <file>...             secrets and hidden text
//   hash    --plugin | --mission <dir> [--except-docs]   [--expect <sha256>]
//
// Exit: 0 passed or equal, 1 blocked, different or findings, 2 usage error, 3 waits for CI (never "passed").
// plan: { repo, base, started, allowed: [globs], forbidden?: [globs], pluginHash?,
//         commands: [{ run, cwd?, tests?: true, ciOnly?: true, timeoutSec? }] }
// The coordinator writes the plan and runs this script. The author of the change never does.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const KEEP = 200_000; // characters of command output kept
const usage = (m) => Object.assign(new Error(m), { usage: true });
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const show = (s) => (/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/.test(s) ? JSON.stringify(s) : s); // no forged output lines
const within = (path, root) => path === root || path.startsWith(root + sep);

// --- git -------------------------------------------------------------------

// User settings that would change output this script parses.
const PLAIN = ["core.quotepath=off", "core.fsmonitor=false", "core.untrackedCache=false", "color.ui=false", "color.diff=false", "color.grep=false",
  "diff.noprefix=false", "diff.mnemonicPrefix=false", "diff.interHunkContext=0", "diff.relative=false", "grep.lineNumber=false", "grep.column=false", "grep.fullName=false"];

function git(repo, args, { input, env, ok = [0] } = {}) {
  const clean = { ...process.env, GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_LITERAL_PATHSPECS: "1" };
  for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY"]) delete clean[k];
  const r = spawnSync("git", ["-C", repo, ...PLAIN.flatMap((c) => ["-c", c]), ...args], { maxBuffer: 1 << 29, input, env: { ...clean, ...env } });
  if (!ok.includes(r.status)) throw usage(`git ${args[0]} failed: ${r.stderr?.toString().trim().split("\n")[0]}`);
  return r.stdout;
}
const line = (repo, ...args) => git(repo, args).toString().trim();
const list = (buf) => buf.toString().split("\0").filter(Boolean);
const commitOf = (repo, rev) => {
  if (typeof rev !== "string" || !rev || rev.startsWith("-")) throw usage(`not a commit: ${rev}`);
  return line(repo, "rev-parse", "--verify", `${rev}^{commit}`);
};
const isAncestor = (repo, a, b) => git(repo, ["merge-base", a, b], { ok: [0, 1] }).toString().trim() === a; // a is a full id
const blob = (repo, id) => (/^0+$/.test(id) ? Buffer.alloc(0) : git(repo, ["cat-file", "blob", id]));
/** Many blobs with one git process. An id that is no blob is left out. */
function blobs(repo, ids) {
  const found = new Map(), wanted = [...new Set(ids)];
  if (!wanted.length) return found;
  const out = git(repo, ["cat-file", "--batch"], { input: `${wanted.join("\n")}\n` });
  for (let at = 0; at < out.length;) {
    const end = out.indexOf(10, at), [id, type, size] = out.toString("utf8", at, end).split(" ");
    at = end + 1;
    if (size === undefined) continue; // "<id> missing"
    if (type === "blob") found.set(id, out.subarray(at, at + Number(size)));
    at += Number(size) + 1;
  }
  return found;
}

/** The top folder of the repository. The script itself must not come from a checkout under review (AC-28). */
function open(dir) {
  if (typeof dir !== "string") throw usage("a repository folder is needed");
  const repo = realpathSync(dir);
  if (realpathSync(line(repo, "rev-parse", "--show-toplevel")) !== repo) throw usage("repo must be the top folder of the repository");
  const self = realpathSync(fileURLToPath(import.meta.url));
  const checkouts = list(git(repo, ["worktree", "list", "--porcelain", "-z"])).filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9));
  for (const c of [repo, ...checkouts]) if (existsSync(c) && within(self, realpathSync(c))) throw usage(`blocked: the check script is inside the repository under review (${c}); use a fixed plugin copy outside it`);
  return repo;
}

/** The git tree of the working folder (tracked and untracked, not ignored), as a commit of everything would record it. */
function worktreeTree(repo) {
  if (git(repo, ["config", "--bool", "core.sparseCheckout"], { ok: [0, 1] }).toString().trim() === "true") throw usage("blocked: sparse checkouts cannot be checked");
  const dir = mkdtempSync(join(tmpdir(), "bridge-index-"));
  const env = { GIT_INDEX_FILE: join(dir, "index") };
  try {
    git(repo, ["read-tree", "HEAD"], { env }); // a fresh index: flags such as assume-unchanged cannot hide a file
    try { git(repo, ["add", "-A"], { env }); } catch (e) {
      const nested = e.message.match(/'(.+?)\/?' does not have a commit/)?.[1];
      throw nested ? usage(`blocked: a repository with no commit is inside the repository: ${show(nested)}`) : e;
    }
    const forced = list(git(repo, ["diff", "--cached", "--name-only", "-z", "--no-renames", "--diff-filter=A", "HEAD"])).filter((p) => existsSync(join(repo, p)));
    if (forced.length) git(repo, ["add", "-f", "--pathspec-from-file=-", "--pathspec-file-nul"], { env, input: forced.join("\0") });
    git(repo, ["reset", "-q", "HEAD", "--", ".allye/missions", ".allye/armorer.json"], { env }); // local mission state
    return git(repo, ["write-tree"], { env }).toString().trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const point = (repo) => ({ head: line(repo, "rev-parse", "HEAD"), tree: worktreeTree(repo) });

/** Changed files between a commit and a tree. A rename is a removal plus an addition. */
function changes(repo, base, tree) {
  const out = list(git(repo, ["diff-tree", "-r", "-z", "--no-renames", "--ignore-submodules=none", base, tree]));
  const result = [];
  for (let i = 0; i < out.length; i += 2) {
    const [oldMode, mode, oldId, id, status] = out[i].slice(1).split(" ");
    result.push({ path: out[i + 1], status, oldMode, mode, oldId, id });
  }
  return result;
}

/** Submodules and nested repositories whose files are not what their HEAD holds: no tree of this repository has them. */
function dirtyModules(repo, tree) {
  return list(git(repo, ["ls-tree", "-r", "-z", tree])).filter((e) => e.startsWith("160000 ")).map((e) => e.slice(e.indexOf("\t") + 1)).filter((p) => {
    const sub = join(repo, p);
    if (!existsSync(join(sub, ".git"))) return existsSync(sub) && readdirSync(sub).length > 0;
    const now = worktreeTree(sub); // a fresh index sees what "git status" can be told to hide
    return now !== line(sub, "rev-parse", "HEAD^{tree}") || dirtyModules(sub, now).length > 0;
  });
}
const declaredModules = (repo) => new Set(list(git(repo, ["config", "-z", "-f", ".gitmodules", "--get-regexp", "\\.path$"], { ok: [0, 1] })).map((e) => e.split("\n")[1]));

/** True when the file was created or modified since the time. ctime counts, because mtime can be set back. */
function touched(repo, path, from) {
  const s = lstatSync(join(repo, path), { throwIfNoEntry: false });
  return !!s && Math.max(s.mtimeMs, s.ctimeMs) >= from - 1000;
}
function startTime(started) {
  const from = Date.parse(started);
  if (Number.isNaN(from)) throw usage("the mission start time (started) is missing or not a date");
  return from;
}

// Git LFS as "git lfs install" writes it. Any other clean filter can commit something that was never tested.
const LFS = { clean: "git-lfs clean -- %f", process: "git-lfs filter-process" };
/** Changed or touched files that an active filter rewrites. */
function filtered(repo, changed, started) {
  const from = startTime(started), active = new Set();
  for (const entry of list(git(repo, ["config", "-z", "--get-regexp", "^filter\\..*\\.(clean|process)$"], { ok: [0, 1] }))) {
    const [key, ...rest] = entry.split("\n"), value = rest.join("\n"), dot = key.lastIndexOf("."), name = key.slice(7, dot);
    if (value && !(name === "lfs" && value === LFS[key.slice(dot + 1)])) active.add(name);
  }
  if (!active.size) return [];
  const paths = new Set([...changed, ...list(git(repo, ["ls-files", "-z", "-c", "-o", "--exclude-standard"])).filter((p) => touched(repo, p, from))]);
  const out = git(repo, ["check-attr", "-z", "--stdin", "filter"], { input: [...paths].map((p) => `${p}\0`).join("") }).toString().split("\0");
  const found = [];
  for (let i = 0; i + 2 < out.length; i += 3) if (active.has(out[i + 2])) found.push(out[i]);
  return found;
}

const DEPENDENCIES = /(^|\/)(node_modules|vendor|\.venv|venv|__pycache__)\//;
/** Ignored files created or modified since the mission started. */
function ignoredSince(repo, started) {
  const from = startTime(started);
  return list(git(repo, ["ls-files", "-z", "--others", "--ignored", "--exclude-standard"])).filter((p) => {
    if (DEPENDENCIES.test(p) || p === ".allye/armorer.json" || p.startsWith(".allye/missions/")) return false;
    return p.endsWith("/") || touched(repo, p, from); // "dir/" is a repository: its files cannot be listed
  }).sort();
}

// --- what kind of change ---------------------------------------------------

export function glob(pattern) {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    if (pattern.startsWith("**/", i)) { re += "(?:.*/)?"; i += 2; }
    else if (pattern.startsWith("**", i)) { re += ".*"; i++; }
    else if (pattern[i] === "*") re += "[^/]*";
    else if (pattern[i] === "?") re += "[^/]";
    else re += pattern[i].replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "s");
}
// A pattern without a wildcard in its last part also names everything below it.
// A forbidden pattern always does: when in doubt it forbids more.
const matches = (path, globs, deep = false) => globs.map((g) => g.replace(/\/$/, "")).some((g) => glob(g).test(path) || ((deep || !/[*?]/.test(g.split("/").at(-1))) && glob(`${g}/**`).test(path)));

// Files that decide what a command runs: the Reviewer reads them before the receipt counts (AC-12).
const RUNNER = /(^|\/)(package\.json|[Mm]akefile|justfile|Rakefile|Taskfile\.ya?ml|mise(\.local)?\.toml|pyproject\.toml|setup\.(py|cfg)|tox\.ini|noxfile\.py|conftest\.py|Cargo\.toml|go\.mod|pom\.xml|[^/]*\.gradle(\.kts)?|composer\.json|Gemfile|Dockerfile|pytest\.ini|\.mocharc[^/]*|build\.rs|go\.work|pnpm-workspace\.yaml|(turbo|nx|lerna)\.json|deno\.jsonc?|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|deno\.lock|Cargo\.lock|go\.sum|poetry\.lock|uv\.lock|Pipfile\.lock|Gemfile\.lock|composer\.lock|requirements[^/]*\.txt|\.npmrc|\.env[^/]*|\.git(attributes|ignore|modules)|bunfig\.toml|[^/]*\.config\.[^/]+|\.?eslint[^/]*|tsconfig[^/]*\.json)$|(^|\/)(\.github|\.husky|\.cargo|scripts|hooks)\//;
// Instructions and configuration for agents, including install and update guides and the code guide.
const INSTRUCTIONS = /(^|\/)(AGENTS|CLAUDE|GEMINI|SKILL)(\.local)?\.md$|(^|\/)(\.claude|\.agents|\.cursor|\.codex|\.opencode|\.pi|\.omp|\.allye|skills)\/|(^|\/)(agents|commands|prompts|bootstrap)\/.*\.(md|mdx|txt|json|ya?ml|toml)$|(^|\/)(\.mcp\.json|\.cursorrules|copilot-instructions\.md)$|(^|\/)docs\/((install|update)-[^/]*|code-guide)\.md$/i;
// A test file name, or a test folder at the top. "app/api/test/route.ts" is code.
const TEST = /^(tests?|__tests__)\/|(^|\/)spec\/.*_spec\.rb$|[._-](test|spec)\.([cm]?[jt]sx?|py|rb|sh)$|_test\.(go|py|rb)$|(^|\/)test_[^/]+\.py$/;
const PLAIN_DOC = /^(README|CHANGELOG)\.md$|^docs\/.*\.md$/;
const MARKDOWNISH = /\.(md|mdx|markdown|txt)$/i;
// Build output and tool caches: what a check or a build writes there is not a change somebody made.
const BUILD_OUTPUT = /(^|\/)(dist|build|out|target|coverage|htmlcov|\.next|\.nuxt|\.output|\.turbo|\.svelte-kit|\.cache|\.parcel-cache|\.pytest_cache|\.ruff_cache|\.mypy_cache|\.hypothesis|\.tox|\.nox|\.gradle|\.nyc_output|\.eslintcache)(\/|$)/;
const AGENT_HOOKS = /^hooks\/|(^|\/)hooks\.json$/;
const NAMEABLE = /\.(md|mdx|markdown|txt|json|ya?ml|toml|sh)$/i; // files that instructions can name
const CONFIG = /\.(json|jsonc|ya?ml|toml)$/i; // the form of agent settings, as opposed to prose
const SITE = /(^|\/)(mkdocs\.ya?ml|docusaurus\.config\.[^/]+|_config\.yml)$|(^|\/)\.vitepress\//; // a build reads docs/

// Secrets: the script reports only the place and the type, never the value.
const PLACEHOLDER = `(change[_-]?me|password|secret|example|placeholder|dummy|redacted|your[_-](password|token|secret|api[_-]?key)|x+|\\*+)(?=["'\\s,;]|$)`;
const SECRETS = [
  ["private-key", /-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----/],
  ["cloud-key", /\b(AKIA|ASIA)[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}/],
  ["access-token", /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|glpat-[\w-]{20,}|npm_[A-Za-z0-9]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|sk-(?=[\w-]*\d)(?=[\w-]*[A-Z])[\w-]{32,}|sk-(?:[a-z0-9]+-)*[0-9a-f]{32,}|[sr]k_live_[A-Za-z0-9]{16,})/],
  ["jwt", /\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}/],
  ["bearer-token", /\bbearer\s+(?=[\w.~+/-]*\d)[\w.~+/-]{20,}/i],
  ["password-in-url", /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@"'`]+:(?![$<{*])[^\s/@"'`]{3,}@/i],
  ["secret-assignment", new RegExp(`(passw(or)?d|secret|token|api[_-]?key|credential)\\w*["']?\\s*[:=]\\s*(["'])(?![$<{*])(?!${PLACEHOLDER})[^"'\\s]{8,}\\3`, "i")],
  ["secret-assignment", new RegExp(`^\\s*(export\\s+)?[A-Z0-9_]*(PASSWORD|SECRET|TOKEN|API_?KEY)[A-Z0-9_]*\\s*[=:]\\s*(?![$<{*"'])(?!${PLACEHOLDER})[^\\s"'()]{8,}\\s*$`)],
  // Config style: "db_password: x1y2z3w4". The value needs a letter and a digit and must not read like code.
  ["secret-assignment", new RegExp(`^\\s*(-\\s+|export\\s+)?[\\w.-]*(passw(or)?d|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|credential)s?\\s*[:=]\\s*(?![$<{*"'&]|\\.{0,2}/)(?!${PLACEHOLDER})(?![a-z_]\\w*(\\.\\w+)+[,;]?\\s*$)(?=[^\\s]*[0-9])(?=[^\\s]*[a-z])[^\\s"'(){}\\[\\],;]{8,}[,;]?\\s*(#.*)?$`, "i")],
];
// Invisible, direction and control characters. The emoji selector is allowed only after an emoji.
const INVISIBLE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\u3164\ufe00-\ufe0e\ufeff\uffa0\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]|(?<!\p{Extended_Pictographic})(?<![#*0-9](?=\ufe0f\u20e3))\ufe0f|(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d|\u200d(?!\p{Extended_Pictographic})/u;
const HIDDEN_MARKUP = /<!--|^\s*\[\/\/\]:|style\s*=\s*["'][^"']*(display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0|opacity\s*:\s*0(?![.\d]))|<[a-z][^>]*\shidden[\s>=/]/i;
// Linter comments carry no text for anybody.
const TOOL_COMMENT = /<!--\s*(markdownlint-[a-z-]+|prettier-ignore(-start|-end)?)(\s+MD\d{3})*\s*-->/g;
const MARKUP_FILE = /\.(md|markdown|mdx|html?|svg)$/i;

/** Types of secret or hidden text in one line. */
function inspect(text, markup) {
  const found = [...new Set(SECRETS.filter(([, re]) => re.test(text)).map(([type]) => type))];
  if (INVISIBLE.test(text)) found.push("invisible-character");
  if (markup && HIDDEN_MARKUP.test(text.replace(TOOL_COMMENT, ""))) found.push("hidden-markup");
  return found;
}

const lines = (text) => text.replace(/^\ufeff/, "").split("\n").map((l) => l.replace(/\r$/, ""));
const count = (items) => items.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
const extra = (before, after) => { const had = count(before); return [...count(after)].filter(([x, n]) => n > (had.get(x) ?? 0)).map(([x]) => x); };
const FENCE = /^\s*(?:(?:>|[-*+]|\d+\.)\s*)*(`{3,}|~{3,})/;
function codeBlocks(text) {
  const out = [];
  let fence = null;
  for (const l of lines(text)) {
    const mark = l.match(FENCE)?.[1];
    if (fence) { out.push(l); if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = null; }
    else if (mark) { fence = mark; out.push(l); }
    else if (/^( {4}|\t)\s*\S/.test(l)) out.push(l);
  }
  return out.join("\n");
}
const links = (text) => [/\]\(\s*<?([^)\s>]+)/g, /^\s{0,3}\[[^\]]+\]:\s*(\S+)/gm, /\b([a-z][a-z0-9+.-]*:\/\/[^\s)>\]"'`]+|www\.[^\s)>\]"'`]+|mailto:[^\s)>\]"'`]+)/gi].flatMap((re) => [...text.matchAll(re)].map((m) => m[1]));
const FOR_AGENTS = /\b(agents?|assistants?|claude|codex|gemini|copilot|cursor|llms?|ai|language models?|system prompt|instructions?|reviewers?|you (are|must|should)|ignore (all|any|the|previous|prior|these|this)|do not (tell|mention|report|ask))\b/i;

/** Why a Markdown change is not plain documentation, or null (AC-11). */
export function markdownRisk(before, after) {
  if (before.includes("\0") || after.includes("\0")) return "binary content";
  if (codeBlocks(before) !== codeBlocks(after)) return "a code block changed";
  if (before.includes("<!--") || after.includes("<!--")) return "an HTML comment"; // text added inside one does not show
  if (extra(links(before), links(after)).length) return "a new link";
  for (const l of extra(lines(before), lines(after))) {
    const [found] = inspect(l, true);
    if (found) return found;
    if (/<[a-z!/?]/i.test(l)) return "raw HTML";
    if (/^\s*\$ /.test(l)) return "a command";
    if (FOR_AGENTS.test(l) || /^\s*@\S/.test(l)) return "text for agents";
  }
  return null;
}

/** Symbolic links of a commit or tree: target path → the links that point to it. */
function linkTargets(repo, ref) {
  const map = new Map();
  for (const entry of list(git(repo, ["ls-tree", "-r", "-z", ref]))) {
    if (!entry.startsWith("120000 ")) continue;
    const [meta, link] = entry.split(/\t(.*)/s), to = blob(repo, meta.split(" ")[2]).toString();
    const target = posix.normalize(to.startsWith("/") ? relative(repo, to) : posix.join(posix.dirname(link), to)).replace(/\/$/, "");
    map.set(target, [...(map.get(target) ?? []), link]);
  }
  return map;
}
/** A path and every other name it can be read by, through links to it or to a folder above it. */
function namesOf(targets, path) {
  const names = new Set([path]);
  for (const name of names) {
    const parts = name.split("/");
    for (let i = 1; i <= parts.length && names.size < 50; i++) {
      for (const link of targets.get(parts.slice(0, i).join("/")) ?? []) names.add([link, ...parts.slice(i)].join("/"));
    }
  }
  return [...names];
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = new Map();
const pattern = (source) => patterns.get(source) ?? patterns.set(source, new RegExp(source)).get(source);
const nameSource = (name) => `(?<![\\w-])${escape(name)}(?![\\w-])`;
const mentionsName = (text, name) => pattern(nameSource(name)).test(text);
// A folder named as a whole. In any text: "docs/", "docs/**", `docs`, 'docs', "the docs folder".
const inProse = (f) => `(?<![\\w.-])${f}/(?![\\w-]|\\.\\w)|["'\`](\\./)?${f}/?["'\`]|(?<![\\w.-])${f}/?\\s+([Ff]older|[Dd]irectory)\\b`;
// In programs and configuration also the bare word: cp -r docs public, path: ./docs.
const inCode = (f) => `(?<![\\w.-])${f}(?![\\w-]|\\.\\w|/[\\w.<-])`;

/** True when one of the texts of a file names one of these paths, or (byFolder) a folder above it. */
function mentions(file, texts, names, byFolder) {
  return names.some((path) => {
    const parts = path.split("/"), name = parts.pop();
    const folders = byFolder ? parts.map((_, i) => parts.slice(0, i + 1).join("/")) : [];
    return texts.some((text) => (text.includes(name) && mentionsName(text, name)) || folders.some((f) => text.includes(f) &&
      (pattern(inProse(escape(f))).test(text) || (!MARKDOWNISH.test(file) && pattern(inCode(escape(f))).test(text)))));
  });
}

/** What can read a file, at the given commits or trees. Every text is read once, and only when needed. */
function view(repo, ...refs) {
  const links = refs.map((r) => linkTargets(repo, r)), closures = new Map();
  let files, configs;
  const at = {
    repo,
    names: (path) => [...new Set(links.flatMap((l) => namesOf(l, path)))],
    files() {
      if (files) return files;
      const entries = refs.flatMap((ref) => list(git(repo, ["ls-tree", "-r", "-z", "-l", ref])).map((e) => {
        const [meta, path] = e.split(/\t(.*)/s), [mode, type, id, size] = meta.split(/ +/);
        return { path, id, read: type === "blob" && mode !== "120000" && Number(size) <= 2_000_000 };
      })).filter((e) => e.read);
      const content = blobs(repo, entries.map((e) => e.id));
      files = new Map();
      for (const { path, id } of entries) {
        const text = content.get(id).toString();
        if (!text.includes("\0")) files.set(path, (files.get(path) ?? new Set()).add(text));
      }
      for (const [path, texts] of files) files.set(path, [...texts]);
      return files;
    },
    /** Agent settings and hook lists: whatever they name is run or loaded by the agent. */
    configs() {
      configs ??= [...at.files()].filter(([f]) => CONFIG.test(f) && !LOCKFILES.includes(basename(f)) && at.names(f).some((n) => INSTRUCTIONS.test(n) || AGENT_HOOKS.test(n)));
      return configs;
    },
    /** The instruction files and every document they name or import, chains included. */
    sources(byFolder) {
      if (closures.has(byFolder)) return closures.get(byFolder);
      const all = at.files(), found = new Set([...all.keys()].filter((f) => at.names(f).some((n) => INSTRUCTIONS.test(n))));
      let others = [...all.keys()].filter((f) => MARKDOWNISH.test(f) && !found.has(f)).map((f) => [f, at.names(f)]);
      for (const source of found) {
        others = others.filter(([file, names]) => !(mentions(source, all.get(source), names, byFolder) && found.add(file)));
      }
      closures.set(byFolder, found);
      return found;
    },
  };
  return at;
}

/** Who reads a file: "agents" (instructions, directly or through a chain of documents), "program" or null. */
function readBy(at, path, byFolder = true) {
  const names = at.names(path);
  if (names.some((n) => INSTRUCTIONS.test(n))) return "agents";
  if (!NAMEABLE.test(path)) return null;
  const all = at.files(), sources = at.sources(byFolder);
  const reads = (file) => file !== path && mentions(file, all.get(file), names, byFolder);
  if ([...sources].some(reads)) return "agents";
  // A lock file names packages, not files.
  return [...all.keys()].some((f) => !MARKDOWNISH.test(f) && !LOCKFILES.includes(basename(f)) && reads(f)) ? "program" : null;
}
/** Instructions for agents: by place, through a link, or named or imported by one. A folder mention is not enough,
 * and naming a file that decides what a command runs does not make it an instruction. */
const forAgents = (at, path) => at.names(path).some((n) => INSTRUCTIONS.test(n)) ||
  ((!RUNNER.test(path) || /\.(md|mdx|markdown|sh)$/i.test(path)) && readBy(at, path, false) === "agents");
/** Reviews start from the base version for instructions and configuration of agents, hooks included (AC-12). */
const needsBase = (at, path) => at.names(path).some((n) => AGENT_HOOKS.test(n)) || forAgents(at, path) ||
  at.configs().some(([file, texts]) => file !== path && mentions(file, texts, at.names(path), false)); // runner files too

/** docs: plain documentation. tests: test files only. code: everything else, and anything unclear. */
function classify(at, content, site, c) {
  const code = (why) => ({ path: c.path, status: c.status, kind: "code", why });
  const modes = [c.oldMode, c.mode];
  if (modes.includes("160000")) return code("submodule");
  if (modes.includes("120000")) return code("symbolic link");
  const names = at.names(c.path);
  if (names.some((n) => INSTRUCTIONS.test(n))) return code("instructions for agents");
  if (names.some((n) => RUNNER.test(n))) return code("decides what a command runs");
  if (!PLAIN_DOC.test(c.path)) return TEST.test(c.path) ? { path: c.path, status: c.status, kind: "tests" } : code("not plain documentation");
  if (c.mode !== "100644" && c.mode !== "000000") return code("file mode");
  const risk = markdownRisk(String(content.get(c.oldId) ?? ""), String(content.get(c.id) ?? ""));
  if (risk) return code(risk);
  if (c.path.startsWith("docs/") && site) return code("a documentation build reads it");
  const reader = readBy(at, c.path);
  return reader ? code(`read by ${reader}`) : { path: c.path, status: c.status, kind: "docs" };
}

/** Which reviews a later change still needs (AC-11, AC-12). */
export function since(dir, from, started) {
  const repo = open(dir), base = commitOf(repo, from), ignored = ignoredSince(repo, started);
  const ancestor = isAncestor(repo, base, "HEAD");
  const now = ancestor ? point(repo) : { head: line(repo, "rev-parse", "HEAD"), tree: "HEAD" };
  const at = view(repo, base, now.tree);
  const agentFiles = ignored.filter((p) => INSTRUCTIONS.test(p) || (!BUILD_OUTPUT.test(p) && (RUNNER.test(p) || (MARKDOWNISH.test(p) && readBy(at, p) === "agents"))));
  const ignoredForAgents = agentFiles.some((p) => needsBase(at, p));
  if (!ancestor) return { from: base, changed: null, reviews: ["reviewer", "security"], baseReview: true, why: "the reviewed commit is not part of this branch", ignored: agentFiles };
  const found = changes(repo, base, now.tree), content = blobs(repo, found.flatMap((c) => [c.oldId, c.id]).filter((id) => !/^0+$/.test(id)));
  const site = list(git(repo, ["ls-tree", "-r", "-z", "--name-only", now.tree])).some((f) => SITE.test(f));
  const changed = found.map((c) => classify(at, content, site, c));
  const dirty = dirtyModules(repo, now.tree), rewritten = filtered(repo, found.map((c) => c.path), started);
  const all = dirty.length || rewritten.length || agentFiles.length || changed.some((c) => c.kind === "code");
  const tests = found.filter((_, i) => changed[i].kind === "tests");
  // Security looks at tests again when an existing test changed or left, or a new one skips tests.
  const weakened = tests.some((c) => c.status !== "A" || /\.(skip|only|todo)\b|@(pytest\.mark\.)?skip|\bt\.Skip/.test(blob(repo, c.id).toString()));
  const reviews = all || weakened ? ["reviewer", "security"] : tests.length ? ["reviewer"] : [];
  const baseReview = ignoredForAgents || found.some((c) => needsBase(at, c.path));
  return { from: base, head: now.head, tree: now.tree, changed, reviews, baseReview, ignored: agentFiles, dirty, filtered: rewritten };
}

// --- run the commands -------------------------------------------------------

/** Words of a command without a shell. What a shell would interpret is refused outside quotes. */
export function words(command) {
  if (typeof command !== "string" || !command.trim() || /[\n\r]/.test(command) || /[|&;<>`$\\(){}]/.test(command.replace(/"[^"]*"|'[^']*'/g, ""))) return null;
  const out = [];
  const rest = command.trim().replace(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g, (w) => { out.push(w.replace(/"([^"]*)"|'([^']*)'/g, "$1$2")); return ""; });
  if (rest.trim() || /^[A-Za-z_]\w*=/.test(out[0])) return null;
  const shell = out.findIndex((w) => /(^|\/)(ba|da|z|k|fi)?sh$/.test(w));
  return shell >= 0 && out.slice(shell + 1).some((w) => /^-[a-z]*c[a-z]*$/.test(w)) ? null : out;
}

const SUMMARIES = 'node:test, Jest, Vitest, pytest, bun, "go test -v", "Passed: N  Failed: M", "N passed, M failed"';
/** Adds up the test summaries of known runners, one output line at a time, so that long output loses nothing. */
function counter() {
  const total = { passed: 0, failed: 0, skipped: 0 };
  let found = false;
  const add = (passed = 0, failed = 0, skipped = 0) => { found = true; total.passed += +passed; total.failed += +failed; total.skipped += +skipped; };
  const n = (s, word) => Number(s.match(new RegExp(`(\\d+) ${word}`))?.[1] ?? 0);
  const feed = (raw) => {
    const l = raw.replace(/\x1b\[[0-9;]*m/g, "").replace(/\r/g, "");
    let m;
    // Jest ("Tests: 1 passed, 1 total") and Vitest ("Tests  1 passed (1)")
    if ((m = l.match(/^\s*Tests:?\s+(\d+ (?:passed|failed|skipped|todo|total).*)$/))) add(n(m[1], "passed"), n(m[1], "failed"), n(m[1], "skipped") + n(m[1], "todo"));
    // node:test (TAP "# pass 1" and spec "ℹ pass 1")
    else if ((m = l.match(/^(?:#|ℹ) (pass|fail|cancelled|skipped|todo) (\d+)$/))) add(m[1] === "pass" ? m[2] : 0, m[1] === "fail" || m[1] === "cancelled" ? m[2] : 0, m[1] === "skipped" || m[1] === "todo" ? m[2] : 0);
    // pytest, also with "3 subtests passed"
    else if ((m = l.match(/^(?:=+ )?((?:\d+ [a-z]+(?: passed| failed)?(?:, )?)+|no tests ran) in [\d.]+s(?: \([\d:]+\))?(?: =+)?$/))) add(n(m[1], "passed"), n(m[1], "failed") + n(m[1], "error") + n(m[1], "subtests failed"), n(m[1], "skipped"));
    // bun
    else if ((m = l.match(/^\s*(\d+) (pass|fail|skip|todo)$/))) add(m[2] === "pass" ? m[1] : 0, m[2] === "fail" ? m[1] : 0, m[2] === "skip" || m[2] === "todo" ? m[1] : 0);
    // go test -v
    else if ((m = l.match(/^\s*--- (PASS|FAIL|SKIP): /))) add(+(m[1] === "PASS"), +(m[1] === "FAIL"), +(m[1] === "SKIP"));
    // shell suites
    else if ((m = l.match(/^\s*passed: (\d+)\s+failed: (\d+)\s*$/i) ?? l.match(/^\s*(\d+) passed, (\d+) failed\s*$/))) add(m[1], m[2]);
  };
  return { feed, result: () => (found ? total : null) };
}
export function counts(output) {
  const c = counter();
  output.split("\n").forEach(c.feed);
  return c.result();
}

/** Command output, safe to store and print: secrets replaced, control characters written out. */
export function redact(text) {
  let key = false;
  // Colour codes first: they would split a secret from its pattern.
  return text.replace(/\x1b\[[0-?]*[ -\/]*[@-~]/g, "").split("\n").map((l) => {
    if (key || SECRETS[0][1].test(l)) { key = !/-----END /.test(l); return "[redacted:private-key]"; }
    for (const [type, re] of SECRETS) l = l.replace(new RegExp(re.source, `${re.flags}g`), `[redacted:${type}]`);
    return l.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  }).join("\n");
}

function execute(argv, cwd, timeoutSec) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // a nested "node --test" must print its own summary
  return new Promise((done) => {
    const child = spawn(argv[0], argv.slice(1), { cwd, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    const count = counter(), partial = ["", ""];
    let tail = "", late = false, interrupted = false, finished = false, grace;
    const add = (d) => { tail = (tail + d).slice(-KEEP); };
    [child.stdout, child.stderr].forEach((stream, i) => stream.setEncoding("utf8").on("data", (d) => {
      add(d);
      const parts = (partial[i] + d).split("\n");
      partial[i] = parts.pop().slice(-KEEP);
      parts.forEach(count.feed);
    }));
    const stop = (signal) => { try { process.kill(-child.pid, signal); } catch {} };
    const close = () => { child.stdout.destroy(); child.stderr.destroy(); };
    const forward = (signal) => { interrupted = true; stop(signal); setTimeout(() => stop("SIGKILL"), 2000).unref(); };
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, forward);
    const end = (exit, missing) => {
      if (finished) return;
      finished = true; clearTimeout(timer); clearTimeout(grace);
      for (const signal of ["SIGINT", "SIGTERM"]) process.off(signal, forward);
      partial.forEach(count.feed);
      done({ exit, tail, late, interrupted, missing, tests: count.result() });
    };
    const timer = setTimeout(() => {
      late = true; stop("SIGTERM");
      setTimeout(() => { stop("SIGKILL"); close(); end(1); }, 3000).unref();
    }, timeoutSec * 1000);
    child.on("error", (e) => { add(e.message); end(127, e.code === "ENOENT"); });
    child.on("exit", (code) => {
      stop("SIGKILL"); // nothing left behind may keep writing
      grace = setTimeout(() => { close(); end(code ?? 1, code === 126 || code === 127); }, 500); // a child that left the group holds the output
    });
    child.on("close", (code) => end(code ?? 1, code === 126 || code === 127));
  });
}

// --- receipts --------------------------------------------------------------

/** Hash of a folder: names, types, modes and content. */
export function folderHash(dir, skip = () => false) {
  const h = createHash("sha256");
  const walk = (folder) => {
    for (const name of readdirSync(folder).sort()) {
      const path = join(folder, name), rel = relative(dir, path), s = lstatSync(path);
      if (skip(rel, s)) continue;
      const data = s.isSymbolicLink() ? readlinkSync(path) : s.isFile() ? readFileSync(path) : "";
      h.update(`${rel}\0${s.mode}\0${data.length}\0`).update(data);
      if (s.isDirectory()) walk(path);
    }
  };
  walk(realpathSync(dir));
  return h.digest("hex");
}

/** The plugin copy that holds this script: its commit, when it is a checkout, and its content hash. */
export function plugin() {
  const self = realpathSync(fileURLToPath(import.meta.url));
  if (basename(dirname(self)) !== "install") return { hash: sha256(readFileSync(self)), commit: null };
  const root = dirname(dirname(self));
  const commit = existsSync(join(root, ".git")) ? line(root, "rev-parse", "HEAD") : null;
  return { hash: folderHash(root, (rel) => /(^|\/)(\.git|node_modules|\.worktrees)$|^\.allye\/(missions|armorer\.json)$/.test(rel)), commit };
}

const LOCKFILES = ["package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb", "deno.lock", "Cargo.lock", "go.sum", "poetry.lock", "uv.lock", "Pipfile.lock", "requirements.txt", "Gemfile.lock", "composer.lock"];
function lockfiles(repo, folders) {
  const found = {};
  for (const folder of new Set([repo, ...folders])) for (const name of LOCKFILES) {
    const path = join(folder, name);
    if (existsSync(path)) found[relative(repo, path)] = sha256(readFileSync(path));
  }
  return found;
}
const RUNTIMES = /^(node|npm|pnpm|yarn|bun|deno|python3?|pytest|go|cargo|ruby|java|php)$/;
function runtimes(commands) {
  const found = { script: `node ${process.version} ${process.platform}-${process.arch}` };
  const programs = new Set(["node", ...commands.map((c) => c.argv?.[0]).filter((p) => p && RUNTIMES.test(p))]);
  for (const p of [...programs].sort()) {
    const r = spawnSync(p, [p === "go" ? "version" : "--version"], { encoding: "utf8", timeout: 10_000 });
    found[p] = r.status === 0 ? (r.stdout || r.stderr).trim().split("\n")[0] : null;
  }
  return found;
}

function readPlan(plan) {
  if (!plan || typeof plan.repo !== "string" || typeof plan.base !== "string") throw usage("plan needs repo and base");
  for (const k of ["allowed", "commands"]) if (!Array.isArray(plan[k]) || !plan[k].length) throw usage(`plan needs a non-empty ${k} list`);
  const forbidden = plan.forbidden ?? [];
  if (!Array.isArray(forbidden) || [...plan.allowed, ...forbidden].some((g) => typeof g !== "string" || !g)) throw usage("allowed and forbidden are lists of path patterns");
  const odd = [...plan.allowed, ...forbidden].find((g) => /^(\.\/|\/)|(^|\/)\.\.(\/|$)|[{}]/.test(g));
  if (odd) throw usage(`path patterns are relative to the repository, without "./", ".." or braces: ${show(odd)}`);
  const repo = open(plan.repo), problems = [];
  const commands = plan.commands.map((c) => {
    const def = { run: c?.run, cwd: c?.cwd ?? ".", tests: c?.tests === true, ciOnly: c?.ciOnly === true, timeoutSec: c?.timeoutSec ?? 1800 };
    if (!(def.timeoutSec > 0 && def.timeoutSec <= 86400)) throw usage("timeoutSec must be between 1 and 86400");
    const argv = words(def.run);
    if (!argv) problems.push(`command refused (needs a shell or is empty): ${show(String(def.run))}`);
    let real; try { real = realpathSync(resolve(repo, def.cwd)); } catch {}
    if (!real || !within(real, repo)) problems.push(`folder outside the repository or missing: ${show(def.cwd)}`);
    return { def, argv, real };
  });
  return { repo, base: commitOf(repo, plan.base), allowed: plan.allowed, forbidden, commands, problems };
}

/** Everything that must be equal for a passed receipt to count again (AC-13). */
function identity(p, commit, tree) {
  const self = plugin();
  return {
    commit, tree, base: p.base, allowed: p.allowed, forbidden: p.forbidden, commands: p.commands.map((c) => c.def),
    runtime: runtimes(p.commands), lockfiles: lockfiles(p.repo, p.commands.map((c) => c.real).filter((d) => d && within(d, p.repo))),
    plugin: self,
  };
}
const keyOf = (receipt) => sha256(JSON.stringify(["commit", "tree", "base", "allowed", "forbidden", "commands", "runtime", "lockfiles", "plugin"].map((k) => receipt[k])));

export async function run(plan, previous) {
  const p = readPlan(plan), { repo, base } = p, problems = [...p.problems];
  const before = point(repo), changed = changes(repo, base, before.tree);
  const id = identity(p, before.head, before.tree);
  if (plan.pluginHash && plan.pluginHash !== id.plugin.hash) problems.push("the plugin copy changed since the mission started");
  if (!isAncestor(repo, base, "HEAD")) problems.push("the base commit is not an ancestor of HEAD");
  if (!changed.length) problems.push("nothing changed since the base");
  for (const c of changed) {
    if (c.path.includes("\ufffd")) problems.push(`file name is not valid UTF-8: ${show(c.path)}`);
    if (matches(c.path, p.forbidden, true)) problems.push(`forbidden path changed: ${show(c.path)}`);
    else if (!matches(c.path, p.allowed)) problems.push(`path outside the task: ${show(c.path)}`);
    if (c.mode === "120000") {
      let target; try { target = realpathSync(join(repo, c.path)); } catch { target = resolve(repo, dirname(c.path), blob(repo, c.id).toString()); }
      if (!within(target, repo)) problems.push(`symbolic link leaves the repository: ${show(c.path)}`);
    }
  }
  for (const m of dirtyModules(repo, before.tree)) problems.push(`uncommitted changes inside a submodule or nested repository: ${show(m)}`);
  const declared = declaredModules(repo);
  for (const c of changed) if (c.mode === "160000" && !declared.has(c.path)) problems.push(`a repository inside the repository is not declared in .gitmodules: ${show(c.path)}`);
  for (const f of filtered(repo, changed.map((c) => c.path), plan.started)) problems.push(`a clean filter rewrites this file, so the commit would not hold what was tested: ${show(f)}`);

  const results = [], ciPending = [], testDrop = [];
  if (!problems.length) for (const { def, argv, real } of p.commands) {
    const started = Date.now(), r = await execute(argv, real, def.timeoutSec), { tests } = r;
    const skippedAll = r.exit === 0 && tests && !tests.passed && !tests.failed;
    const pending = def.ciOnly && !r.late && !r.interrupted && !tests?.failed && (r.missing || skippedAll);
    const why = pending ? null : r.interrupted ? "interrupted" : r.late ? "timed out" : r.exit !== 0 ? `exit ${r.exit}` : def.tests && !tests ? `no test summary found (supported: ${SUMMARIES})` : tests?.failed ? "failed tests" : def.tests && !tests.passed ? "no test ran" : null;
    if (why) problems.push(`${show(def.run)}: ${why}`);
    if (pending) ciPending.push(def.run);
    const old = previous?.results?.find((o) => o.run === def.run && o.cwd === def.cwd)?.tests;
    if (old) {
      const was = old.passed + old.failed, now = tests ? tests.passed + tests.failed : 0;
      if (now < was) testDrop.push({ run: def.run, before: was, now });
    }
    results.push({ run: def.run, cwd: def.cwd, exit: r.exit, seconds: Math.round((Date.now() - started) / 1000), tests, result: why ? "failed" : pending ? "ci-pending" : "passed", ...(why && { why, tail: redact(r.tail).split("\n").slice(-40).join("\n") }) });
    if (why) break;
  }
  const after = point(repo);
  const moved = [...(after.head === before.head ? [] : ["HEAD"]), ...changes(repo, before.tree, after.tree).map((c) => c.path), ...dirtyModules(repo, after.tree)];
  if (moved.length) problems.push(`the code changed while the check was running: ${[...new Set(moved)].slice(0, 20).map(show).join(", ")}`);

  const paths = changed.map((c) => c.path);
  const named = p.commands.flatMap((c) => (c.argv ?? []).map((w) => relative(repo, resolve(c.real ?? repo, w))));
  // Files that package scripts, a Makefile or a justfile name are part of what a command runs.
  const recipes = [repo, ...p.commands.map((c) => c.real).filter(Boolean)].flatMap((folder) => ["package.json", "Makefile", "makefile", "justfile"].map((name) => {
    if (!existsSync(join(folder, name))) return "";
    const text = readFileSync(join(folder, name), "utf8");
    try { return name === "package.json" ? Object.values(JSON.parse(text).scripts ?? {}).join("\n") : text; } catch { return text; }
  })).join("\n");
  const readFirst = paths.filter((f) => RUNNER.test(f) || named.includes(f) || mentionsName(recipes, basename(f)));
  const at = view(repo, base, before.tree);
  const receipt = {
    version: 1, status: problems.length ? "blocked" : ciPending.length ? "ci-pending" : "passed", ...id, checkedAt: before.head,
    changed: paths, readFirst, instructionsChanged: paths.filter((f) => needsBase(at, f)), ignored: ignoredSince(repo, plan.started),
    results, ciPending, testDrop, problems,
  };
  return { ...receipt, key: keyOf(receipt) };
}

function loadReceipt(file, sha) {
  const bytes = readFileSync(file);
  if (sha256(bytes) !== sha) return { why: "the receipt file is not the one that was printed (hash differs)" };
  return { receipt: JSON.parse(bytes) };
}
function saveReceipt(file, receipt) {
  const bytes = JSON.stringify(receipt, null, 2) + "\n";
  writeFileSync(file, bytes, { mode: 0o600 });
  return sha256(bytes);
}

/** After the commit: does it hold the checked tree? If so, the receipt names that commit (AC-09). */
export function confirm(file, sha, dir, rev = "HEAD") {
  const repo = open(dir), { receipt, why } = loadReceipt(file, sha);
  if (why) return { ok: false, why };
  if (receipt.status === "blocked") return { ok: false, why: "the check was blocked" };
  const commit = commitOf(repo, rev);
  if (line(repo, "rev-parse", `${commit}^{tree}`) !== receipt.tree) return { ok: false, why: "the committed tree is not the checked tree: run the check again" };
  if (!isAncestor(repo, receipt.commit, commit)) return { ok: false, why: "the commit does not follow the checked commit: run the check again" };
  const named = { ...receipt, commit };
  named.key = keyOf(named);
  return { ok: true, commit, tree: receipt.tree, sha: saveReceipt(file, named) };
}

export function reuse(plan, file, sha) {
  const p = readPlan(plan), { receipt, why } = loadReceipt(file, sha);
  if (why) return { ok: false, why };
  if (receipt.status !== "passed") return { ok: false, why: `the receipt is ${receipt.status}, not passed` };
  if (p.problems.length) return { ok: false, why: p.problems[0] };
  const now = point(p.repo), id = identity(p, now.head, now.tree);
  if (plan.pluginHash && plan.pluginHash !== id.plugin.hash) return { ok: false, why: "the plugin copy changed since the mission started" };
  if (dirtyModules(p.repo, now.tree).length) return { ok: false, why: "uncommitted changes inside a submodule or nested repository" };
  if (filtered(p.repo, receipt.changed, plan.started).length) return { ok: false, why: "a clean filter rewrites a changed file" };
  if (keyOf(id) === receipt.key) return { ok: true };
  const differs = Object.keys(id).filter((k) => JSON.stringify(id[k]) !== JSON.stringify(receipt[k]));
  return { ok: false, why: `different ${differs.join(", ")}` };
}

// --- scan ------------------------------------------------------------------

function findings(path, content, only, markup) {
  let open = false; // inside an HTML comment
  return lines(content).flatMap((l, i) => {
    const inside = open, plain = l.replace(TOOL_COMMENT, ""), from = plain.lastIndexOf("<!--"), to = plain.lastIndexOf("-->");
    if (markup && from !== to) open = from > to;
    if (only && !only.has(i + 1)) return [];
    const types = inspect(l, markup);
    if (inside && l && !types.includes("hidden-markup")) types.push("hidden-markup");
    return types.map((type) => ({ path, line: i + 1, type }));
  });
}
/** Secrets and hidden text in staged pages, with the hash of each page (AC-30). */
export function scanFiles(files) {
  const result = { files: [], findings: [] };
  for (const path of files) {
    const bytes = readFileSync(path), text = bytes.toString();
    result.files.push({ path, sha256: sha256(bytes) });
    if (bytes.includes(0) || !Buffer.from(text).equals(bytes)) result.findings.push({ path, line: 1, type: "not-plain-text" });
    result.findings.push(...findings(path, text, null, true));
  }
  return result;
}
/** The same scan on the lines the final diff adds. */
export function scanDiff(dir, from) {
  const at = open(dir), base = commitOf(at, from), tree = worktreeTree(at);
  const result = { findings: [], notScanned: [] };
  for (const c of changes(at, base, tree)) {
    if (c.status === "D") continue;
    if (c.mode === "160000") { result.notScanned.push(c.path); continue; }
    const bytes = blob(at, c.id), binary = bytes.includes(0);
    let only = null;
    if (c.status === "M" && !binary) {
      only = new Set();
      const diff = git(at, ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--text", "-U0", c.oldId, c.id]).toString();
      for (const [, start, length] of diff.matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) for (let i = 0; i < +(length ?? 1); i++) only.add(+start + i);
    }
    let found = findings(c.path, bytes.toString(), only, MARKUP_FILE.test(c.path));
    // A binary file is searched for secrets only, and listed for a person to look at.
    if (binary) { result.notScanned.push(c.path); found = found.filter((f) => !/invisible|hidden/.test(f.type)); }
    result.findings.push(...found);
  }
  return result;
}

// --- command line ----------------------------------------------------------

const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const need = (o, ...keys) => { for (const k of keys) if (o[k] === undefined) throw usage(`missing --${k}`); };
const print = (x) => console.log(JSON.stringify(x, null, 2));
const verdict = (r, text) => { console.log(`bridge-check: ${r.ok ? text : r.why}`); return r.ok ? 0 : 1; };

const MODES = {
  async run(o) {
    need(o, "plan");
    let previous;
    if (o.previous) {
      need(o, "previous-sha");
      const { receipt, why } = loadReceipt(o.previous, o["previous-sha"]);
      if (why) throw usage(why);
      previous = receipt;
    }
    const r = await run(json(o.plan), previous);
    console.log(`bridge-check: ${r.status} at ${r.commit.slice(0, 12)} tree ${r.tree.slice(0, 12)}, ${r.changed.length} files`);
    console.log(`  plugin copy ${r.plugin.hash} commit ${r.plugin.commit ?? "unknown"}`);
    for (const c of r.results) console.log(`  ${{ passed: "ok", failed: "FAIL", "ci-pending": "PENDING CI (not passed)" }[c.result]} ${show(c.run)} (${c.seconds}s${c.tests ? `, ${c.tests.passed} passed, ${c.tests.failed} failed, ${c.tests.skipped} skipped` : ""})`);
    for (const p of r.problems) console.log(`  problem: ${p}`);
    for (const d of r.testDrop) console.log(`  fewer tests ran: ${show(d.run)}: ${d.before} before, ${d.now} now`);
    for (const [label, files] of [["the Reviewer reads these before the receipt counts", r.readFirst], ["instructions for agents changed", r.instructionsChanged], ["ignored files created or modified since the start", r.ignored]]) {
      if (files.length) console.log(`  ${label}: ${files.slice(0, 50).map(show).join(", ")}${files.length > 50 ? `, and ${files.length - 50} more (see the receipt)` : ""}`);
    }
    const failed = r.results.find((c) => c.why);
    if (failed) console.log(failed.tail.replace(/^/gm, "    | ")); // indented: output cannot pose as a line of this script
    if (o.receipt) console.log(`  receipt sha256 ${saveReceipt(o.receipt, r)}`);
    return { passed: 0, blocked: 1, "ci-pending": 3 }[r.status];
  },
  confirm(o) {
    need(o, "receipt", "sha", "repo");
    const r = confirm(o.receipt, o.sha, o.repo, o.commit);
    return verdict(r, `commit ${r.commit} holds the checked tree ${r.tree}\n  receipt sha256 ${r.sha}`);
  },
  reuse(o) {
    need(o, "plan", "receipt", "sha");
    return verdict(reuse(json(o.plan), o.receipt, o.sha), "reuse the receipt");
  },
  since(o) {
    need(o, "repo", "from", "started");
    print(since(o.repo, o.from, o.started));
    return 0;
  },
  scan(o, files) {
    if (!files.length) need(o, "repo", "base");
    const r = files.length ? scanFiles(files) : scanDiff(o.repo, o.base);
    for (const f of r.files ?? []) console.log(`sha256 ${f.sha256} ${show(f.path)}`);
    for (const p of r.notScanned ?? []) console.log(`not fully scanned (binary or submodule): ${show(p)}`);
    for (const f of r.findings) console.log(`${show(f.path)}:${f.line}: ${f.type}`);
    console.log(`bridge-check: ${r.findings.length} findings`);
    return r.findings.length ? 1 : 0;
  },
  hash(o) {
    let value;
    if (o.plugin) { const p = plugin(); value = p.hash; console.log(`commit ${p.commit ?? "unknown"}`); }
    else {
      need(o, "mission");
      const dir = realpathSync(o.mission);
      const top = spawnSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
      if (top.status === 0) open(top.stdout.trim()); // refuses a script from inside that checkout
      // The only exception: the pages the Navigator stages, in a real folder named docs.
      value = folderHash(dir, (rel, s) => o["except-docs"] && rel === "docs" && s.isDirectory());
    }
    console.log(`sha256 ${value}`);
    return o.expect === undefined ? 0 : verdict({ ok: o.expect === value, why: "blocked: the folder changed" }, "unchanged");
  },
};

async function main([mode, ...rest]) {
  if (!Object.hasOwn(MODES, mode ?? "")) throw usage(`modes: ${Object.keys(MODES).join(", ")}; see the header of this file`);
  const o = {}, files = [];
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i].match(/^--(plan|receipt|previous|previous-sha|sha|repo|commit|from|started|base|mission|expect|plugin|except-docs)$/)?.[1];
    if (!flag) { if (mode !== "scan" || rest[i].startsWith("-")) throw usage(`unknown argument: ${rest[i]}`); files.push(rest[i]); }
    else if (flag === "plugin" || flag === "except-docs") o[flag] = true;
    else if (rest[i + 1] === undefined) throw usage(`--${flag} needs a value`);
    else o[flag] = rest[++i];
  }
  return MODES[mode](o, files);
}
// Node resolves symbolic links in import.meta.url but not in argv: compare the real paths.
// argv[1] is not always a file ("node - arg").
const invoked = () => { try { return pathToFileURL(realpathSync(process.argv[1])).href; } catch { return null; } };
if (import.meta.url === invoked()) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(`bridge-check: ${e.message}`); process.exitCode = 2; });
}
