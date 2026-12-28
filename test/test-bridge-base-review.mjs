import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../skills/bridge/references/base-review.md', import.meta.url), 'utf8');
const proof = readFileSync(new URL('../skills/bridge/references/base-review-proof.md', import.meta.url), 'utf8');
const harnesses = ['Claude Code', 'Codex', 'OpenCode', 'Pi', 'OMP'];
const results = ['works', 'does not work', 'not tested'];
const rows = doc
  .split('\n')
  .filter((line) => line.startsWith('|'))
  .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
  .filter(([name]) => name !== 'Harness' && !/^-+$/.test(name))
  .flatMap(([names, result, version, way]) => names.split(', ').map((name) => ({ name, result, version, way })));

test('every supported harness has exactly one row, and no other harness has one', () => {
  assert.deepEqual(rows.map((row) => row.name).sort(), [...harnesses].sort());
});

test('every row has one of the three results', () => {
  for (const row of rows) assert.ok(results.includes(row.result), `${row.name}: "${row.result}"`);
});

test('a works row has a tested version and an exact way', () => {
  for (const row of rows.filter((r) => r.result === 'works')) {
    assert.match(row.version, /\d+\.\d+/, `${row.name}: no version`);
    assert.ok(row.way && !row.way.startsWith('none'), `${row.name}: no way`);
  }
});

test('anything but works stops and asks the user', () => {
  assert.match(doc, /Anything but `works` means: stop and ask the user\./);
});

test('a patch version counts, another major or minor does not', () => {
  assert.match(doc, /Another major or minor version is `not tested`; a different patch version counts\./);
});

test('Claude Code uses a separate session, never a subagent of the current one', () => {
  const claude = rows.find((row) => row.name === 'Claude Code');
  assert.match(claude.way, /separate session.*base checkout/);
  assert.match(doc, /a subagent of the current session does not work/);
});

test('the packet comes from the script, and the reviewer gets as data what it cannot open', () => {
  assert.match(doc, /^3\. `check packet --repo <repo> --base <base> --commit <commit> --brief <file> --out <M>\/packet-<role>\.md --receipt <file> --sha <sha>`, with `--file <path>` for spec and tasks, each staged page, each ignored file the mission changed\./m);
  assert.match(doc, /Do not let the reviewer open the changed folder: quote with `--file` what the packet names as not quoted, or call it not reviewed\. The reviewer cannot compute a sha256/);
});

test('every option of the packet command exists in the script', () => {
  const script = readFileSync(new URL('../install/bridge-check.mjs', import.meta.url), 'utf8');
  const flags = script.match(/rest\[i\]\.match\(\/\^--\(([^)]+)\)/)[1].split('|');
  assert.ok(/^  (async )?packet\(/m.test(script), "the script has no packet mode");
  for (const [, flag] of doc.match(/`check packet[^`]*`/)[0].matchAll(/--([a-z-]+)/g)) assert.ok(flags.includes(flag), flag);
});

test('the Claude Code way gives the reviewer only the tools of its crew agent', () => {
  const way = rows.find((row) => row.name === 'Claude Code').way;
  assert.match(way, /`claude -p --strict-mcp-config --plugin-dir <plugin> --add-dir <plugin>\/skills --model <model> --effort <effort> --agent allye:bridge-shield` \(Reviewer: `allye:bridge-inspector`\)/);
  assert.match(doc, /Allye is not reachable there\./);
  assert.match(proof, /list its instruction files and tools\./);
  assert.match(proof, /only the crew agent's tools\./);
});

test('S-09: the Claude Code way names the resolved model, never the agent file alias', () => {
  const way = rows.find((row) => row.name === 'Claude Code').way;
  assert.match(way, /--model <model> --effort <effort> --agent/);
  assert.match(doc, /`<model>`: the role's `pass` \(on `upWhen`, `up\.pass`; `agent: general`: the current model's id\)\. Its alias checks apply too\./);
});

test('S-12 / R-06: the session runs with the effort of the shown line', () => {
  assert.match(doc, /`<effort>`: its `passEffort`, else its `effort` \(`upWhen`: `up`'s\); none: no `--effort`\./);
});

test('S-11 / R-05: the proof checks the model of the session', () => {
  assert.match(proof, /^- Test: started as in the table, [^\n]*The session's model must be `<model>`\.$/m);
});

test('the file is under 3,000 characters', () => {
  assert.ok(doc.length < 3000, `${doc.length} characters`);
});
