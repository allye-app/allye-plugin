// Static checks of the CI workflows (release hardening) and the LICENSE packaging.
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

// Parser assumptions (kept deliberately simple): jobs are indented by exactly two
// spaces under a top-level `jobs:`, job keys (needs, permissions, outputs) by four,
// and `needs` is a single line (`needs: x` or `needs: [x, y]`). Reformatting the
// workflows outside these rules makes this test fail loudly rather than pass silently.

// Split the text under the top-level `jobs:` key into { name: bodyText }.
function parseJobs(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  const jobs = {};
  if (start < 0) return jobs;
  let cur = null;
  for (const l of lines.slice(start + 1)) {
    if (/^\S/.test(l)) break;
    const m = /^  ([A-Za-z0-9_-]+):\s*$/.exec(l);
    if (m) { cur = m[1]; jobs[cur] = []; continue; }
    if (cur) jobs[cur].push(l);
  }
  return Object.fromEntries(Object.entries(jobs).map(([k, v]) => [k, v.join('\n')]));
}

function needsOf(body) {
  const m = /^ {4}needs:\s*(.+)$/m.exec(body);
  if (!m) return [];
  return m[1].replace(/[\[\]]/g, '').split(',').map((x) => x.trim()).filter(Boolean);
}

// The release publishes a staged copy, not the package folder: every entry of `files` must be copied into it.
const opencodeFiles = JSON.parse(read('packages/allye-opencode/package.json')).files;
function unstaged(text) {
  const staged = (/^ *cp -R (.+) \S*out\/allye-opencode\/$/m.exec(text)?.[1] ?? '').split(' ');
  return opencodeFiles.filter((f) => !staged.includes(f));
}

const PACKAGES = { 'publish-opencode': JSON.parse(read('packages/allye-opencode/package.json')).name, 'publish-pi': JSON.parse(read('package.json')).name };
/** The step that refuses a version, without its indentation. */
const guardStep = (job) => /- name: Refuse a version below 5[^\n]*\n {8}if: steps\.version\.outputs\.changed == 'true'\n {8}env:\n {10}VERSION: [^\n]*steps\.version\.outputs\.local[^\n]*\n {10}SHA: [^\n]*\n {8}run: \|\n((?: {10}.*(?:\n|$)|\n)+)/.exec(job)?.[1].replace(/^ {10}/gm, '').trimEnd();

