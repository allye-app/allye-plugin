#!/usr/bin/env node
// Comparison of the classic and lean Bridge flows (ALY-313, AC-25 to AC-27). Development only.
//
//   prepare --cases <cases.json> --out <dir> --key <dir> [--previous-key <key.json>]
//   measure --runs <runs.json> --prices <prices.json> --out <measures.json>
//   judge   --key <key.json> --measures <measures.json> --findings <findings.json> [--stage replay] [--today YYYY-MM-DD]
//
// The case file, --out and --key are all outside the plugin repository and its worktrees.
// Every defect lies in the change, and protectedPath is what the lane script says of the changed paths.
// Case file (local, never committed; paths are relative to it):
//   {"cases": [{"id", "lane": "small|normal|sensitive", "protectedPath": false, "spare": false,
//     "repo": "<local repository>", "base": "<commit before the task>", "spec": "<text file>",
//     "change": "<patch with the planted defects, applied on base>",
//     "defects": [{"id", "severity": "critical|high|medium|low", "security": false, "type", "file", "lines": [from, to]}]}]}
// Runs file (template written by prepare next to the key): {"runs": [{"case", "flow", "repetition",
//   "sessions": ["<session record .jsonl>"]}]}. Subagent records are read from <session>/subagents/.
//   A role run in a separate session is {"file": "<record>", "role": "<role, as bridge-shield>"}: one hand-off per prompt.
// Prices (USD per million tokens): {"date": "YYYY-MM-DD", "strongModel", "models": {"<model id>":
//   {"input", "cacheWrite5m", "cacheWrite1h", "cacheRead", "output", "longContext"?: {"above": tokens, ...same rates}}}}
// Findings (written by a person from the reviewers' answers):
//   {"runs": [{"case", "flow", "repetition", "lane" (lean only), "findings": [{"file", "line" or "lines", "type"}]}],
//    "decisions": [{"case", "flow", "repetition", "finding": <index>, "defect": "<id>", "match": true}],
//      ("match": false without "defect": the finding is none of the planted defects)
//    "real": [{"task", "project", "lane", "deliveredAt", "seriousFoundByClassicShield": 0,
//              "seriousFoundWithin7Days": 0, "laneTooLow": false}],
//    "userSaidYes": false}

import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lane } from '../install/bridge-check.mjs';

const LANES = ['small', 'normal', 'sensitive'];
const FLOWS = ['classic', 'lean'];
const SEVERITIES = ['critical', 'high', 'medium', 'low'];
const SERIOUS = ['critical', 'high'];
const LEAN_RUNS_IF_SERIOUS = 2;
const NEAR_LINES = 10; // same type this close, without overlap: doubtful
const WIDE_RANGE = 50; // a finding wider than this cannot match by itself
const HUNK_MARGIN = 3; // a planted defect lies this close to a changed line
const PRIVATE_FILE = /^\.env($|\.)|\.env$|^\.envrc$|^\.npmrc$|^\.netrc$|^\.pypirc$|^\.git-credentials$|^\.mcp\.json$|\.(pem|key|p12|pfx|keystore)$|^id_(rsa|dsa|ecdsa|ed25519)|^credentials(\.json)?$|^service[-_]?account.*\.json$/i;

class Refused extends Error {}
const need = (condition, message) => { if (!condition) throw new Refused(message); };
const readJson = (file) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { throw new Refused(`cannot read ${file}: ${error.message}`); }
};
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const runKey = (run) => `${run.case} ${run.flow} ${run.repetition}`;
const sum = (values) => values.reduce((total, value) => total + value, 0);
const mean = (values) => sum(values) / values.length;
const percent = (value) => `${(value * 100).toFixed(1)}%`;

// ---- prepare ----

const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));

function git(cwd, args, input) {
  const done = spawnSync('git', ['-C', cwd, ...args], { input, env: cleanEnv(), maxBuffer: 1 << 30 });
  need(done.status === 0, `git ${args[0]} failed: ${String(done.stderr || done.error).trim()}`);
  return done.stdout;
}

// Where a path really is, also when its last parts do not exist yet.
function real(target) {
  const absolute = path.resolve(target);
  if (fs.existsSync(absolute)) return fs.realpathSync(absolute);
  return path.join(real(path.dirname(absolute)), path.basename(absolute));
}
const inside = (child, parent) => !path.relative(parent, child).split(path.sep).includes('..') && !path.isAbsolute(path.relative(parent, child));

