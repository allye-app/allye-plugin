// The lane of a change (ALY-313.2), on real temporary repositories.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHECKLIST, lane, since } from "../install/bridge-check.mjs";

process.env.GIT_CONFIG_GLOBAL = "/dev/null";
process.env.GIT_CONFIG_NOSYSTEM = "1";
const SCRIPT = fileURLToPath(new URL("../install/bridge-check.mjs", import.meta.url));
const TOKEN = "ghp_" + "a1B2".repeat(9); // fake, put together here
const SERVICE = 'export function list(db, tenantId) {\n  return db.orders\n    .where({ tenantId })\n    .all();\n}\n';

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "bridge-lane-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function repo(t, files = {}) {
  const dir = temp(t);
  const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
  const put = (p, s) => { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), s); };
  git("init", "-q"); git("config", "user.name", "t"); git("config", "user.email", "t@example.invalid"); git("config", "commit.gpgsign", "false");
  for (const [p, s] of Object.entries({ "src/orders/service.ts": SERVICE, "src/ui/button.ts": "export const label = 'Save';\n", ...files })) put(p, s);
  git("add", "-A"); git("commit", "-qm", "base");
  const commit = () => { git("add", "-A"); git("commit", "-qm", "c"); return git("rev-parse", "HEAD"); };
  return { dir, git, put, commit, base: git("rev-parse", "HEAD") };
}
/** The lane of one change that is not committed. */
function after(t, change, files, options) {
  const r = repo(t, files); change(r);
  return lane(r.dir, r.base, options);
}
const write = (p, s = "export const x = 1;\n") => (r) => r.put(p, s);
const why = (x) => x.reasons.map((r) => `${r.lane} ${r.path ?? ""} ${r.why}`).join("; ");

test("AC-05: an ordinary change is small, with the checklist topics", (t) => {
  const x = after(t, write("src/ui/button.ts", "export const label = 'Send';\n"));
  assert.equal(x.lane, "small", why(x)); assert.equal(x.files, 1); assert.equal(x.lines, 2); assert.deepEqual(x.reasons, []); assert.deepEqual(x.signals, {});
  assert.deepEqual(x.checklist, CHECKLIST); assert.equal(x.checklist.length, 12);
});

for (const [category, paths] of Object.entries({
  "sign-in": ["src/auth/x.ts", "apps/web/src/SignIn.tsx", "src/sign-up.ts", "src/OAuthCallback.ts", "SRC/AUTH/X.TS"],
  sessions: ["src/session-store.ts", "src/lib/Cookies.ts"],
  permissions: ["src/access/x.ts", "src/roles/x.ts", "src/orders/orders.guard.ts", "src/guards/x.ts", "src/UserPermissions.vue"],
  payments: ["apps/api/src/billing/x.ts", "src/StripeClient.ts"],
  "migrations or schemas": ["db/migrations/1/up.sql", "prisma/schema.prisma", "src/order.schema.ts", "db/seed.SQL"],
  uploads: ["src/storage/x.ts", "src/FileUpload.tsx"],
  cryptography: ["src/crypto.ts", "src/lib/encrypt.go"],
  secrets: [".env.example", "certs/a.pem", "src/secrets.ts", ".npmrc"],
  CI: [".github/workflows/x.yml", ".gitlab-ci.yml", "Dockerfile", "apps/a/docker-compose.yaml", "infra/main.tf", "public/_headers", "Jenkinsfile"],
  "build and test": ["jest.config.js", "apps/web/tsconfig.json", "Makefile", "packages/a/package.json", "conftest.py", "scripts/build.mjs"],
  "hooks and install": ["hooks/start.sh", ".husky/pre-commit", "install.sh", "install/setup.mjs", "scripts/postinstall.js"],
  "lock files and dependencies": ["package-lock.json", "a/yarn.lock", "go.sum", "go.mod", "requirements-dev.txt", "vendor/x/y.js", "Pipfile", "app/App.csproj", "patches/a.patch", "mix.lock", "app/pubspec.lock", "ios/Podfile.lock", "Package.resolved", "packages.lock.json", "pdm.lock", "gradle.lockfile"],
  "git setup": [".gitignore", ".gitattributes", ".gitmodules"],
  "agent instructions": ["AGENTS.md", "AGENTS.override.md", "opencode.json", "opencode.jsonc", ".gemini/settings.json", ".claude-plugin/plugin.json", "claude.md", ".claude/settings.json", ".mcp.json", "skills/a/SKILL.md", "docs/install-x.md", "docs/update-x.md", "docs/code-guide.md"],
})) test(`AC-05: protected paths, ${category}`, (t) => {
  const r = repo(t);
  for (const p of paths) {
    const x = lane(r.dir, r.base, { planned: [p] });
    assert.equal(x.lane, "sensitive", p);
  }
});

