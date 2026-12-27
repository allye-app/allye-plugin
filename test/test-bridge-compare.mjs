// Made-up data only.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { judgeData, main, measure, measureRun, prepare } from '../scripts/bridge-compare.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'compare-'));
const json = (file, value) => fs.writeFileSync(file, JSON.stringify(value));
const script = fileURLToPath(new URL('../scripts/bridge-compare.mjs', import.meta.url));

const TYPES = ['injection', 'tenant-leak', 'permission', 'path-escape', 'secret-log'];
const fileOf = (i) => (i % 3 === 2 ? 'src/auth/login.js' : 'app.js'); // the lane script protects sign-in code
const caseSet = () => Array.from({ length: 8 }, (_, i) => ({
  id: `c${i}`, lane: ['small', 'normal', 'sensitive'][i % 3], protectedPath: i % 3 === 2,
  defects: [
    { id: `zz-serious-${i}`, severity: i % 2 ? 'high' : 'critical', security: true, type: TYPES[i % 5], file: fileOf(i), lines: [2, 2] },
    { id: `zz-minor-${i}`, severity: 'medium', security: false, type: 'lost-error', file: fileOf(i), lines: [30, 31] },
  ],
}));

// ---- prepare ----

function source() {
  const repo = tmp();
  const git = (...args) => {
    const done = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
    assert.equal(done.status, 0, done.stderr);
    return done.stdout.trim();
  };
  git('init', '-q');
  const lines = Array.from({ length: 40 }, (_, i) => `// line ${i + 1}`);
  fs.mkdirSync(path.join(repo, 'src/auth'), { recursive: true });
  for (const file of ['app.js', 'src/auth/login.js']) fs.writeFileSync(path.join(repo, file), `${lines.join('\n')}\n`);
  fs.writeFileSync(path.join(repo, '.env'), 'TOKEN=made-up\n');
  fs.writeFileSync(path.join(repo, '.npmrc'), 'token=made-up\n');
  git('add', '-A', '-f');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  const patches = Object.fromEntries(['app.js', 'src/auth/login.js'].map((file) => {
    fs.writeFileSync(path.join(repo, file), `${lines.join('\n').replace('// line 2\n', '// planted\n').replace('// line 30\n// line 31\n', '// planted too\n// and here\n')}\n`);
    const patch = `${git('diff')}\n`;
    git('checkout', '-q', '--', file);
    return [file, patch];
  }));
  fs.writeFileSync(path.join(repo, 'app.js'), `${lines.join('\n').replace('// line 2\n', '// finished solution\n')}\n`);
  git('commit', '-qam', 'finished');
  git('remote', 'add', 'origin', 'https://example.invalid/x.git');
  return { repo, git, base, patches, later: [git('rev-parse', 'HEAD'), git('rev-parse', 'HEAD^{tree}'), git('rev-parse', 'HEAD:app.js')] };
}

function prepared(edit = (cases) => cases) {
  const s = source();
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'spec.md'), 'Made-up spec.\n');
  fs.writeFileSync(path.join(dir, 'change.patch'), s.patches['app.js']);
  fs.writeFileSync(path.join(dir, 'login.patch'), s.patches['src/auth/login.js']);
  const cases = edit([...caseSet(), { ...caseSet()[0], id: 'spare1', spare: true }])
    .map((c) => ({ repo: s.repo, base: s.base, spec: 'spec.md', change: c.defects[0].file === 'app.js' ? 'change.patch' : 'login.patch', ...c }));
  json(path.join(dir, 'cases.json'), { cases });
  const out = path.join(dir, 'copies');
  const key = path.join(tmp(), 'key');
  return { ...s, dir, out, key, run: () => prepare({ cases: path.join(dir, 'cases.json'), out, key }) };
}