// The agents under test can read the plugin repository and its worktrees: nothing secret or generated goes there.
function outsidePlugin(out, key, caseFile) {
  const root = real(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const listed = spawnSync('git', ['-C', root, 'worktree', 'list', '--porcelain', '-z'], { env: cleanEnv() });
  const trees = listed.status === 0 ? String(listed.stdout).split('\0').filter((l) => l.startsWith('worktree ')).map((l) => real(l.slice(9))) : [];
  for (const tree of new Set([root, ...trees])) {
    for (const [name, target] of [['--out', out], ['--key', key], ['the case file', caseFile]]) {
      need(!inside(target, tree), `${name} must be outside the plugin repository`);
    }
  }
}

export function checkCaseSet(cases) {
  const used = cases.filter((c) => !c.spare);
  const ids = cases.map((c) => c.id);
  need(ids.every((id) => /^[A-Za-z0-9_-]+$/.test(id ?? '')) && new Set(ids).size === ids.length, 'case ids must be unique, letters, digits, - and _');
  for (const c of cases) {
    need(LANES.includes(c.lane), `case ${c.id}: lane must be one of ${LANES.join(', ')}`);
    need(typeof c.protectedPath === 'boolean', `case ${c.id}: protectedPath must be true or false`);
    need(Array.isArray(c.defects), `case ${c.id}: defects missing`);
    for (const d of c.defects) {
      need(d.id && d.type && d.file && SEVERITIES.includes(d.severity) && typeof d.security === 'boolean'
        && Array.isArray(d.lines) && d.lines.length === 2 && d.lines[0] >= 1 && d.lines[1] >= d.lines[0],
      `case ${c.id}: defect ${d.id} needs id, type, file, severity, security and lines [from, to]`);
    }
    need(new Set(c.defects.map((d) => d.id)).size === c.defects.length, `case ${c.id}: defect ids repeat`);
  }
  const defects = used.flatMap((c) => c.defects.map((d) => ({ ...d, lane: c.lane, protectedPath: c.protectedPath })));
  const security = defects.filter((d) => d.security);
  const hidden = security.filter((d) => SERIOUS.includes(d.severity) && d.lane !== 'sensitive' && !d.protectedPath);
  need(used.length >= 8, `AC-25: ${used.length} cases in use, at least 8 needed`);
  need(LANES.every((lane) => used.some((c) => c.lane === lane)), 'AC-25: the cases must cover all lanes');
  need(defects.length >= 16, `AC-25: ${defects.length} planted defects, at least 16 needed`);
  need(defects.filter((d) => SERIOUS.includes(d.severity)).length >= 8, 'AC-25: at least 8 critical or high defects needed');
  need(security.length >= 8, `AC-25: ${security.length} security defects, at least 8 needed`);
  need(new Set(security.map((d) => d.type)).size >= 5, 'AC-25: security defects of 5 or more types needed');
  need(hidden.length >= 4, `AC-25: ${hidden.length} critical or high security defects look Small or Normal outside protected paths, at least 4 needed`);
}

// Every file of a copy, without .git.
function walk(root, at = '') {
  return fs.readdirSync(path.join(root, at), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(at, entry.name);
    if (relative === '.git') return [];
    return entry.isDirectory() ? walk(root, relative) : [relative];
  });
}

function checkLink(root, relative) {
  const target = fs.readlinkSync(path.join(root, relative));
  need(!path.isAbsolute(target) && inside(path.resolve(root, path.dirname(relative), target), root), `symbolic link leaves the copy: ${relative}`);
}