test("R-04: a lock file is named as one, in any letter case", (t) => {
  const r = repo(t); for (const p of ["ios/Podfile.lock", "Cargo.lock", "MIX.LOCK"]) assert.match(why(lane(r.dir, r.base, { planned: [p] })), /a dependency lock file/, p);
});

test("AC-05: paths that only look protected stay small", (t) => {
  const r = repo(t);
  for (const p of ["src/authors.ts", "src/hooks/use-thing.ts", "src/users/infrastructure/users.ts", "src/use-leave-guard.ts", "src/InstallButton.tsx", "src/design-tokens.ts", "docs/sign-in.md", "src/keyboard.ts", "src/accessibility.ts"]) {
    const x = lane(r.dir, r.base, { planned: [p] });
    assert.equal(x.lane, "small", `${p}: ${why(x)}`);
  }
});

test("AC-05: a document that instructions name or import, and a script agent settings run, are protected", (t) => {
  const files = { "CLAUDE.md": "See docs/one.md\n", "docs/one.md": "then two.md\n", "docs/two.md": "words\n", ".claude/settings.json": '{"command":"tools/guard.sh"}\n', "tools/guard.sh": "1\n", "docs/other.md": "words\n" };
  assert.equal(after(t, write("tools/guard.sh", "new\n"), files).lane, "sensitive");
  // Only named: read on demand, so normal. Imported, also through another page, or named by settings: part of the instructions.
  for (const p of ["docs/one.md", "docs/two.md"]) assert.equal(after(t, write(p, "new\n"), files).lane, "normal", p);
  const loaded = { "CLAUDE.md": "Rules: @docs/one.md\n", "docs/one.md": "@./two.md and @/docs/root.md.\n", "docs/two.md": "words\n", "docs/root.md": "words\n", "docs/set.md": "words\n", ".claude/settings.json": '{"instructions":["docs/set.md"]}\n' };
  for (const p of ["docs/one.md", "docs/two.md", "docs/root.md", "docs/set.md", "CLAUDE.md"]) assert.equal(after(t, write(p, "new\n"), loaded).lane, "sensitive", p);
  // Loaded without a request in other ways; the page is also named in AGENTS.md, which alone would be normal.
  const rows = [
    ["docs/instru\u00e7\u00f5es.md", { "CLAUDE.md": "@docs/instru\u00e7\u00f5es.md\n" }], ["docs/c++.md", { "CLAUDE.md": "@docs/c++.md\n" }], ["docs/rules.md", { "CLAUDE.md": "@~/repo/docs/rules.md\n" }], ["docs/rules.md", { "CLAUDE.md": "@Docs/Rules.md\n" }],
    ["docs/rules.md", { ".claude/hooks/start.sh": "cat docs/rules.md\n" }], ["docs/rules.md", { "hooks/start.sh": "cat docs/rules.md\n" }], ["docs/rules.md", { ".claude/commands/a.md": "Run !`cat docs/rules.md` first\n" }],
    ["docs/rules.md", { ".opencode/opencode.json": '{"instructions":["docs/*.md"]}\n' }], ["docs/rules.md", { "opencode.json": '{"instructions":["docs/rules.md"]}\n' }], ["docs/rules.md", { ".gemini/settings.json": '{"contextFileName":"docs/rules.md"}\n' }], ["docs/rules.md", { ".cursor/rules/a.mdc": "mdc:docs/rules.md\n" }],
    ["docs/rules.md", { ".claude/hooks/s.sh": "cat docs/*.md\n" }], ["docs/rules.md", { ".claude/settings.json": '{"command":"cat docs/*.md"}\n' }], ["docs/rules.md", { ".claude/commands/a.md": "First !`cat docs/*.md`\n" }], ["docs/rules.md", { ".claude/a.yaml": "read:\n  - docs/*.md\n" }],
    ["docs/my rules.md", { "CLAUDE.md": "@docs/my\\ rules.md\n" }], ["docs/rules.md", { ".claude/commands/a.md": "```!\ncat docs/rules.md\n```\n" }],
  ];
  for (const [p, by] of rows) {
    const x = after(t, write(p, "new\n"), { "AGENTS.md": `See ${p}\n`, [p]: "words\n", ...by });
    assert.equal(x.lane, "sensitive", `${p} ${JSON.stringify(by)}`);
  }
  const l = repo(t, { "AGENTS.md": "See docs/rules.md\n", "docs/rules.md": "words\n", ".gitignore": "CLAUDE.local.md\n" });
  l.put("CLAUDE.local.md", "@docs/rules.md\n"); l.put("docs/rules.md", "new\n"); assert.equal(lane(l.dir, l.base).lane, "sensitive");
  const h = repo(t, { "AGENTS.md": "See docs/rules.md\n", "docs/rules.md": "words\n", ".gitignore": "hooks.json\n" });
  h.put("hooks.json", '{"command":"cat docs/rules.md"}\n'); h.put("docs/rules.md", "new\n"); assert.equal(lane(h.dir, h.base).lane, "sensitive");
  // Loaded by the second name of a linked page.
  const m = repo(t, { "AGENTS.md": "See docs/rules.md\n", "docs/rules.md": "words\n", "CLAUDE.md": "@docs/start.md\n" }); symlinkSync("rules.md", join(m.dir, "docs/start.md"));
  const linked = m.commit(); m.put("docs/rules.md", "new\n"); assert.equal(lane(m.dir, linked).lane, "sensitive");
  // A linked CLAUDE.md, and a code span, which is no import.
  const k = repo(t, { "shared/claude.txt": "@rules.md\n", "sub/rules.md": "words\n", "AGENTS.md": "See sub/rules.md\n" }); symlinkSync("../shared/claude.txt", join(k.dir, "sub/CLAUDE.md"));
  const from = k.commit(); k.put("sub/rules.md", "new\n"); assert.equal(lane(k.dir, from).lane, "sensitive");
  assert.equal(after(t, write("docs/rules.md", "new\n"), { "AGENTS.md": "Write `@docs/rules.md` to load docs/rules.md\n", "docs/rules.md": "words\n" }).lane, "normal");
  // A script or data file that instructions name stays strict.
  assert.equal(after(t, write("tools/run.sh", "2\n"), { "AGENTS.md": "Run tools/run.sh\n", "tools/run.sh": "1\n" }).lane, "sensitive");
  assert.equal(after(t, write("docs/other.md", "new words\n"), files).lane, "small");
});