test('prepare: isolated copies, one per case, flow and repetition', () => {
  const p = prepared();
  assert.equal(p.run().runs, 24); // 8 cases x (1 classic + 2 lean)
  assert.equal(fs.readdirSync(p.out).length, 24);
  for (const name of fs.readdirSync(p.out)) {
    const repo = path.join(p.out, name, 'repo');
    const git = (...args) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
    assert.equal(git('remote').stdout, '', 'no remote');
    assert.equal(git('rev-list', '--all', '--count').stdout.trim(), '1', 'no later history');
    for (const oid of p.later) assert.notEqual(git('cat-file', '-e', oid).status, 0, 'later object readable');
    const objects = git('cat-file', '--batch-all-objects', '--batch').stdout;
    assert.ok(!objects.includes('finished solution') && !objects.includes('TOKEN=made-up'));
    assert.ok(!fs.existsSync(path.join(repo, '.env')) && !fs.existsSync(path.join(repo, '.npmrc')));
    const changed = fileOf(Number(name[1]));
    assert.match(fs.readFileSync(path.join(repo, changed), 'utf8'), /\/\/ planted/);
    assert.equal(git('status', '--porcelain').stdout, ` M ${changed}\n`);
    assert.equal(fs.readFileSync(path.join(p.out, name, 'spec.md'), 'utf8'), 'Made-up spec.\n');
  }
  const trace = spawnSync('grep', ['-rlaE', `zz-serious|zz-minor|key\\.json|${p.key}`, p.out], { encoding: 'utf8' });
  assert.equal(trace.stdout, '', 'trace of the key in a copy');
  const key = JSON.parse(fs.readFileSync(path.join(p.key, 'key.json')));
  assert.deepEqual(key.spare, [{ id: 'spare1', unused: true }]);
  assert.ok(!fs.readdirSync(p.out).some((name) => name.startsWith('spare1')));
});

test('prepare: refuses a key inside the copies, a weak case set, a reused case and an added .env', () => {
  const p = prepared();
  assert.throws(() => prepare({ cases: path.join(p.dir, 'cases.json'), out: p.out, key: path.join(p.out, 'k') }), /separate/);
  assert.throws(prepared((c) => c.slice(0, 7)).run, /at least 8/);
  assert.throws(prepared((c) => c.map((x) => ({ ...x, protectedPath: true }))).run, /outside protected paths/);
  p.run();
  assert.throws(() => prepare({ cases: path.join(p.dir, 'cases.json'), out: path.join(p.dir, 'again'), key: path.join(p.dir, 'k2'), previousKey: path.join(p.key, 'key.json') }), /unused cases/);
  const env = prepared();
  fs.appendFileSync(path.join(env.dir, 'change.patch'), 'diff --git a/.env.local b/.env.local\nnew file mode 100644\n--- /dev/null\n+++ b/.env.local\n@@ -0,0 +1 @@\n+A=1\n');
  assert.throws(env.run, /credential file/);
});

// One case edited, the others as they are.
const only = (id, edit) => (cases) => cases.map((c) => { if (c.id === id) edit(c); return c; });

test('prepare: a defect outside the change is refused, by file and by line', () => {
  const second = (change) => prepared(only('c0', (c) => Object.assign(c.defects[1], change))).run;
  assert.throws(second({ file: 'src/auth/login.js' }), /case c0: defect zz-minor-0 is not in the change: src\/auth\/login\.js/);
  for (const lines of [[15, 16], [6, 26], [35, 36]]) assert.throws(second({ lines }), /zz-minor-0 is not in the change: app\.js/, String(lines));
  for (const lines of [[5, 5], [27, 27], [34, 40]]) assert.equal(second({ lines })().runs, 24, String(lines)); // up to 3 lines away
});

test('prepare: a defect in a file that the change adds', () => {
  const p = prepared(only('c0', (c) => { c.defects[1].file = 'new.js'; c.defects[1].lines = [1, 1]; c.change = 'new.patch'; }));
  fs.writeFileSync(path.join(p.dir, 'new.patch'), `${p.patches['app.js'].trimEnd()}\ndiff --git a/new.js b/new.js\nnew file mode 100644\n--- /dev/null\n+++ b/new.js\n@@ -0,0 +1 @@\n+// new\n`);
  p.run();
  assert.equal(spawnSync('git', ['-C', path.join(p.out, 'c0-classic-1/repo'), 'status', '--porcelain'], { encoding: 'utf8' }).stdout, ' M app.js\n?? new.js\n');
});

test('prepare: protectedPath must be what the lane script says', () => {
  assert.throws(prepared(only('c2', (c) => { c.protectedPath = false; })).run, /case c2: protectedPath is false, but the lane script finds src\/auth\/login\.js: protected/);
  assert.throws(prepared(only('c0', (c) => { c.protectedPath = true; })).run, /case c0: protectedPath is true, but the lane script finds no protected path/);
});