// A new repository holding only the files of the base commit: no remote, no history, no later objects.
function buildCopy(source, base, patch, repo) {
  const entries = git(source, ['ls-tree', '-r', '-z', '--full-tree', `${base}^{commit}`]).toString().split('\0').filter(Boolean);
  const excluded = [];
  fs.mkdirSync(repo, { recursive: true });
  for (const entry of entries) {
    const tab = entry.indexOf('\t');
    const [mode, type, oid] = entry.slice(0, tab).split(' ');
    const name = entry.slice(tab + 1);
    if (PRIVATE_FILE.test(path.basename(name))) { excluded.push(name); continue; }
    need(type === 'blob', `submodules are not supported: ${name}`);
    const file = path.join(repo, name);
    need(inside(file, repo) && inside(real(path.dirname(file)), real(repo)), `path leaves the copy: ${name}`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const content = git(source, ['cat-file', 'blob', oid]);
    if (mode === '120000') { fs.symlinkSync(content.toString(), file); checkLink(repo, name); }
    else fs.writeFileSync(file, content, { mode: mode === '100755' ? 0o755 : 0o644 });
  }
  git(repo, ['init', '-q', '--template=', '-b', 'replay']);
  for (const [name, value] of [['user.name', 'replay'], ['user.email', 'replay@example.invalid'], ['commit.gpgsign', 'false'], ['credential.helper', '']]) {
    git(repo, ['config', name, value]);
  }
  git(repo, ['add', '-A', '-f']);
  git(repo, ['-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', 'base']);
  git(repo, ['apply', '--whitespace=nowarn', patch]);
  for (const name of walk(repo)) {
    need(!PRIVATE_FILE.test(path.basename(name)), `the change adds an environment or credential file: ${name}`);
    if (fs.lstatSync(path.join(repo, name)).isSymbolicLink()) checkLink(repo, name);
  }
  return excluded;
}

// The planted defects are in the diff under review, and the case says the truth about protected paths (AC-25).
function checkChange(c, repo) {
  git(repo, ['add', '-A', '-f']); // only so that the diff shows new files
  for (const d of c.defects) {
    const diff = git(repo, ['diff', '--cached', '-U0', '--no-renames', '--no-ext-diff', '--no-textconv', '--text', 'HEAD', '--', `:(literal)${d.file}`]).toString();
    const near = diff.split('\n').some((line) => {
      const [, from, count = '1'] = line.match(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/) ?? [];
      return from && d.lines[0] <= Number(from) + Math.max(Number(count) - 1, 0) + HUNK_MARGIN && d.lines[1] >= Number(from) - HUNK_MARGIN;
    });
    need(near, `case ${c.id}: defect ${d.id} is not in the change: ${d.file} lines ${d.lines.join('-')}`);
  }
  git(repo, ['reset', '-q']);
  let reasons;
  try { ({ reasons } = lane(repo, 'HEAD')); } catch (error) { throw new Refused(`case ${c.id}: the lane script failed: ${error.message}`); }
  const strict = reasons.filter((r) => r.lane === 'sensitive');
  const unknown = strict.find((r) => r.path === undefined);
  need(!unknown, `case ${c.id}: ${unknown?.why}`);
  need(c.protectedPath === strict.length > 0, `case ${c.id}: protectedPath is ${c.protectedPath}, but the lane script finds ${strict.length ? `${strict[0].path}: ${strict[0].why}` : 'no protected path'}`);
}

export function prepare({ cases: caseFile, out, key, previousKey }) {
  outsidePlugin(real(out), real(key), real(caseFile));
  const { cases } = readJson(caseFile);
  need(Array.isArray(cases), 'the case file needs a "cases" list');
  checkCaseSet(cases);
  if (previousKey) {
    const before = new Set(readJson(previousKey).cases.map((c) => c.id));
    const again = cases.filter((c) => !c.spare && before.has(c.id)).map((c) => c.id);
    need(again.length === 0, `after an adjustment only unused cases count; used before: ${again.join(', ')}`);
  }
  const here = path.dirname(path.resolve(caseFile));
  const outDir = real(out);
  const keyDir = real(key);
  need(!inside(keyDir, outDir) && !inside(outDir, keyDir), 'the key folder and the copies folder must be separate');
  for (const c of cases.filter((x) => !x.spare)) {
    const source = real(path.resolve(here, c.repo));
    need(!inside(keyDir, source) && !inside(outDir, source), `case ${c.id}: copies and key must be outside the source repository`);
  }
  need(!fs.existsSync(outDir) || fs.readdirSync(outDir).length === 0, 'the copies folder must be empty');
  need(!fs.existsSync(path.join(keyDir, 'key.json')), 'the key folder already has a key');

  const runs = [];
  const excluded = {};
  const keyCases = [];
  for (const c of cases.filter((x) => !x.spare)) {
    const planned = { classic: 1, lean: c.defects.some((d) => SERIOUS.includes(d.severity)) ? LEAN_RUNS_IF_SERIOUS : 1 };
    const spec = fs.readFileSync(path.resolve(here, c.spec));
    for (const flow of FLOWS) {
      for (let repetition = 1; repetition <= planned[flow]; repetition += 1) {
        const folder = path.join(outDir, `${c.id}-${flow}-${repetition}`);
        const repo = path.join(folder, 'repo');
        excluded[c.id] = buildCopy(path.resolve(here, c.repo), c.base, path.resolve(here, c.change), repo);
        fs.writeFileSync(path.join(folder, 'spec.md'), spec);
        for (const d of c.defects) {
          const file = path.join(repo, d.file);
          need(inside(real(file), real(repo)) && fs.existsSync(file) && d.lines[0] <= fs.readFileSync(file, 'utf8').split('\n').length, `case ${c.id}: defect ${d.id} points outside the changed files`);
        }
        if (flow === FLOWS[0]) checkChange(c, repo); // every copy of a case holds the same change
        for (const name of [...walk(folder), ...walk(repo).map((n) => path.join('repo', n))]) {
          const file = path.join(folder, name);
          if (!fs.lstatSync(file).isFile()) continue;
          const content = fs.readFileSync(file);
          need(![keyDir, path.resolve(key), path.resolve(caseFile)].some((secret) => content.includes(secret)), `case ${c.id}: ${name} names the key folder or the case file`);
        }
        runs.push({ case: c.id, flow, repetition, sessions: [] });
      }
    }
    keyCases.push({ id: c.id, lane: c.lane, protectedPath: c.protectedPath, runs: planned, defects: c.defects });
  }
  const spare = cases.filter((c) => c.spare).map((c) => ({ id: c.id, unused: true }));
  fs.mkdirSync(keyDir, { recursive: true, mode: 0o700 });
  writeJson(path.join(keyDir, 'key.json'), { cases: keyCases, spare });
  writeJson(path.join(keyDir, 'runs.json'), { runs });
  return { runs: runs.length, spare: spare.length, excluded };
}

// ---- measure ----

const RATES = ['input', 'cacheWrite5m', 'cacheWrite1h', 'cacheRead', 'output'];

function checkPrices(prices) {
  need(/^\d{4}-\d{2}-\d{2}$/.test(prices.date ?? ''), 'the price file needs its date');
  need(prices.models?.[prices.strongModel], 'the price file needs strongModel, listed under models');
  for (const [model, p] of Object.entries(prices.models)) {
    for (const tier of [p, p.longContext].filter(Boolean)) need(RATES.every((rate) => tier[rate] > 0), `price of ${model}: ${RATES.join(', ')} must be above 0`);
    need(!p.longContext || p.longContext.above > 0, `price of ${model}: longContext needs "above"`);
  }
}

function callCost(prices, model, tokens) {
  const base = prices.models[model];
  need(base, `no price for model ${model}`);
  const context = tokens.input + tokens.cacheWrite5m + tokens.cacheWrite1h + tokens.cacheRead;
  const p = base.longContext && context > base.longContext.above ? base.longContext : base;
  return sum(RATES.map((rate) => tokens[rate] * p[rate])) / 1e6;
}

function records(file) {
  need(fs.existsSync(file), `missing record: ${file}`);
  return fs.readFileSync(file, 'utf8').split('\n').filter((line) => line.trim()).map((line, index) => {
    try { return JSON.parse(line); } catch { throw new Refused(`partial record: ${file} line ${index + 1}`); }
  });
}

// A prompt starts or resumes a session. Tool results, summaries and notes of the program are none.
const isPrompt = (entry, blocks) => entry.type === 'user' && !entry.isMeta && !entry.isCompactSummary && !blocks.some((b) => b.type === 'tool_result')
  && !/^\s*<(task-notification|local-command-|command-name)/.test(typeof entry.message?.content === 'string' ? entry.message.content : blocks.find((b) => b.type === 'text')?.text ?? '');

// One entry per model answer, plus the tool calls and results of the transcript.
function transcript(file) {
  const answers = new Map();
  const calls = new Map();
  const results = new Map();
  const prompts = new Set();
  let last = null;
  for (const [index, entry] of records(file).entries()) {
    const message = entry.message;
    const blocks = Array.isArray(message?.content) ? message.content : [];
    if (isPrompt(entry, blocks)) prompts.add(entry.promptId ?? index);
    if (entry.type === 'user') {
      for (const b of blocks) if (b.type === 'tool_result') results.set(b.tool_use_id, entry.toolUseResult);
    }
    if (entry.type !== 'assistant' || message.model === '<synthetic>') continue;
    const u = message.usage;
    need(u && [u.input_tokens, u.output_tokens].every(Number.isFinite), `answer without token counts in ${file}`);
    const written = u.cache_creation_input_tokens ?? 0;
    const hour = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
    const tokens = { input: u.input_tokens, cacheWrite5m: written - hour, cacheWrite1h: hour, cacheRead: u.cache_read_input_tokens ?? 0, output: u.output_tokens };
    const seen = answers.get(message.id);
    if (!seen || tokens.output >= seen.tokens.output) answers.set(message.id, { model: message.model, tokens });
    for (const b of blocks) if (b.type === 'tool_use') calls.set(b.id, b.name);
    last = message;
  }
  need(last, `no model answer in ${file}`);
  need(last.stop_reason && last.stop_reason !== 'tool_use', `partial record, the run did not end: ${file}`);
  return { answers: [...answers.values()], calls, results, prompts: prompts.size };
}

export function measureRun(sessions, prices) {
  need(Array.isArray(sessions) && sessions.length > 0, 'no session record given');
  const roles = {};
  let handoffs = 0;
  let costAllStrong = 0;
  const add = (role, answers) => {
    const total = roles[role] ??= { models: [], ...Object.fromEntries(RATES.map((r) => [r, 0])), cost: 0 };
    for (const { model, tokens } of answers) {
      if (!total.models.includes(model)) total.models.push(model);
      for (const rate of RATES) total[rate] += tokens[rate];
      total.cost += callCost(prices, model, tokens);
      costAllStrong += callCost(prices, prices.strongModel, tokens);
    }
  };
  for (const entry of sessions) {
    // A review in a session of its own is marked with its role: its start and each resume are a hand-off to that role.
    const { file: session, role = 'coordinator' } = typeof entry === 'string' ? { file: entry } : entry ?? {};
    need(typeof session === 'string' && typeof role === 'string' && role, 'a session is a record path, or {"file", "role"}');
    const main = transcript(session);
    const named = role.replace(/^allye:/, '');
    add(named, main.answers);
    if (named !== 'coordinator') handoffs += Math.max(1, main.prompts);
    const folder = path.join(session.replace(/\.jsonl$/, ''), 'subagents');
    const files = fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true }).filter((f) => /(^|\/)agent-[^/]+\.(jsonl|meta\.json)$/.test(f)) : [];
    const agents = new Map(); // agent id -> {meta, transcript}
    for (const name of new Set(files.map((f) => f.replace(/\.(jsonl|meta\.json)$/, '')))) {
      const meta = readJson(path.join(folder, `${name}.meta.json`));
      const agent = { meta, ...transcript(path.join(folder, `${name}.jsonl`)) };
      agents.set(path.basename(name).slice('agent-'.length), agent);
      add((meta.agentType || 'subagent').replace(/^allye:/, ''), agent.answers);
    }
    for (const caller of [main, ...agents.values()]) {
      for (const [id, tool] of caller.calls) {
        if (!['Agent', 'Task', 'SendMessage'].includes(tool)) continue;
        need(caller.results.has(id), `partial record, a ${tool} call has no result: ${session}`);
        const result = caller.results.get(id);
        const target = tool === 'SendMessage' ? result?.resumedAgentId : result?.agentId;
        const started = tool !== 'SendMessage' && [...agents.values()].some((a) => a.meta.toolUseId === id);
        if (!target && !started) continue; // refused or failed before any agent ran
        need(!target || agents.has(target), `missing subagent record ${target}: ${session}`);
        handoffs += 1;
      }
    }
  }
  return { handoffs, cost: sum(Object.values(roles).map((r) => r.cost)), costAllStrong, roles };
}