function checkRelease(text) {
  const errs = [];
  const bad = (c, msg) => { if (!c) errs.push(msg); };
  const jobs = parseJobs(text);
  const names = Object.keys(jobs);
  const publish = names.filter((n) => n.startsWith('publish-'));
  const build = names.filter((n) => n.startsWith('build-'));
  bad(/^permissions:\s*\n\s+contents:\s*read/m.test(text), 'top-level permissions contents: read');
  bad(!/^ {2}(contents|id-token):\s*write/m.test(text), 'no top-level write permissions');
  bad(!/npm@latest/.test(text), 'no npm@latest');
  bad(!/pull_request_target/.test(text), 'no pull_request_target');
  bad(!/secrets:\s*inherit/.test(text), 'no secrets: inherit');
  bad(jobs.release && needsOf(jobs.release).length === 0, 'release needs nothing');
  bad(publish.length >= 2 && build.length >= 1, 'publish-* and build-* jobs exist');
  for (const n of [...publish, ...build]) bad(needsOf(jobs[n]).includes('release'), `${n} needs release`);
  for (const [n, b] of Object.entries(jobs)) {
    const idw = /id-token:\s*write/.test(b);
    const cw = /contents:\s*write/.test(b);
    bad(!idw || n.startsWith('publish-'), `id-token: write only in publish-* (${n})`);
    bad(!cw || n === 'release', `contents: write only in release (${n})`);
    if (idw) {
      bad(!/\b(bun|npm ci|npm install(?! -g npm@)|yarn|pnpm)\b/.test(b.replace(/npm install -g npm@\d+\.\d+\.\d+/g, '')) &&
        !/setup-bun/.test(b) && !/run build/.test(b), `no build/install step in id-token job (${n})`);
      bad(/npm install -g npm@\d+\.\d+\.\d+/.test(b), `pinned npm in ${n}`);
      for (const m of b.matchAll(/npm publish[^\n]*/g)) bad(/--ignore-scripts/.test(m[0]), `npm publish uses --ignore-scripts in ${n}`);
    }
  }
  for (const n of publish) bad(/^ {4}environment: npm$/m.test(jobs[n]), `${n} runs in the environment npm`);
  for (const n of publish) {
    for (const co of b_checkouts(jobs[n])) {
      bad(/persist-credentials:\s*false/.test(co), `${n} checkout persist-credentials: false`);
      bad(/ref:\s*\$\{\{\s*needs\.release\.outputs\.sha\s*\}\}/.test(co), `${n} checkout uses release sha`);
    }
  }
  for (const n of build) {
    for (const co of b_checkouts(jobs[n])) {
      bad(/persist-credentials:\s*false/.test(co), `${n} checkout persist-credentials: false`);
      bad(/needs\.release\.outputs\.sha/.test(co), `${n} checkout uses release sha`);
    }
  }
  const GUARD = "if: github.event_name == 'push' && github.ref == 'refs/heads/main'";
  for (const n of ['build-opencode', 'publish-opencode', 'publish-pi']) {
    bad(jobs[n] && jobs[n].includes(GUARD), `main push guard on ${n}`);
  }
  bad(!/write-all/.test(text), 'no write-all');
  bad(!jobs.test && !/needs:\s*test\b/.test(text), 'no test job on the runner (tests run locally)');
  const relCo = b_checkouts(jobs.release || '');
  bad(relCo.length > 0 && relCo.every((c) => /persist-credentials:\s*false/.test(c)), 'release checkout persist-credentials: false');
  const up = /upload-artifact@[^\n]*\n(?:[^\n]*\n)*?\s+name:\s*(\S+)/.exec(text);
  const down = /download-artifact@[^\n]*\n(?:[^\n]*\n)*?\s+name:\s*(\S+)/.exec(text);
  bad(up && down && up[1] === down[1], 'upload and download artifact names match');
  bad(/retention-days:\s*\d+/.test(jobs['build-opencode'] || ''), 'artifact retention-days set');
  const po = jobs['publish-opencode'] || '';
  bad(po !== '', 'publish-opencode exists');
  for (const [n, name] of Object.entries(PACKAGES)) {
    const b = jobs[n] || '', views = [...b.matchAll(/npm view (\S+) version/g)].map((m) => m[1]);
    bad(views.length === 1 && views[0] === name, `${n} asks npm for ${name}`);
    bad(b.includes(`test "$(jq -r '.name' package.json)" = "${name}"`) && /\.repository\.url[^\n]*'devshire-inc\/allye-plugin'/.test(b), `${n} asserts package name and repository`);
    const guard = b.indexOf('- name: Refuse a version below 5'), publish = b.indexOf('npm publish');
    bad(guard > 0 && guard < publish && guardStep(b) === guardStep(jobs['publish-pi'] || '') && /SHA: \$\{\{ needs\.release\.outputs\.sha \}\}/.test(b), `${n} refuses a wrong major version or tag before it publishes`);
  }
  bad(/^concurrency:\s*\n\s+group:\s*release\s*\n\s+cancel-in-progress:\s*false\s*$/m.test(text), 'concurrency group release, cancel-in-progress false');
  bad(/outputs:\s*\n\s+sha:/.test(jobs.release || ''), 'release exposes sha output');
  bad(!/npm (install|i) (-g|--global)[^\n]*semantic-release/.test(text), 'no global semantic-release install');
  bad(/npm ci --ignore-scripts --include=dev --prefix release\b/.test(jobs.release || ''), 'release job installs with npm ci --ignore-scripts --include=dev --prefix release');
  bad(/\.\/release\/node_modules\/\.bin\/semantic-release/.test(jobs.release || ''), 'release job runs semantic-release from release/node_modules');
  bad(!/npx semantic-release/.test(text), 'no npx semantic-release');
  for (const m of text.matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)) {
    if (m[1].startsWith('./')) continue;
    bad(/@[0-9a-f]{40}$/.test(m[1]), `uses pinned to SHA: ${m[1]}`);
  }
  bad(unstaged(text).length === 0, `the staged allye-opencode copy lacks ${unstaged(text).join(', ')}`);
  return errs;
}

function b_checkouts(body) {
  return [...body.matchAll(/uses:\s*actions\/checkout@[^\n]*\n((?:\s{8,}.*\n?)*)/g)].map((m) => m[0]);
}