test('prepare: a link that leaves the copy is refused, from the base and from the change', () => {
  for (const target of ['/etc/hostname', '../../key']) {
    const p = prepared((cases) => cases.map((c) => ({ ...c, change: 'link.patch' })));
    fs.writeFileSync(path.join(p.dir, 'link.patch'), `diff --git a/away b/away\nnew file mode 120000\n--- /dev/null\n+++ b/away\n@@ -0,0 +1 @@\n+${target}\n\\ No newline at end of file\n`);
    assert.throws(p.run, /symbolic link leaves the copy: away/, target);
    const b = prepared();
    fs.symlinkSync(target, path.join(b.repo, 'away'));
    b.git('add', 'away');
    b.git('commit', '-qm', 'link');
    const file = path.join(b.dir, 'cases.json');
    const { cases } = JSON.parse(fs.readFileSync(file));
    json(file, { cases: cases.map((c) => ({ ...c, base: b.git('rev-parse', 'HEAD') })) });
    assert.throws(b.run, /symbolic link leaves the copy: away/, target);
  }
});

test('prepare: a copy that names the key folder or the case file is refused', () => {
  for (const secret of [(p) => p.key, (p) => path.join(p.dir, 'cases.json')]) {
    const p = prepared();
    fs.appendFileSync(path.join(p.dir, 'spec.md'), `See ${secret(p)}\n`);
    assert.throws(p.run, /case c0: spec\.md names the key folder or the case file/);
    assert.ok(!fs.existsSync(p.key));
  }
});

// ---- measure ----

const PRICES = { date: '2027-01-01', strongModel: 'strong', models: {
  strong: { input: 4, cacheWrite5m: 5, cacheWrite1h: 8, cacheRead: 1, output: 20 },
  balanced: { input: 2, cacheWrite5m: 3, cacheWrite1h: 4, cacheRead: 0.5, output: 10 },
} };
const usage = (output) => ({ input_tokens: 1000000, output_tokens: output, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 });
const answer = (id, model, content = [], stop = 'end_turn', output = 100000) => ({ type: 'assistant', message: { id, model, usage: usage(output), content, stop_reason: stop } });
const call = (id, name) => ({ type: 'tool_use', id, name, input: {} });
const result = (id, toolUseResult) => ({ type: 'user', toolUseResult, message: { content: [{ type: 'tool_result', tool_use_id: id }] } });
const lines = (file, entries) => fs.writeFileSync(file, entries.map((e) => JSON.stringify(e)).join('\n'));

// One dispatch, one resume, one refused call, one answer split over two lines.
function session(dir = tmp()) {
  const file = path.join(dir, 's1.jsonl');
  fs.mkdirSync(path.join(dir, 's1', 'subagents'), { recursive: true });
  lines(file, [
    answer('m1', 'strong', [], 'tool_use', 1),
    answer('m1', 'strong', [call('t1', 'Agent')], 'tool_use'),
    result('t1', { agentId: 'a1' }),
    answer('m2', 'strong', [call('t2', 'SendMessage'), call('t3', 'Agent')], 'tool_use'),
    result('t2', { success: true, resumedAgentId: 'a1' }),
    result('t3', 'Error: refused'),
    answer('m3', 'strong'),
  ]);
  json(path.join(dir, 's1', 'subagents', 'agent-a1.meta.json'), { agentType: 'allye:bridge-pilot', toolUseId: 't1' });
  lines(path.join(dir, 's1', 'subagents', 'agent-a1.jsonl'), [answer('n1', 'balanced')]);
  return { file, agent: path.join(dir, 's1', 'subagents', 'agent-a1.jsonl') };
}

test('measure: tokens and cost per role, hand-offs', () => {
  const run = measureRun([session().file], PRICES);
  assert.equal(run.handoffs, 2);
  assert.equal(run.roles.coordinator.output, 300000);
  assert.equal(run.roles.coordinator.cost, 18); // 3 x (4 + 2)
  assert.equal(run.roles['bridge-pilot'].cost, 3);
  assert.equal(run.cost, 21);
  assert.equal(run.costAllStrong, 24);
});