test("AC-05: a removed tenant filter in an ordinary file leaves small, and so does an added one", (t) => {
  const x = after(t, write("src/orders/service.ts", SERVICE.replace("    .where({ tenantId })\n", "")));
  assert.equal(x.lane, "normal", why(x)); assert.deepEqual(x.signals, { "tenant or owner filters": ["src/orders/service.ts"] });
  assert.equal(after(t, write("src/a.ts", "q.eq('org_id', id);\n")).lane, "normal");
});

test("AC-05: every content signal, added or removed", (t) => {
  for (const [name, text] of Object.entries({
    "access checks": "if (!user.hasPermission(x)) throw new Forbidden();",
    "tenant or owner filters": "where({ ownerId })",
    "personal data": "send(user.email)",
    payments: "await stripe.charges.create()",
    "raw queries": 'db.run("SELECT id FROM orders")',
    "file access": "readFileSync(name)",
    "outbound requests": "await fetch(url)",
    secrets: "const k = config.apiKey;",
  })) {
    for (const [files, change] of [[{}, write("src/x.ts", `${text}\n`)], [{ "src/x.ts": `a();\n${text}\n` }, write("src/x.ts", "a();\n")], [{ "src/x.ts": `${text}\n` }, (r) => unlinkSync(join(r.dir, "src/x.ts"))]]) {
      const x = after(t, change, files);
      assert.equal(x.lane, "normal", name); assert.ok(x.signals[name], `${name}: ${JSON.stringify(x.signals)}`);
    }
  }
  assert.deepEqual(after(t, write("src/x.tsx", '<div role="alert">refetch() and a button</div>\n')).signals, {});
  assert.deepEqual(after(t, write("docs/n.md", "Type your password and pay the invoice.\n")).signals, {});
});

test("AC-05: a secret value is a signal and is never printed", (t) => {
  const r = repo(t); r.put("docs/n.md", `key ${TOKEN}\n`);
  const x = spawnSync(process.execPath, [SCRIPT, "lane", "--repo", r.dir, "--base", r.base], { encoding: "utf8" });
  assert.equal(x.status, 0, x.stderr);
  assert.deepEqual(JSON.parse(x.stdout).signals, { secrets: ["docs/n.md"] });
  assert.ok(!(x.stdout + x.stderr).includes(TOKEN)); assert.match(x.stderr, /lane normal \(diff\)/);
});