let failed = 0;
const report = (name, errs) => {
  if (errs.length) { failed++; console.error(`FAIL ${name}: ${errs.join('; ')}`); } else console.log(`ok ${name}`);
};

const release = read('.github/workflows/auto-release.yml');
report('auto-release.yml', checkRelease(release));

// Self-check: mutated copies must fail, so the checks are not vacuous.
const mutations = [
  ['a folder left out of the staged copy', release.replace(' install crew ', ' install ')],
  ['npm@latest', release.replace('npm@11.19.0', 'npm@latest')],
  ['unpinned uses', release.replace(/(actions\/checkout)@[0-9a-f]{40} # v4/, '$1@v4')],
  ['id-token in build', release.replace(/(build-opencode:[\s\S]*?permissions:\n\s+contents: read)/, '$1\n      id-token: write')],
  ['top-level write', release.replace(/^permissions:\n  contents: read/m, 'permissions:\n  contents: write')],
  ['test job back', release.replace(/^jobs:\n/m, 'jobs:\n  test:\n    uses: ./.github/workflows/test.yml\n\n')],
  ['global semantic-release', release.replace('npm ci --ignore-scripts --include=dev --prefix release', 'npm install -g semantic-release@25.0.9')],
  ['release install runs scripts', release.replace('npm ci --ignore-scripts --include=dev --prefix release', 'npm ci --include=dev --prefix release')],
  ['release install omits dev', release.replace(' --include=dev', '')],
  ['npx semantic-release', release.replace('./release/node_modules/.bin/semantic-release', 'npx semantic-release')],
  ['publish runs scripts', release.replace(' --ignore-scripts', '')],
  ['no main guard', release.replace(/(build-opencode:[\s\S]*?)if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/, '$1if: true')],
  ['write-all', release.replace('id-token: write # npm', 'write-all # npm')],
  ['release persist creds', release.replace(/(  release:[\s\S]*?persist-credentials: )false/, '$1true')],
  ['artifact name mismatch', release.replace(/name: allye-opencode-package\n          path: allye-opencode-package/, 'name: other\n          path: allye-opencode-package')],
  ['no retention', release.replace('retention-days: 1', '')],
  ...[['publish-opencode', '@allye/opencode', 'allye-opencode'], ['publish-pi', '@allye/pi', 'allye-pi']].flatMap(([job, name, old]) => {
    const inJob = (from, to) => { const i = release.indexOf(`  ${job}:\n`); return release.slice(0, i) + release.slice(i).replace(from, to); };
    return [
      [`${job}: no identity check`, inJob(`= "${name}"`, '= "x"')],
      [`${job}: the old repository`, inJob('devshire-inc/allye-plugin', 'allye-app/allye-plugin')],
      [`${job}: the old name asked at npm`, inJob(`npm view ${name}`, `npm view ${old}`)],
      [`${job}: no guard`, inJob(/ {6}- name: Refuse a version below 5[\s\S]*?\n\n/, '')],
      [`${job}: the guard is skipped`, inJob(/(- name: Refuse a version below 5[^\n]*\n {8}if: ).*/, '$1false')],
      [`${job}: another commit is compared`, inJob('SHA: ${{ needs.release.outputs.sha }}', 'SHA: ${{ github.sha }}')],
    ];
  }),
  ['no environment on publish-opencode', release.replace(/(  publish-opencode:[\s\S]*?)    environment: npm\n/, '$1')],
  ['no environment on publish-pi', release.replace(/(  publish-pi:[\s\S]*?)    environment: npm\n/, '$1')],
  ['concurrency cancels', release.replace('cancel-in-progress: false', 'cancel-in-progress: true')],
  ['ref main', release.replace('${{ needs.release.outputs.sha }}', 'main')],
];
for (const [n, t] of mutations) {
  if (t === release) { failed++; console.error(`FAIL self-check ${n}: mutation did not apply`); continue; }
  if (checkRelease(t).length === 0) { failed++; console.error(`FAIL self-check ${n}: mutated sample passed`); }
  else console.log(`ok self-check ${n}`);
}

// ALY-369 BR-06, BR-07: the names, and the guard run as it stands, with an imitated git.
{
  const lock = JSON.parse(read('package-lock.json')), errs = [];
  if (PACKAGES['publish-pi'] !== '@allye/pi' || PACKAGES['publish-opencode'] !== '@allye/opencode') errs.push(`names ${Object.values(PACKAGES)}`);
  if (lock.name !== '@allye/pi' || lock.packages[''].name !== '@allye/pi') errs.push('package-lock.json has another name');
  report('package names', errs);
  const script = guardStep(parseJobs(release)['publish-pi'] || ''), A = 'a'.repeat(40), B = 'b'.repeat(40);
  const dir = mkdtempSync(join(tmpdir(), 'allye guard '));
  try {
    writeFileSync(join(dir, 'git'), '#!/bin/bash\n[ "$1" = ls-remote ] && [ "$2" = https://github.com/devshire-inc/allye-plugin.git ] && [ "$3" = "refs/tags/v$VERSION" ] && [ "$4" = "refs/tags/v$VERSION^{}" ] || exit 9\n[ -z "$FAKE_FAIL" ] || exit 128\nprintf "%b" "$FAKE_REFS"\n', { mode: 0o755 });
    const go = (VERSION, FAKE_REFS, FAKE_FAIL = '') => spawnSync('bash', ['-c', script ?? 'exit 99'], { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'devshire-inc/allye-plugin', VERSION, SHA: A, FAKE_REFS, FAKE_FAIL } }).status;
    const tag = (v, sha, end = '') => `${sha}\\trefs/tags/v${v}${end}\\n`;
    for (const [name, status, want] of [
      ['5.0.0 with its tag', go('5.0.0', tag('5.0.0', A)), 0], ['a later major', go('10.1.2', tag('10.1.2', A)), 0], ['an annotated tag', go('5.0.0', tag('5.0.0', B) + tag('5.0.0', A, '^{}')), 0],
      ['4.2.0', go('4.2.0', tag('4.2.0', A)), 1], ['0.0.1', go('0.0.1', tag('0.0.1', A)), 1], ['no version', go('', ''), 1], ['a pre-release', go('5.0.0-beta', tag('5.0.0-beta', A)), 1],
      ['no tag', go('5.0.0', ''), 1], ['a tag at another commit', go('5.0.0', tag('5.0.0', B)), 1], ['git fails', go('5.0.0', tag('5.0.0', A), '1') === 0 ? 0 : 1, 1],
    ]) report(`publish guard: ${name}`, status === want ? [] : [`exit ${status}, not ${want}`]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// ALY-356.1 (AC-09, S-10): the step "Stage the package files", run as it stands in the workflow over a small imitated checkout. The staged
// hook scripts are exactly this closed list, byte for byte the ones of hooks/; anything else stops the release.
const PACKAGED_HOOKS = ['allye-hooks.sh', 'lib/credential.sh', 'live-answer.sh', 'live-report.sh', 'session-preferences.sh'];
const stageStep = /- name: Stage the package files\n {8}run: \|\n((?: {10}.*\n|\n)+)/.exec(release)?.[1].replace(/^ {10}/gm, '');
function stage(damage = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'allye stage '));
  try {
    const pkg = join(dir, 'packages/allye-opencode');
    const put = (p, text) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
    for (const f of opencodeFiles) if (f !== 'hooks') put(join(pkg, f, ...(/\./.test(f) || f === 'LICENSE' ? [] : ['x'])), f);
    put(join(pkg, 'package.json'), '{}');
    for (const f of PACKAGED_HOOKS) for (const base of [dir, pkg]) put(join(base, 'hooks', f), `# ${f}\n`);
    put(join(dir, 'hooks/test-live-report.sh'), 'a test, never shipped');
    damage({ dir, pkg, put });
    const r = spawnSync('bash', ['-c', stageStep], { cwd: dir, encoding: 'utf8' });
    const out = join(dir, 'out/allye-opencode/hooks');
    const files = r.status || !existsSync(out) ? [] : readdirSync(out, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => join(e.parentPath, e.name).slice(out.length + 1)).sort();
    return { ok: r.status === 0, files, err: r.stderr };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const staged = stage();
report('stage step: the hook scripts and nothing else', staged.ok && staged.files.join() === PACKAGED_HOOKS.join() ? [] : [`${staged.files} ${staged.err}`]);
for (const [n, damage] of [
  ['a changed script', ({ pkg }) => appendFileSync(join(pkg, 'hooks/live-report.sh'), '# changed\n')],
  ['a changed credential helper', ({ pkg }) => appendFileSync(join(pkg, 'hooks/lib/credential.sh'), '# changed\n')],
  ['a missing script', ({ pkg }) => rmSync(join(pkg, 'hooks/live-answer.sh'))],
  ['an extra script', ({ pkg, put }) => put(join(pkg, 'hooks/test-live-report.sh'), 'x')],
  ['an extra hidden file in lib', ({ pkg, put }) => put(join(pkg, 'hooks/lib/.extra'), 'x')],
  ['a script moved to another name', ({ pkg }) => renameSync(join(pkg, 'hooks/live-answer.sh'), join(pkg, 'hooks/answer.sh'))],
]) report(`stage step refuses ${n}`, stage(damage).ok ? ['the step passed'] : []);

// Release tooling is locked in release/package-lock.json and watched by Dependabot.
function checkReleaseTooling(pkg, lock, dependabot) {
  const errs = [];
  const bad = (c, msg) => { if (!c) errs.push(msg); };
  const dev = pkg.devDependencies || {};
  const want = ['semantic-release', '@semantic-release/git', '@semantic-release/exec', '@semantic-release/changelog'];
  bad(pkg.private === true, 'release/package.json is private');
  bad(!pkg.scripts || !Object.keys(pkg.scripts).some((k) => /^(pre|post)?install$|^prepare$|^prepublish/.test(k)), 'no install-time scripts');
  bad(!pkg.dependencies, 'no runtime dependencies');
  for (const n of want) bad(/^\d+\.\d+\.\d+$/.test(dev[n] || ''), `exact pin for ${n}`);
  bad(Object.values(dev).every((v) => /^\d+\.\d+\.\d+$/.test(v)), 'no version ranges');
  bad(lock && lock.lockfileVersion >= 2 && lock.packages, 'release/package-lock.json exists');
  for (const n of want) {
    const e = lock && lock.packages && lock.packages[`node_modules/${n}`];
    bad(e && e.version === dev[n], `lockfile resolves ${n} to the pinned version`);
  }
  bad(lock && lock.packages && lock.packages[''] && JSON.stringify(lock.packages[''].devDependencies) === JSON.stringify(dev), 'lockfile root matches package.json');
  bad(/package-ecosystem:\s*npm\s*\n\s+directory:\s*\/release\s*$/m.test(dependabot), 'dependabot covers /release');
  return errs;
}
let relPkg = {}, relLock = null;
try { relPkg = JSON.parse(read('release/package.json')); } catch { /* reported below */ }
try { relLock = JSON.parse(read('release/package-lock.json')); } catch { /* reported below */ }
const dependabot = read('.github/dependabot.yml');
report('release tooling', checkReleaseTooling(relPkg, relLock, dependabot));
const toolMut = [
  ['range pin', { ...relPkg, devDependencies: { ...relPkg.devDependencies, 'semantic-release': '^25.0.9' } }, relLock, dependabot],
  ['install script', { ...relPkg, scripts: { postinstall: 'x' } }, relLock, dependabot],
  ['no lockfile', relPkg, null, dependabot],
  ['lock version drift', relPkg, relLock && { ...relLock, packages: { ...relLock.packages, 'node_modules/semantic-release': { version: '0.0.0' } } }, dependabot],
  ['dependabot missing /release', relPkg, relLock, dependabot.replace('/release', '/other')],
];
for (const [n, p, l, d] of toolMut) {
  if (checkReleaseTooling(p, l, d).length === 0) { failed++; console.error(`FAIL self-check release tooling ${n}: mutated sample passed`); }
  else console.log(`ok self-check release tooling ${n}`);
}
const stray = (() => { try { return JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts', './packages/allye-opencode'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].files.filter((f) => f.path.startsWith('release/')); } catch { return ['pack failed']; } })();
report('release/ not shipped in allye-opencode', stray.length ? [stray.join(',')] : []);
const rootFiles = JSON.parse(read('package.json')).files || [];
report('release/ not in allye-pi files', rootFiles.some((f) => f.startsWith('release')) ? ['release in files'] : []);

report('LICENSE', /^MIT License/.test(read('LICENSE')) ? [] : ['root LICENSE must start with "MIT License"']);
try {
  const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts', './packages/allye-opencode'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const files = JSON.parse(out)[0].files.map((f) => f.path);
  report('npm pack lists LICENSE', files.includes('LICENSE') ? [] : ['LICENSE missing from pack']);
} catch (e) {
  report('npm pack lists LICENSE', [`npm pack failed: ${e.message}`]);
}

process.exit(failed ? 1 : 0);