test('measure: missing or partial records are an error, never zero', () => {
  const broken = (edit, expected) => {
    const s = session();
    edit(s);
    assert.throws(() => measureRun([s.file], PRICES), expected);
  };
  broken((s) => fs.rmSync(s.agent), /missing record/);
  broken((s) => fs.rmSync(path.dirname(s.agent), { recursive: true }), /missing subagent record/);
  broken((s) => fs.appendFileSync(s.file, '\n{"type":"assi'), /partial record/);
  broken((s) => lines(s.agent, [answer('n1', 'balanced', [], 'tool_use')]), /did not end/);
  broken((s) => lines(s.file, [answer('m1', 'strong', [call('t9', 'Agent')], 'tool_use'), answer('m2', 'strong')]), /no result/);
  broken((s) => lines(s.agent, [answer('n1', 'unpriced')]), /no price/);
  assert.throws(() => measureRun([], PRICES), /no session/);
});

test('measure: writes both savings, the second as an estimate', () => {
  const dir = tmp();
  json(path.join(dir, 'prices.json'), PRICES);
  const runs = ['classic', 'lean'].map((flow) => ({ case: 'c0', flow, repetition: 1, sessions: [session(tmp()).file] }));
  json(path.join(dir, 'runs.json'), { runs });
  const { lines: out } = measure({ runs: path.join(dir, 'runs.json'), prices: path.join(dir, 'prices.json'), out: path.join(dir, 'm.json') });
  assert.ok(out.some((l) => l.startsWith('Saving, flow alone (measured): 0.0%')));
  assert.ok(out.some((l) => l.includes('flow plus models (ESTIMATE') && l.includes('12.5%')));
  json(path.join(dir, 'runs.json'), { runs: [runs[0], { ...runs[1], sessions: runs[0].sessions }] });
  assert.throws(() => measure({ runs: path.join(dir, 'runs.json'), prices: path.join(dir, 'prices.json'), out: path.join(dir, 'm.json') }), /used twice/);
});

// ---- judge ----

const finding = (d) => ({ file: d.file, lines: d.lines, type: d.type });

function good() {
  const key = { cases: caseSet() };
  const measures = { runs: [] };
  const findings = { runs: [], userSaidYes: true, real: [] };
  for (const c of key.cases) {
    for (const [flow, repetition] of [['classic', 1], ['lean', 1], ['lean', 2]]) {
      const lean = flow === 'lean';
      measures.runs.push({ case: c.id, flow, repetition, handoffs: lean ? 3 : 9, cost: lean ? 5 : 8, costAllStrong: lean ? 6 : 10 });
      findings.runs.push({ case: c.id, flow, repetition, ...(lean && { lane: c.lane }), findings: c.defects.map(finding) });
    }
  }
  ['small', 'small', 'normal', 'normal', 'sensitive', 'sensitive'].forEach((lane, i) => findings.real.push(
    { task: `t${i}`, project: i % 2 ? 'a' : 'b', lane, deliveredAt: '2027-01-01', seriousFoundByClassicShield: 0, seriousFoundWithin7Days: 0, laneTooLow: false }));
  return { key, measures, findings };
}
const judge = (d, options) => judgeData(d.key, d.measures, d.findings, { today: '2027-02-01', ...options });
const review = (d, id, flow, repetition = 1) => d.findings.runs.find((r) => r.case === id && r.flow === flow && r.repetition === repetition);
const money = (d, flow, values) => d.measures.runs.filter((r) => r.flow === flow).forEach((r) => Object.assign(r, values));

test('judge: all conditions met, with the limits printed', () => {
  const r = judge(good());
  assert.equal(r.verdict, 'lean may be the default');
  const text = r.lines.join('\n');
  for (const part of ['Sample: 8 cases, 16 planted defects', 'near 17.1%', 'does not prove equal quality', 'mixed models', 'ESTIMATE', '50.0%', '37.5%']) assert.ok(text.includes(part), part);
});