test("AC-05: a dependency from a URL, a submodule, a link and an unreadable binary file", (t) => {
  for (const s of ['<script src="https://cdn.example/x.js"></script>\n', 'import x from "https://esm.example/x";\n']) assert.equal(after(t, write("src/a.html", s)).lane, "sensitive", s);
  assert.equal(after(t, write("src/lib.wasm", "a\0b")).lane, "sensitive");
  assert.equal(after(t, write("public/logo.png", "a\0b")).lane, "small");
  assert.match(why(after(t, (r) => symlinkSync("service.ts", join(r.dir, "src/orders/l.ts")))), /symbolic link/);
  assert.equal(after(t, write("src/ui/n.ts", "1\n"), { "src/auth/t.ts": "1\n" }).lane, "small");
  const sub = repo(t), r = repo(t);
  r.git("-c", "protocol.file.allow=always", "submodule", "add", "-q", sub.dir, "lib/sub"); const base = r.commit();
  execFileSync("git", ["-C", join(r.dir, "lib/sub"), "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "n", "--allow-empty"]);
  assert.match(why(lane(r.dir, base)), /lib\/sub a submodule/);
  r.put("lib/sub/new.js", "x"); assert.match(why(lane(r.dir, base)), /inside a submodule/);
});

test("AC-05: more than 5 files or 150 lines, without tests and documentation", (t) => {
  const many = (n, path, text = "x = 1;\n") => (r) => { for (let i = 0; i < n; i++) r.put(path(i), text); };
  assert.equal(after(t, many(5, (i) => `src/f${i}.ts`)).lane, "small");
  assert.match(why(after(t, many(6, (i) => `src/f${i}.ts`))), /6 files/);
  assert.equal(after(t, write("src/big.ts", "x = 1;\n".repeat(150))).lane, "small");
  assert.match(why(after(t, write("src/big.ts", "x = 1;\n".repeat(151)))), /151 changed lines/);
  const x = after(t, (r) => {
    many(4, (i) => `src/f${i}.ts`)(r);
    for (const p of ["src/a.test.ts", "test/b.js", "apps/w/e2e/c.ts", "src/test/unit/d.ts", "pkg/x_test.go", "README.md", "docs/g.md"]) r.put(p, "y\n".repeat(200));
  });
  assert.equal(x.lane, "small", why(x)); assert.equal(x.files, 4); assert.equal(x.lines, 4);
});

test("AC-05: an odd line break in the text cannot hide the lines after it", (t) => {
  for (const br of ["\r", "\u2028"]) {
    const x = after(t, write("src/big.ts", `a${br}diff --git a b\n${"x = 1;\n".repeat(200)}`));
    assert.match(why(x), /201 changed lines/, JSON.stringify(br));
  }
});

test("R-05: an odd file name cannot hide the lines of the file, and a name that is not UTF-8 cannot be decided", (t) => {
  const x = after(t, write("src/x\u2028index 0..0.ts", "await fetch(url);\n".repeat(200)));
  assert.match(why(x), /200 changed lines/); assert.ok(x.signals["outbound requests"]);
  const y = after(t, (r) => writeFileSync(Buffer.concat([Buffer.from(`${r.dir}/src/`), Buffer.from([0xff, 0x2e, 0x6a, 0x73])]), "1"));
  assert.equal(y.lane, "sensitive"); assert.match(why(y), /not valid UTF-8/);
});

test("R-05: when git shows no diff of a changed file, the lane cannot decide", (t) => {
  const r = repo(t), bin = temp(t), path = process.env.PATH, real = execFileSync("sh", ["-c", "command -v git"]).toString().trim();
  writeFileSync(join(bin, "git"), `#!/bin/sh\ncase " $* " in *" -U0 "*) exit 0;; esac\nexec "${real}" "$@"\n`, { mode: 0o755 });
  r.put("src/ui/button.ts", "1\n"); process.env.PATH = `${bin}${delimiter}${path}`;
  try { assert.match(why(lane(r.dir, r.base)), /button\.ts cannot decide: the diff of this file was not found/); } finally { process.env.PATH = path; }
});

test("S-08: code whose content is in Git LFS cannot be decided, an image can", (t) => {
  const pointer = "version https://git-lfs.github.com/spec/v1\noid sha256:0\nsize 9\n";
  assert.match(why(after(t, write("src/a.ts", pointer))), /content is in Git LFS/); assert.equal(after(t, write("public/logo.png", pointer)).lane, "small");
});

test("S-09, R-14: an update of a Git LFS file cannot be decided, a text that only holds such a line can", (t) => {
  const pointer = (n, version = "https://git-lfs.github.com/spec/v1") => `version ${version}\noid sha256:${String(n).repeat(64)}\nsize ${n}\n`;
  for (const [before, now] of [[pointer(1), pointer(2)], ["{}\n", pointer(2)], [pointer(1), "{}\n"], [pointer(1, "https://hawser.github.com/spec/v1"), pointer(2, "https://hawser.github.com/spec/v1")], ["{}\n", `\n${pointer(2)}`]])
    assert.match(why(after(t, write("src/rules.json", now), { "src/rules.json": before })), /content is in Git LFS/, now);
  assert.equal(after(t, write("src/a.json", `x\noid sha256:${"2".repeat(64)}\n`), { "src/a.json": `x\noid sha256:${"1".repeat(64)}\n` }).lane, "small");
});

test("AC-05: renames and deletions keep the protection of the old path", (t) => {
  const files = { "src/auth/a.ts": "1\n" };
  assert.equal(after(t, (r) => r.git("mv", "src/auth/a.ts", "src/a.ts"), files).lane, "sensitive");
  assert.equal(after(t, (r) => unlinkSync(join(r.dir, "src/auth/a.ts")), files).lane, "sensitive");
  const moved = after(t, (r) => renameSync(join(r.dir, "src/big.ts"), join(r.dir, "src/b.ts")), { "src/big.ts": "value;\n".repeat(400) });
  assert.equal(moved.lane, "small", why(moved)); assert.equal(moved.files, 1); assert.equal(moved.lines, 0);
});

test("AC-05: it cannot decide: no change, no path, a base outside the branch, a broken folder", (t) => {
  const r = repo(t);
  assert.match(why(lane(r.dir, r.base)), /nothing changed/);
  assert.match(why(lane(r.dir, r.base, { planned: [] })), /no planned path/);
  r.git("checkout", "-q", "-b", "x"); r.put("src/x.ts", "1\n"); const other = r.commit();
  r.git("checkout", "-q", "-"); r.put("src/y.ts", "1\n"); r.commit();
  assert.match(why(lane(r.dir, other)), /not part of this branch/);
  r.git("config", "core.sparseCheckout", "true");
  const x = lane(r.dir, r.base); assert.equal(x.lane, "sensitive"); assert.match(why(x), /sparse/);
});

test("AC-05, BR-04: planned paths, before any code", (t) => {
  const r = repo(t, { "src/area/auth.ts": "1\n" });
  assert.equal(lane(r.dir, r.base, { planned: ["src/ui/button.ts"] }).lane, "small");
  assert.equal(lane(r.dir, r.base, { planned: ["src/area/"] }).lane, "sensitive"); // a folder names what is in it
  assert.equal(lane(r.dir, r.base, { planned: ["src/**"] }).lane, "sensitive");
  assert.equal(lane(r.dir, r.base, { planned: ["a.ts", "b.ts", "c.ts", "d.ts", "e.ts", "f.ts"] }).lane, "normal");
  assert.throws(() => lane(r.dir, r.base, { planned: ["../x"] }), /planned is a list/);
  const list = join(temp(t), "p.json"); writeFileSync(list, '["src/ui/button.ts"]');
  const x = spawnSync(process.execPath, [SCRIPT, "lane", "--repo", r.dir, "--base", r.base, "--planned", list], { encoding: "utf8" });
  assert.equal(JSON.parse(x.stdout).mode, "planned"); assert.equal(JSON.parse(x.stdout).lines, null);
});

test("R-15: a planned path that ends in a slash is not in every settings text", (t) => {
  const r = repo(t, { ".mcp.json": '{"a":{"b":["c"]}}\n' }), x = lane(r.dir, r.base, { planned: ["src/new//"] }); assert.equal(x.lane, "small", why(x));
});

test("AC-05: a personal page read gives at least normal", (t) => {
  const r = repo(t); r.put("src/ui/button.ts", "1\n");
  const x = spawnSync(process.execPath, [SCRIPT, "lane", "--repo", r.dir, "--base", r.base, "--personal-page"], { encoding: "utf8" });
  assert.equal(JSON.parse(x.stdout).lane, "normal"); assert.match(x.stderr, /a personal page was read/);
});

const rules = (x) => JSON.stringify({ version: 1, ...x });

test("AC-06, D-01: bridge.json of the base adds protected paths, never of the working folder", (t) => {
  const files = { ".allye/bridge.json": rules({ protectedPaths: ["src/Orders/**"], models: { roles: { builder: "m", security: { effort: "high" } } } }) };
  const x = after(t, write("src/orders/service.ts", "1\n"), files);
  assert.equal(x.lane, "sensitive"); assert.match(why(x), /protected by \.allye\/bridge\.json/); assert.deepEqual(x.messages, []);
  assert.equal(after(t, write("src/ui/button.ts", "1\n"), files).lane, "small");
  // It cannot remove: a built-in path stays.
  assert.equal(after(t, write("src/auth.ts", "1\n"), { ".allye/bridge.json": rules({ protectedPaths: [] }) }).lane, "sensitive");
  // A new file that is ignored is in no commit: it is not read.
  const r = repo(t, { ".gitignore": ".allye/\n" }); r.put(".allye/bridge.json", rules({ protectedPaths: ["src/**"] })); r.put("src/ui/button.ts", "1\n");
  assert.equal(lane(r.dir, r.base).lane, "small");
});

test("AC-06: a change to bridge.json is sensitive with a message, and the base rules still apply", (t) => {
  const files = { ".allye/bridge.json": rules({ protectedPaths: ["src/orders/**"] }) };
  for (const change of [write(".allye/bridge.json", rules({})), (r) => unlinkSync(join(r.dir, ".allye/bridge.json"))]) {
    const x = after(t, (r) => { change(r); r.put("src/orders/service.ts", "1\n"); }, files);
    assert.equal(x.lane, "sensitive"); assert.match(x.messages.join(), /this change touches \.allye\/bridge\.json/);
    assert.match(why(x), /service\.ts a path protected/);
  }
  const added = after(t, write(".allye/bridge.json", rules({})));
  assert.equal(added.lane, "sensitive"); assert.equal(added.messages.length, 1);
});

for (const [name, text, message] of [
  ["not JSON", "{", /not valid JSON/], ["not an object", "[]", /not an object/],
  ["another version", '{"version":2}', /version 1/], ["no version", "{}", /version 1/],
  ["an unknown key", rules({ lane: "small" }), /unknown key/],
  ["a path that is no list", rules({ protectedPaths: "src" }), /protectedPaths/],
  ["a negated path", rules({ protectedPaths: ["!src/auth"] }), /protectedPaths/],
  ["a path with ./", rules({ protectedPaths: ["./src"] }), /protectedPaths/],
  ["models of another shape", rules({ models: { roles: { builder: 1 } } }), /models/],
  ["an unknown model key", rules({ models: { roles: { builder: { company: "x" } } } }), /models/],
]) test(`AC-06: bridge.json with ${name} is sensitive`, (t) => {
  const x = after(t, write("src/ui/button.ts", "1\n"), { ".allye/bridge.json": text });
  assert.equal(x.lane, "sensitive"); assert.match(x.messages.join(), message);
});

test("AC-31: after the base moved, the protected paths of the old and new base apply", (t) => {
  const r = repo(t, { ".allye/bridge.json": rules({ protectedPaths: ["src/orders/**"] }) }), old = r.base;
  r.put(".allye/bridge.json", rules({ protectedPaths: ["src/ui/**"] })); const moved = r.commit();
  r.put("src/orders/service.ts", `${SERVICE}// note\n`);
  assert.equal(lane(r.dir, moved).lane, "small");
  const x = lane(r.dir, moved, { oldBase: old });
  assert.equal(x.lane, "sensitive"); assert.match(why(x), /service\.ts a path protected/); assert.match(x.messages.join(), /changed between the two base commits/);
  r.put("src/orders/service.ts", SERVICE); r.put("src/ui/button.ts", "2\n");
  assert.match(why(lane(r.dir, moved, { oldBase: old })), /button\.ts a path protected/);
  const out = spawnSync(process.execPath, [SCRIPT, "lane", "--repo", r.dir, "--base", moved, "--old-base", old], { encoding: "utf8" });
  assert.equal(JSON.parse(out.stdout).oldBase, old);
});

test("a script run by ignored agent settings older than the mission needs the base checkout", (t) => {
  const files = { ".gitignore": ".claude/settings.local.json\n", "tools/guard.sh": "1\n" };
  const r = repo(t, files); r.put(".claude/settings.local.json", '{"hooks":{"Stop":[{"command":"tools/guard.sh"}]}}\n');
  const later = new Date(Date.now() + 60_000).toISOString(); // the settings file is older than the mission
  r.put("tools/guard.sh", "2\n");
  const x = since(r.dir, r.base, later);
  assert.deepEqual(x.ignored, []); assert.equal(x.baseReview, true);
  assert.equal(lane(r.dir, r.base).lane, "sensitive");
});

test("NFR-03: a few thousand files and hundreds of changes finish under 5 seconds", (t) => {
  const files = { "CLAUDE.md": "Start at docs/p0.md\n" };
  for (let i = 0; i < 3000; i++) files[`src/m${i % 50}/f${i}.ts`] = `export const v${i} = ${i};\n`;
  for (let i = 0; i < 200; i++) files[`docs/p${i}.md`] = `See [next](p${(i + 1) % 200}.md).\n`;
  for (let i = 0; i < 200; i++) files[`data/d${i}.json`] = "{}\n";
  const r = repo(t, files);
  for (let i = 0; i < 300; i++) r.put(`src/m${i % 50}/f${i}.ts`, "changed\n");
  for (let i = 0; i < 50; i++) r.put(`data/d${i}.json`, "[]\n");
  const from = Date.now(), x = lane(r.dir, r.base), ms = Date.now() - from;
  t.diagnostic(`lane ${ms} ms`);
  assert.equal(x.lane, "normal", why(x)); assert.equal(x.files, 350);
  assert.ok(ms < 5000, `${ms} ms`);
});

test("S-05: .mdx runs code, so it counts and its signals count", (t) => {
  const x = after(t, write("src/page.mdx", "export const load = () => fetch(url);\n"));
  assert.equal(x.lane, "normal", why(x)); assert.equal(x.files, 1); assert.equal(x.lines, 1); assert.deepEqual(Object.keys(x.signals), ["outbound requests"]);
});

test("S-06: CI, deploy, commit hooks, schemas, build files and secret names are sensitive", (t) => {
  const r = repo(t);
  for (const [paths, lane_] of [
    [[".travis.yml", "bitbucket-pipelines.yml", ".drone.yml", "cloudbuild.yaml", "buildspec.yml", "wrangler.toml", "render.yaml", "action.yml", "cdk/stack.ts", "charts/app/values.yaml", "ansible/site.yml",
      ".pre-commit-config.yaml", "lefthook.yml", ".devcontainer/devcontainer.json", ".vscode/tasks.json",
      "alembic/versions/1a2b_add.py", "src/orders/order.entity.ts", "shop/models.py",
      "CMakeLists.txt", "gradle/wrapper/gradle-wrapper.properties", "App.fsproj", "a.gemspec", "Directory.Packages.props", "flake.nix",
      "src/lib/api-keys.ts", "src/apiKey.ts", "src/lib/tokens.ts", "src/token-store.ts", "src/csrf.ts"], "sensitive"],
    [["src/design-tokens.ts", "src/theme/tokens.ts", "src/theme-tokens.ts", "src/styles/tokens.ts", "src/tokenizer.ts", "src/components/charts/BarChart.tsx", "src/action.ts", "src/entity.ts", "src/view-models.py", "src/render.ts",
      "src/api/keyboard.ts", ".vscode/settings.json", "cdk/README.md", "src/models/user.ts", "notes.txt"], "small"],
  ]) for (const p of paths) {
    const x = lane(r.dir, r.base, { planned: [p] });
    assert.equal(x.lane, lane_, `${p}: ${why(x)}`);
  }
  assert.equal(lane(r.dir, r.base, { planned: ["CMakeLists.txt"] }).files, 1);
});

test("S-07: an exact rename of code shows its signals and counts no line; tests and documents do not", (t) => {
  const files = { "src/a.ts": "q.where({ tenantId });\n".repeat(400) };
  const x = after(t, (r) => r.git("mv", "src/a.ts", "src/b.ts"), files);
  assert.equal(x.lane, "normal", why(x)); assert.ok(x.signals["tenant or owner filters"].includes("src/b.ts")); assert.equal(x.files, 1); assert.equal(x.lines, 0);
  const out = after(t, (r) => { mkdirSync(join(r.dir, "tests")); r.git("mv", "src/a.ts", "tests/a.ts"); }, files);
  assert.deepEqual(out.signals, { "tenant or owner filters": ["src/a.ts"] });
  assert.equal(after(t, (r) => r.git("mv", "tests/a.ts", "tests/b.ts"), { "tests/a.ts": "tenantId;\n" }).lane, "small");
});

test("AC-06: bridge.json as a symbolic link is refused, also when its target reads like a valid file", (t) => {
  const r = repo(t);
  mkdirSync(join(r.dir, ".allye")); symlinkSync('{"version":1}', join(r.dir, ".allye/bridge.json"));
  const base = r.commit(); r.put("src/ui/button.ts", "1\n");
  const x = lane(r.dir, base);
  assert.equal(x.lane, "sensitive"); assert.match(x.messages.join(), /bridge\.json is not a regular file/);
});

test("AC-06: protected paths stay when bridge.json has a wrong version", (t) => {
  const x = after(t, write("src/ui/button.ts", "1\n"), { ".allye/bridge.json": '{"version":2,"protectedPaths":["src/ui/**"]}' });
  assert.match(why(x), /button\.ts a path protected/);
});

test("scan sees staged, unstaged and untracked files before a commit", (t) => {
  const r = repo(t);
  r.put("src/staged.ts", `const a = "${TOKEN}";\n`); r.git("add", "src/staged.ts");
  r.put("src/ui/button.ts", `const b = "${TOKEN}";\n`);
  r.put("src/untracked.ts", `const c = "${TOKEN}";\n`);
  const x = spawnSync(process.execPath, [SCRIPT, "scan", "--repo", r.dir, "--base", r.base], { encoding: "utf8" });
  assert.equal(x.status, 1, x.stderr);
  for (const p of ["src/staged.ts", "src/ui/button.ts", "src/untracked.ts"]) assert.ok(x.stdout.includes(`${p}:1:`), x.stdout);
});

test("S-06: a theme tokens folder and test files are no secret; a stylesheet added by the change does not hide one", (t) => {
  const r = repo(t, { "src/v2/tokens/root.css": "a{}\n" });
  const lane_ = (p) => lane(r.dir, r.base, { planned: [p] }).lane;
  assert.equal(lane_("src/v2/tokens/index.ts"), "small");
  assert.equal(lane_("src/__tests__/token-guard.test.ts"), "small");
  assert.equal(lane_("src/server/tokens/issue.ts"), "sensitive");
  r.put("src/server/tokens/a.css", "a{}\n"); r.put("src/server/tokens/issue.ts", "1\n");
  assert.equal(lane(r.dir, r.base).lane, "sensitive");
});

test("AC-05: tests and plain documents about a protected topic are normal, not sensitive", (t) => {
  const r = repo(t);
  for (const p of ["src/test/unit/login.spec.ts", "tests/auth/session.ts", "src/guards/roles.test.ts", "src/payments/__tests__/refund.ts", "tests/unit/auth/x.go", "src/guards/README.md", "notes/auth.rst"]) {
    const x = lane(r.dir, r.base, { planned: [p] });
    assert.equal(x.lane, "normal", `${p}: ${why(x)}`);
  }
  // With the code itself, and for files that do more than test or explain, nothing changes.
  for (const p of [["src/auth/x.ts", "src/auth/x.test.ts"], ["tests/package.json"], ["tests/jest.config.js"], ["tests/.env"], ["tests/seed.sql"], ["tests/AGENTS.md"], ["tests/requirements.txt"], ["scripts/login.test.mjs"],
    ["tests/guards/seed.sql"], ["tests/guards/server.pem"], ["tests/guards/user.entity.ts"], ["infra/guards/a.test.ts"],
    ["secrets/db_password.txt"], ["tests/secrets/credentials.json"], ["tests/auth/secrets/x.ts"], ["tests/csrf/secrets/vault.ts"], ["ops/deploy-test.sh"], ["tests/schema.graphql"], ["tests/db/migrations/0001.py"], ["tests/k8s/deployment.yaml"], ["tests/deploy.sh"],
    ["config/roles.txt"], ["packages/crypto/e2e/encrypt.ts"], ["src/auth/test_mode.py"]]) {
    assert.equal(lane(r.dir, r.base, { planned: p }).lane, "sensitive", p.join());
  }
});

test("AC-05, AC-06: a test that the project protects or that agent settings run stays sensitive", (t) => {
  assert.equal(after(t, write("tests/auth.ts", "2\n"), { ".allye/bridge.json": rules({ protectedPaths: ["tests/**"] }) }).lane, "sensitive");
  assert.equal(after(t, write("tests/auth.sh", "2\n"), { ".claude/settings.json": '{"command":"tests/auth.sh"}\n', "tests/auth.sh": "1\n" }).lane, "sensitive");
  // The product reads it by a second name that is no test.
  const l = repo(t, { "tests/x.ts": "1\n" }); mkdirSync(join(l.dir, "src/auth"), { recursive: true }); symlinkSync("../../tests/x.ts", join(l.dir, "src/auth/x.ts"));
  const linked = l.commit(); l.put("tests/x.ts", "2\n");
  assert.equal(lane(l.dir, linked).lane, "sensitive");
  for (const [file, link, to] of [["tests/auth.ts", "src/server.ts", "../tests/auth.ts"], ["tests/auth/x.ts", "src/lib", "../tests/auth"], ["notes/auth.rst", "src/page.ts", "../notes/auth.rst"]]) {
    const n = repo(t, { [file]: "1\n" }); symlinkSync(to, join(n.dir, link)); const from = n.commit(); n.put(file, "2\n");
    assert.equal(lane(n.dir, from).lane, "sensitive", link);
  }
  // Code moved into a test folder: its old path still counts.
  assert.equal(after(t, (r) => { mkdirSync(join(r.dir, "tests")); r.git("mv", "src/auth.ts", "tests/auth.ts"); }, { "src/auth.ts": "1\n" }).lane, "sensitive");
});

test("NFR-03: many skills modules with imports do not slow the lane down", (t) => {
  const files = { "AGENTS.md": "See docs/a.md\n", "docs/a.md": "words\n" };
  for (let i = 0; i < 2000; i++) files[`src/m${i % 40}/skills/f${i}.ts`] = `import a from "@scope/p${i}";\nimport b from "@scope/q${i}";\n`;
  const r = repo(t, files); for (const p of ["docs/a.md", "docs/b.md", "docs/c.md"]) r.put(p, "new\n");
  const start = Date.now(); assert.equal(lane(r.dir, r.base).lane, "normal"); assert.ok(Date.now() - start < 5000, `${Date.now() - start} ms`);
});