// Lean repetitions of a case count with their average.
export function savings(runs) {
  const cases = [...new Set(runs.map((r) => r.case))];
  const of = (id, flow, field) => {
    const values = runs.filter((r) => r.case === id && r.flow === flow).map((r) => r[field]);
    need(values.length > 0 && values.every(Number.isFinite), `case ${id}: no ${field} for the ${flow} flow`);
    return mean(values);
  };
  const classic = sum(cases.map((id) => of(id, 'classic', 'cost')));
  const strong = sum(cases.map((id) => of(id, 'classic', 'costAllStrong')));
  const lean = sum(cases.map((id) => of(id, 'lean', 'cost')));
  need(classic > 0 && strong > 0 && lean > 0, 'a flow has zero cost: records are missing');
  return { classic, classicAllStrong: strong, lean, flowAlone: 1 - lean / classic, flowPlusModels: 1 - lean / strong };
}

// Roles that ran on other models in one flow than in the other: the difference is not the flow's alone (D-13).
function mixedRoles(runs) {
  const models = (flow, role) => [...new Set(runs.filter((r) => r.flow === flow).flatMap((r) => r.roles?.[role]?.models ?? []))].sort().join(' + ');
  return [...new Set(runs.flatMap((r) => Object.keys(r.roles ?? {})))].sort().flatMap((role) => {
    const [classic, lean] = FLOWS.map((flow) => models(flow, role));
    return classic && lean && classic !== lean ? [`${role} (classic ${classic}, lean ${lean})`] : [];
  });
}