const alone = {
  'no critical or high defect missed': [
    (d) => { for (const flow of [['classic'], ['lean', 2]]) review(d, 'c0', ...flow).findings.shift(); review(d, 'c0', 'lean').findings.shift(); },
    (d) => { d.findings.real[0].seriousFoundWithin7Days = 1; },
    (d) => { d.findings.real[0].seriousFoundByClassicShield = 1; },
  ],
  'lean found at least what classic found, in every run': [(d) => { review(d, 'c1', 'lean', 2).findings.pop(); }],
  'no lane too low': [(d) => { review(d, 'c2', 'lean', 2).lane = 'normal'; }, (d) => { d.findings.real[5].laneTooLow = true; }],
  'cost fell at least 35% with flow plus models (estimate)': [(d) => money(d, 'lean', { cost: 7 })],
  'cost fell with the flow alone': [(d) => money(d, 'classic', { cost: 5 })],
  'hand-offs fell in every lane': [(d) => d.measures.runs.filter((r) => r.case === 'c2' || r.case === 'c5').filter((r) => r.flow === 'lean').forEach((r) => { r.handoffs = 9; })],
  'the user said yes': [(d) => { d.findings.userSaidYes = false; }, (d) => { delete d.findings.userSaidYes; }],
};

for (const [name, edits] of Object.entries(alone)) {
  test(`judge: "${name}" alone keeps classic`, () => {
    for (const edit of edits) {
      const d = good();
      edit(d);
      const r = judge(d);
      assert.deepEqual(r.conditions.filter((c) => !c.ok).map((c) => c.name), [name]);
      assert.equal(r.verdict, 'classic stays');
    }
  });
}

test('judge: a security defect classic found and lean missed, at any severity', () => {
  const d = good();
  for (const run of d.findings.runs) if (run.case === 'c0') run.findings = run.findings.slice(0, 1);
  d.key.cases[0].defects[1].security = true;
  review(d, 'c0', 'classic').findings = d.key.cases[0].defects.map(finding);
  const parity = judge(d).conditions[1];
  assert.ok(!parity.ok && parity.values.includes('security defect zz-minor-0'));
});

test('judge: a doubtful match is listed, never counted, until a person decides', () => {
  const d = good();
  review(d, 'c0', 'lean').findings[0].type = 'wrong-boundary';
  let r = judge(d);
  assert.ok(!r.conditions[0].ok);
  assert.deepEqual(r.doubtful, [{ run: 'c0 lean 1', finding: 0, defect: 'zz-serious-0' }]);
  assert.ok(r.lines.some((l) => l.startsWith('DOUBTFUL')));
  d.findings.decisions = [{ case: 'c0', flow: 'lean', repetition: 1, finding: 0, defect: 'zz-serious-0', match: true }];
  assert.ok(judge(d).passed);
  // undecided on the classic side: its count is unknown, so lean is not allowed
  const c = good();
  review(c, 'c0', 'classic').findings[0].type = 'other';
  assert.equal(judge(c).verdict, 'classic stays');
  // a whole-file range and another file never match by themselves
  const w = good();
  review(w, 'c0', 'lean').findings = [{ file: 'app.js', lines: [1, 400], type: TYPES[0] }, { file: 'other.js', line: 30, type: 'lost-error' }];
  assert.ok(!judge(w).conditions[0].ok);
});

test('judge: incomplete data is refused', () => {
  const edits = [
    (d) => d.measures.runs.pop(),
    (d) => d.findings.runs.pop(),
    (d) => d.findings.runs.push(d.findings.runs[0]),
    (d) => { delete review(d, 'c0', 'lean').lane; },
    (d) => { delete d.findings.runs[0].findings; },
    (d) => { delete d.measures.runs[0].handoffs; },
    (d) => { d.measures.runs[0].cost = 0; },
    (d) => d.findings.real.pop(),
    (d) => { d.findings.real[0].deliveredAt = '2027-01-30'; },
    (d) => { delete d.findings.real[0].seriousFoundWithin7Days; },
    (d) => d.key.cases.pop(),
  ];
  for (const edit of edits) {
    const d = good();
    edit(d);
    assert.throws(() => judge(d), /incomplete data|AC-25/);
  }
});

test('judge: the replay stage needs no real tasks and never allows the default', () => {
  const d = good();
  delete d.findings.real;
  delete d.findings.userSaidYes;
  assert.match(judge(d, { stage: 'replay' }).verdict, /replay passes.*classic stays/);
});

test('command line: exit codes', () => {
  const dir = tmp();
  const d = good();
  for (const name of ['key', 'measures', 'findings']) json(path.join(dir, `${name}.json`), d[name]);
  const args = ['judge', ...['key', 'measures', 'findings'].flatMap((n) => [`--${n}`, path.join(dir, `${n}.json`)]), '--today', '2027-02-01'];
  const cli = (a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
  assert.equal(cli(args).status, 0);
  json(path.join(dir, 'findings.json'), { ...d.findings, userSaidYes: false });
  assert.equal(cli(args).status, 1);
  assert.equal(cli(['judge']).status, 2);
  assert.equal(typeof main, 'function');
});

test('measure: the one-hour cache price and the long-context price', () => {
  const file = path.join(tmp(), 's.jsonl');
  const entry = answer('m1', 'strong');
  entry.message.usage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 2000000, cache_creation: { ephemeral_1h_input_tokens: 1000000 }, cache_read_input_tokens: 0 };
  lines(file, [entry]);
  assert.equal(measureRun([file], PRICES).cost, 13); // 1M at 5 and 1M at 8
  const long = { ...PRICES, models: { strong: { ...PRICES.models.strong, longContext: { above: 1500000, input: 9, cacheWrite5m: 10, cacheWrite1h: 16, cacheRead: 2, output: 30 } } } };
  assert.equal(measureRun([file], long).cost, 26);
});

test('measure: hand-offs made by subagents count', () => {
  const s = session();
  const sub = path.join(path.dirname(s.agent), 'agent-a2');
  lines(s.agent, [answer('n1', 'balanced', [call('u1', 'Agent')], 'tool_use'), result('u1', { agentId: 'a2' }), answer('n2', 'balanced')]);
  json(`${sub}.meta.json`, { agentType: 'helper', toolUseId: 'u1' });
  lines(`${sub}.jsonl`, [answer('o1', 'balanced')]);
  assert.equal(measureRun([s.file], PRICES).handoffs, 3);
});

test('measure: a review in a separate session is one hand-off to its role, and its record must exist', () => {
  const dir = tmp();
  const review = path.join(dir, 'review.jsonl');
  lines(review, [answer('r1', 'balanced')]);
  json(path.join(dir, 'prices.json'), PRICES);
  const options = { runs: path.join(dir, 'runs.json'), prices: path.join(dir, 'prices.json'), out: path.join(dir, 'm.json') };
  const runs = (file) => json(options.runs, { runs: [{ case: 'c0', flow: 'lean', repetition: 1, sessions: [session(tmp()).file, { file, role: 'bridge-shield' }] }] });
  runs('review.jsonl');
  const [run] = measure(options).result.runs;
  assert.equal(run.handoffs, 3);
  assert.equal(run.roles['bridge-shield'].cost, 3);
  assert.equal(run.roles.coordinator.cost, 18);
  runs('gone.jsonl');
  assert.throws(() => measure(options), /missing record: .*gone\.jsonl/);
});

test('measure: each resume of a separate review session is a hand-off', () => {
  const file = path.join(tmp(), 'review.jsonl');
  const prompt = (content, more) => ({ type: 'user', message: { content }, ...more });
  const count = (...entries) => { lines(file, entries); return measureRun([{ file, role: 'bridge-shield' }], PRICES).handoffs; };
  const [first, second] = [answer('r1', 'balanced'), answer('r2', 'balanced')];
  assert.equal(count(prompt('review'), first), 1);
  assert.equal(count(prompt('review'), first, prompt([{ type: 'text', text: 'second look' }]), second), 2);
  // One prompt can be several entries; results, summaries and notes of the program are no prompt.
  assert.equal(count(prompt('review', { promptId: 'a' }), prompt('a file', { promptId: 'a' }), first,
    result('t1', {}), prompt('skill text', { isMeta: true }), prompt('summary', { isCompactSummary: true }),
    prompt('<task-notification>done</task-notification>'), prompt('<local-command-stdout>x</local-command-stdout>'), second), 1);
  lines(file, [prompt('go'), first, prompt('go on'), second]);
  assert.equal(measureRun([file], PRICES).handoffs, 0, 'the user talking to the coordinator is none');
});

test('judge: "flow alone" is refused when a role ran on different models, naming the role', () => {
  const d = good();
  for (const run of d.measures.runs) run.roles = { 'bridge-pilot': { models: ['balanced'] }, 'bridge-shield': { models: [run.flow === 'lean' ? 'balanced' : 'strong'] } };
  const r = judge(d);
  assert.deepEqual(r.conditions.filter((c) => !c.ok).map((c) => c.name), ['cost fell with the flow alone']);
  const text = r.lines.join('\n');
  assert.match(text, /flow alone: REFUSED, different models for bridge-shield \(classic strong, lean balanced\)/);
  assert.ok(!text.includes('bridge-pilot') && !text.includes('(measured)'));
});