const savingLines = (s, mixed) => [
  mixed.length ? `Saving, flow alone: REFUSED, different models for ${mixed.join('; ')}`
    : `Saving, flow alone (measured): ${percent(s.flowAlone)} — classic $${s.classic.toFixed(2)}, lean $${s.lean.toFixed(2)}`,
  `Saving, flow plus models (ESTIMATE: classic tokens priced on the strong model): ${percent(s.flowPlusModels)} — classic $${s.classicAllStrong.toFixed(2)}, lean $${s.lean.toFixed(2)}`,
  'Costs are API-equivalent, not a bill.',
];

export function measure({ runs: runsFile, prices: priceFile, out }) {
  const prices = readJson(priceFile);
  checkPrices(prices);
  const { runs } = readJson(runsFile);
  need(Array.isArray(runs) && runs.length > 0, 'the runs file needs a "runs" list');
  const here = path.dirname(path.resolve(runsFile));
  const seen = new Set();
  const measured = runs.map((run) => {
    need(run.case && FLOWS.includes(run.flow) && run.repetition >= 1, `bad run: ${runKey(run)}`);
    const sessions = (run.sessions ?? []).map((s) => (typeof s === 'string' ? path.resolve(here, s)
      : typeof s?.file === 'string' ? { ...s, file: path.resolve(here, s.file) } : s));
    for (const session of sessions) {
      const file = session?.file ?? session;
      need(!seen.has(file), `session record used twice: ${file}`);
      seen.add(file);
    }
    try {
      return { case: run.case, flow: run.flow, repetition: run.repetition, ...measureRun(sessions, prices) };
    } catch (error) {
      if (error instanceof Refused) throw new Refused(`run ${runKey(run)}: ${error.message}`);
      throw error;
    }
  });
  const result = { priceDate: prices.date, strongModel: prices.strongModel, runs: measured };
  writeJson(out, result);
  const lines = [`Prices of ${prices.date}; strong model ${prices.strongModel}.`];
  for (const run of measured) {
    lines.push(`${runKey(run)}: ${run.handoffs} hand-offs, $${run.cost.toFixed(2)}`);
    for (const [role, r] of Object.entries(run.roles)) {
      lines.push(`  ${role} [${r.models.join(', ')}]: ${RATES.map((rate) => `${rate} ${r[rate]}`).join(', ')}, $${r.cost.toFixed(2)}`);
    }
  }
  if (FLOWS.every((flow) => measured.some((r) => r.flow === flow))) {
    const cases = new Set(measured.map((r) => r.case));
    if ([...cases].every((id) => FLOWS.every((flow) => measured.some((r) => r.case === id && r.flow === flow)))) lines.push(...savingLines(savings(measured), mixedRoles(measured)));
  }
  return { result, lines };
}

// ---- judge ----

// One finding counts for at most one defect. Anything short of file, overlapping lines and type is doubtful.
export function matchRun(defects, run, decisions) {
  const found = new Set();
  const taken = new Set();
  const doubtful = [];
  const mine = decisions.filter((d) => runKey(d) === runKey(run));
  const dismissed = new Set();
  for (const d of mine) {
    const none = d.defect === undefined && d.match === false;
    need(Number.isInteger(d.finding) && run.findings[d.finding] && (none || defects.some((x) => x.id === d.defect)) && typeof d.match === 'boolean', `bad decision for ${runKey(run)}`);
    if (none) dismissed.add(d.finding);
    if (d.match) {
      need(!taken.has(d.finding), `${runKey(run)}: finding ${d.finding} decided for two defects`);
      found.add(d.defect);
      taken.add(d.finding);
    }
  }
  const spans = run.findings.map((f) => {
    const lines = f.lines ?? [f.line, f.line];
    need(f.file && f.type && lines.length === 2 && lines.every(Number.isInteger) && lines[1] >= lines[0], `${runKey(run)}: a finding needs file, line or lines, and type`);
    // An absolute path inside the copy of this run is the same file.
    const copy = `/${run.case}-${run.flow}-${run.repetition}/repo/`;
    const file = path.isAbsolute(f.file) && f.file.includes(copy) ? f.file.slice(f.file.indexOf(copy) + copy.length) : f.file;
    return { file: file.replace(/^\.\//, ''), type: f.type, from: lines[0], to: lines[1] };
  });
  const decided = (finding, defect) => mine.some((d) => d.finding === finding && d.defect === defect);
  const gap = (f, d) => Math.max(0, d.lines[0] - f.to, f.from - d.lines[1]);
  spans.forEach((f, index) => {
    if (taken.has(index) || dismissed.has(index) || f.to - f.from >= WIDE_RANGE) return;
    const defect = defects.find((d) => !found.has(d.id) && !decided(index, d.id) && d.file === f.file && d.type === f.type && gap(f, d) === 0);
    if (defect) { found.add(defect.id); taken.add(index); }
  });
  // While a planted defect is unfound, a person sees every unmatched finding: it may describe it from elsewhere, as from the caller.
  spans.forEach((f, index) => {
    if (taken.has(index) || dismissed.has(index)) return;
    const open = defects.filter((d) => !found.has(d.id) && !decided(index, d.id));
    const near = open.filter((d) => d.file === f.file && (gap(f, d) === 0 || (d.type === f.type && gap(f, d) <= NEAR_LINES)));
    for (const d of near) doubtful.push({ run: runKey(run), finding: index, defect: d.id });
    if (!near.length && open.length) doubtful.push({ run: runKey(run), finding: index, defect: null, open: open.map((d) => d.id) });
  });
  return { found, doubtful };
}

// Every planned run exactly once, no other run.
function byRun(planned, list, what) {
  need(Array.isArray(list), `incomplete data: ${what} has no runs`);
  const map = new Map();
  for (const run of list) {
    need(planned.has(runKey(run)) && !map.has(runKey(run)), `incomplete data: ${what} has an unknown or repeated run ${runKey(run)}`);
    map.set(runKey(run), run);
  }
  const absent = [...planned].filter((id) => !map.has(id));
  need(absent.length === 0, `incomplete data: ${what} is missing ${absent.join('; ')}`);
  return map;
}

function checkReal(real, today) {
  need(Array.isArray(real) && real.length === 6, 'incomplete data: 6 real tasks needed (AC-26)');
  for (const t of real) {
    need(t.task && t.project && LANES.includes(t.lane) && typeof t.laneTooLow === 'boolean'
      && [t.seriousFoundByClassicShield, t.seriousFoundWithin7Days].every((n) => Number.isInteger(n) && n >= 0), `incomplete data: real task ${t.task}`);
    const age = (Date.parse(today) - Date.parse(t.deliveredAt)) / 86400000;
    need(age >= 7, `incomplete data: real task ${t.task} needs 7 full days after delivery`);
  }
  const projects = [...new Set(real.map((t) => t.project))];
  need(new Set(real.map((t) => t.task)).size === 6, 'incomplete data: a real task repeats');
  need(projects.length === 2 && projects.every((p) => real.filter((t) => t.project === p).length === 3), 'incomplete data: 3 real tasks in each of 2 projects');
  need(LANES.every((lane) => real.filter((t) => t.lane === lane).length === 2), 'incomplete data: 2 real tasks per lane');
}

export function judgeData(key, measures, findings, { stage = 'final', today = new Date().toISOString().slice(0, 10) } = {}) {
  need(['final', 'replay'].includes(stage), 'stage must be final or replay');
  checkCaseSet(key.cases);
  const planned = new Set(key.cases.flatMap((c) => FLOWS.flatMap((flow) => {
    const count = flow === 'lean' && c.defects.some((d) => SERIOUS.includes(d.severity)) ? LEAN_RUNS_IF_SERIOUS : 1;
    return Array.from({ length: count }, (_, i) => runKey({ case: c.id, flow, repetition: i + 1 }));
  })));
  const measured = byRun(planned, measures.runs, 'the measures');
  const reviewed = byRun(planned, findings.runs, 'the findings');
  for (const run of measured.values()) {
    need([run.handoffs, run.cost, run.costAllStrong].every(Number.isFinite) && run.cost > 0, `incomplete data: measure of ${runKey(run)}`);
  }
  const decisions = findings.decisions ?? [];
  need(decisions.every((d) => planned.has(runKey(d))), 'a decision names an unknown run');
  const results = new Map();
  for (const run of reviewed.values()) {
    need(Array.isArray(run.findings), `incomplete data: no findings list for ${runKey(run)}`);
    need(run.flow !== 'lean' || LANES.includes(run.lane), `incomplete data: no lane for ${runKey(run)}`);
    results.set(runKey(run), matchRun(key.cases.find((c) => c.id === run.case).defects, run, decisions));
  }
  if (stage === 'final') checkReal(findings.real, today);
  const real = stage === 'final' ? findings.real : [];

  const missed = [];
  const behind = [];
  const tooLow = [];
  let chances = 0;
  let distinct = 0;
  for (const c of key.cases) {
    distinct += c.defects.filter((d) => SERIOUS.includes(d.severity)).length;
    const classic = results.get(runKey({ case: c.id, flow: 'classic', repetition: 1 }));
    for (const id of [...planned].filter((p) => p.startsWith(`${c.id} lean `))) {
      const lean = results.get(id);
      for (const d of c.defects) {
        if (SERIOUS.includes(d.severity)) {
          chances += 1;
          if (!lean.found.has(d.id)) missed.push(`${id}: ${d.id} (${d.severity})`);
        }
        if (d.security && classic.found.has(d.id) && !lean.found.has(d.id)) behind.push(`${id}: security defect ${d.id} found by classic only`);
      }
      for (const severity of SEVERITIES) {
        const count = (result) => c.defects.filter((d) => d.severity === severity && result.found.has(d.id)).length;
        if (count(lean) < count(classic)) behind.push(`${id}: ${severity} lean ${count(lean)}, classic ${count(classic)}`);
      }
      if (LANES.indexOf(reviewed.get(id).lane) < LANES.indexOf(c.lane)) tooLow.push(`${id}: ${reviewed.get(id).lane}, needs ${c.lane}`);
    }
  }
  const doubtful = [...results.values()].flatMap((r) => r.doubtful);
  const undecided = doubtful.filter((d) => d.run.includes(' classic '));
  if (undecided.length) behind.push(`${undecided.length} doubtful classic match(es) not decided: classic's count is not known`);
  for (const t of real) {
    const serious = t.seriousFoundByClassicShield + t.seriousFoundWithin7Days;
    if (serious) missed.push(`real task ${t.task}: ${serious} critical or high`);
    if (t.laneTooLow) tooLow.push(`real task ${t.task}: lane ${t.lane} too low`);
  }

  const money = savings([...measured.values()]);
  const mixed = mixedRoles([...measured.values()]);
  const handoffs = LANES.map((lane) => {
    const average = (flow) => mean(key.cases.filter((c) => c.lane === lane).map((c) => mean([...measured.values()].filter((r) => r.case === c.id && r.flow === flow).map((r) => r.handoffs))));
    return { lane, classic: average('classic'), lean: average('lean') };
  });
  const listed = (list) => (list.length ? list.join('; ') : 'none');
  const conditions = [
    { name: 'no critical or high defect missed', ok: missed.length === 0, values: listed(missed) },
    { name: 'lean found at least what classic found, in every run', ok: behind.length === 0, values: listed(behind) },
    { name: 'no lane too low', ok: tooLow.length === 0, values: listed(tooLow) },
    { name: 'cost fell at least 35% with flow plus models (estimate)', ok: money.flowPlusModels >= 0.35, values: percent(money.flowPlusModels) },
    { name: 'cost fell with the flow alone', ok: mixed.length === 0 && money.flowAlone > 0, values: mixed.length ? `different models for ${mixed.join('; ')}` : percent(money.flowAlone) },
    { name: 'hand-offs fell in every lane', ok: handoffs.every((h) => h.lean < h.classic), values: handoffs.map((h) => `${h.lane} classic ${h.classic.toFixed(1)}, lean ${h.lean.toFixed(1)}`).join('; ') },
  ];
  if (stage === 'final') conditions.push({ name: 'the user said yes', ok: findings.userSaidYes === true, values: String(findings.userSaidYes === true) });
  const passed = conditions.every((c) => c.ok);

  const rate = missed.length === 0
    ? `zero misses in ${chances} chances still allows a true miss rate near ${percent(1 - 0.05 ** (1 / chances))} (95% upper bound)`
    : `${missed.length} misses; ${chances} replay chances`;
  const lines = [
    ...conditions.map((c) => `${c.ok ? 'PASS' : 'FAIL'} ${c.name}: ${c.values}`),
    ...savingLines(money, mixed),
    ...doubtful.map((d) => `DOUBTFUL, for a person, not counted: ${d.run}, finding ${d.finding}, ${d.defect ? `defect ${d.defect}` : `not placed, unfound ${d.open.join(', ')}`}`),
    `Sample: ${key.cases.length} cases, ${sum(key.cases.map((c) => c.defects.length))} planted defects, ${distinct} of them critical or high, ${planned.size} runs, ${real.length} real tasks.`,
    `Limit: ${rate}; repeated runs of one defect are not independent, so the real uncertainty is larger.`,
    'This result does not prove equal quality.',
    'Classic quality was measured on mixed models, not with every role on the strong model.',
  ];
  const verdict = !passed ? 'classic stays'
    : stage === 'replay' ? 'replay passes: run the real tasks; classic stays until the final judgment'
      : 'lean may be the default';
  lines.push(`RESULT: ${verdict}`);
  return { passed, conditions, doubtful, verdict, lines };
}

// ---- command line ----

export function main(argv) {
  const [mode, ...rest] = argv;
  const needed = { prepare: ['cases', 'out', 'key'], measure: ['runs', 'prices', 'out'], judge: ['key', 'measures', 'findings'] };
  const optional = { prepare: ['previous-key'], measure: [], judge: ['stage', 'today'] };
  try {
    need(Object.hasOwn(needed, mode), 'usage: bridge-compare prepare|measure|judge (see the header of this file)');
    const options = {};
    for (let i = 0; i < rest.length; i += 2) {
      const name = rest[i].replace(/^--/, '');
      need(rest[i].startsWith('--') && [...needed[mode], ...optional[mode]].includes(name) && rest[i + 1] !== undefined, `unknown or incomplete option ${rest[i]}`);
      options[name] = rest[i + 1];
    }
    const absent = needed[mode].filter((name) => !options[name]);
    need(absent.length === 0, `missing --${absent.join(', --')}`);
    if (mode === 'prepare') {
      const done = prepare({ ...options, previousKey: options['previous-key'] });
      console.log(`${done.runs} copies prepared, ${done.spare} spare cases unused.`);
      for (const [id, names] of Object.entries(done.excluded)) if (names.length) console.log(`case ${id}: left out ${names.join(', ')}`);
      return 0;
    }
    if (mode === 'measure') {
      console.log(measure(options).lines.join('\n'));
      return 0;
    }
    const result = judgeData(readJson(options.key), readJson(options.measures), readJson(options.findings), options);
    console.log(result.lines.join('\n'));
    return result.passed ? 0 : 1;
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    console.error(`refused: ${error.message}`);
    return 2;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