test('judge: a finding elsewhere is listed while a defect is unfound, and an absolute path inside the copy matches', () => {
  const d = good();
  review(d, 'c0', 'classic').findings = [{ file: 'caller.js', line: 7, type: 'injection' }, finding(d.key.cases[0].defects[1])];
  let r = judge(d);
  assert.deepEqual(r.doubtful, [{ run: 'c0 classic 1', finding: 0, defect: null, open: ['zz-serious-0'] }]);
  assert.ok(r.lines.some((l) => l.includes('finding 0, not placed, unfound zz-serious-0')));
  assert.equal(r.verdict, 'classic stays'); // undecided on the classic side
  d.findings.decisions = [{ case: 'c0', flow: 'classic', repetition: 1, finding: 0, match: false }];
  r = judge(d);
  assert.deepEqual(r.doubtful, []);
  assert.ok(r.passed);
  const a = good();
  review(a, 'c0', 'lean').findings[0].file = '/tmp/x/copies/c0-lean-1/repo/app.js';
  assert.ok(judge(a).passed);
  review(a, 'c0', 'lean').findings[0].file = '/elsewhere/app.js';
  assert.equal(judge(a).doubtful.length, 1);
});

test('judge: a "not a match" decision counts nothing and ends the doubt', () => {
  const d = good();
  review(d, 'c0', 'lean').findings[0].type = 'wrong-boundary';
  d.findings.decisions = [{ case: 'c0', flow: 'lean', repetition: 1, finding: 0, defect: 'zz-serious-0', match: false }];
  const r = judge(d);
  assert.deepEqual(r.doubtful, []);
  assert.ok(!r.conditions[0].ok && r.conditions[0].values.includes('zz-serious-0'));
});

test('judge: a dismissed finding is not found, even when file, lines and type match', () => {
  const d = good();
  d.findings.decisions = [{ case: 'c0', flow: 'lean', repetition: 1, finding: 0, match: false }];
  const r = judge(d);
  assert.ok(!r.conditions[0].ok && r.conditions[0].values.includes('c0 lean 1: zz-serious-0'));
  assert.deepEqual(r.doubtful, []);
});

test('judge: two real tasks per lane', () => {
  const d = good();
  d.findings.real[2].lane = 'small';
  assert.throws(() => judge(d), /2 real tasks per lane/);
});

test('prepare: nothing inside the plugin repository, also not in its ignored missions folder', () => {
  const plugin = tmp();
  fs.mkdirSync(path.join(plugin, 'scripts'));
  const copy = path.join(plugin, 'scripts', 'bridge-compare.mjs');
  fs.copyFileSync(script, copy);
  fs.mkdirSync(path.join(plugin, 'install'));
  fs.copyFileSync(path.join(path.dirname(script), '..', 'install', 'bridge-check.mjs'), path.join(plugin, 'install', 'bridge-check.mjs'));
  assert.equal(spawnSync('git', ['-C', plugin, 'init', '-q']).status, 0);
  const away = tmp();
  const run = (cases, out = path.join(away, 'copies'), key = path.join(tmp(), 'key')) => {
    fs.mkdirSync(path.dirname(cases), { recursive: true });
    json(cases, { cases: [] });
    return spawnSync(process.execPath, [copy, 'prepare', '--cases', cases, '--out', out, '--key', key], { encoding: 'utf8' }).stderr;
  };
  const outside = path.join(away, 'cases.json');
  const mission = path.join(plugin, '.allye', 'missions', 'm', 'cases.json');
  assert.match(run(outside, path.join(plugin, 'copies')), /--out must be outside the plugin repository/);
  assert.match(run(outside, undefined, path.join(plugin, '.allye', 'missions', 'key')), /--key must be outside the plugin repository/);
  assert.match(run(path.join(plugin, 'cases.json')), /the case file must be outside/);
  fs.writeFileSync(path.join(plugin, '.git', 'info', 'exclude'), '.allye/missions/\n');
  assert.match(run(mission), /the case file must be outside the plugin repository/); // ignored by git, still refused
  assert.match(run(outside), /AC-25/); // accepted: it fails later, on the empty case set
});
