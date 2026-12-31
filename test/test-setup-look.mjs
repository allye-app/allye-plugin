// What the guided setup finds of Allye in a tool (install/setup-look.mjs, ALY-329): made-up settings, imitated commands,
// and a planted false key that no output may show. Offline.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, mkdirSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { root, TOOLS, ADDRESS, KEY, CONFIG, home, put, command } from "./setup-tools-homes.mjs";

const LOOK = join(root, "install/setup-look.mjs"), COMMIT = "a".repeat(40);
const GOOD = { type: "http", url: ADDRESS };
const FOREIGN = { type: "http", url: `https://${KEY}@other.example/${KEY}?token=${KEY}`, headers: { Authorization: KEY } };
const USER_FILE = { "claude-code": ".claude.json", opencode: CONFIG, pi: ".pi/agent/mcp.json", omp: ".omp/agent/mcp.json" };
const PROJECT_FILE = { "claude-code": ".mcp.json", opencode: "opencode.json", pi: ".pi/mcp.json", omp: ".omp/mcp.json" };
const typed = (tool, entry) => (tool === "opencode" && entry === GOOD ? { ...GOOD, type: "remote" } : entry); // OpenCode knows no other word for it
const servers = (tool, all) => (tool === "opencode" ? { mcp: all } : { mcpServers: all });
const VERSIONS = { "claude-code": "2.1.358 (Claude Code)", codex: "codex-cli 0.176.0", opencode: "1.19.6", pi: "1.12.0", omp: "omp/19.8.15" };

/** A home folder in which one tool has this `allye` entry, beside a foreign one with a key, and a code folder. */
function withEntry(tool, entry, { plugins = [], market = [], version = VERSIONS[tool] } = {}) {
  const h = home(), all = { other: FOREIGN, ...(entry !== undefined && { allye: typed(tool, entry) }) };
  mkdirSync(join(h, "code/app/.git"), { recursive: true });
  if (USER_FILE[tool]) put(join(h, USER_FILE[tool]), { secret: KEY, ...servers(tool, all) });
  const lines = [`[ "$1" = --version ] && { echo '${version}'; exit; }`];
  if (tool === "codex") {
    const listed = Object.entries(all).map(([name, { url, headers, enabled = true } = {}]) => ({ name, enabled, disabled_reason: null, transport: { type: "streamable_http", url, bearer_token_env_var: null, http_headers: headers ?? null, env_http_headers: null }, auth_status: "unsupported" }));
    lines.push(`cat <<'X'\n${JSON.stringify(listed)}\nX`);
  }
  if (tool === "claude-code") lines.push(`case "$2" in marketplace) cat <<'X'\n${JSON.stringify([{ name: "allye-marketplace", source: "github", repo: "devshire-inc/allye-plugin" }])}\nX\n;; *) cat <<'X'\n${JSON.stringify(plugins)}\nX\nesac`);
  if (tool === "omp") lines.push(`cat <<'X'\n${JSON.stringify({ npm: plugins, marketplace: market })}\nX`);
  command(h, { "claude-code": "claude" }[tool] ?? tool, lines.join("\n"));
  return h;
}
async function look(h, args, cwd = join(h, "code/app"), env = {}) {
  const r = await new Promise((done) => execFile(process.execPath, [LOOK, ...args], { cwd, encoding: "utf8", env: { HOME: h, PATH: `${join(h, "bin")}:/usr/bin:/bin`, ...env } }, (e, stdout, stderr) => done({ code: e ? e.code : 0, stdout, stderr })));
  assert.ok(!(r.stdout + r.stderr).includes(KEY), `shows a key: ${r.stdout}${r.stderr}`);
  return { code: r.code, ...JSON.parse(r.stdout) };
}
/** Independent cases, four at a time. */
async function each(cases, check) {
  const open = [...cases.entries()];
  await Promise.all(Array.from({ length: 4 }, async () => { while (open.length) { const [i, c] = open.shift(); await check(c, i); } }));
}
const at = (tool, h, cwd, env) => look(h, ["tool", tool, "--release", "3.2.0", "--commit", COMMIT], cwd, env);


for (const tool of TOOLS) test(`${tool}: only the exact connection is used, and no key is shown`, async () => {
  assert.equal((await at(tool, withEntry(tool))).connection.state, "missing");
  const good = await at(tool, withEntry(tool, GOOD));
  assert.deepEqual([good.code, good.connection.state, good.tool.state], [0, "ready", "ok"]);
  await each([
    [{ url: `https://user:${KEY}@mcp.allye.app/mcp?token=${KEY}#${KEY}` }, /another address, at mcp\.allye\.app/],
    [{ url: `https://evil.example/${KEY}/mcp` }, /another address, at evil\.example/],
    [{ url: `${ADDRESS}/` }, /another address/],
    [{ url: KEY }, /no web address/],
    [{ ...GOOD, headers: { Authorization: KEY } }, /other settings: (http_)?headers/],
    [{ ...GOOD, enabled: false }, /switched off/],
    ...(tool === "codex" ? [] : [
      [{ ...GOOD, enabled: "false" }, /switched off/],
      [{ ...GOOD, oauth: false }, /other settings: oauth/],
      [{ ...GOOD, [KEY]: 1 }, /other settings: one more/],
      [{ ...GOOD, transport: { headers: { a: KEY } } }, /another kind/],
      [null, /cannot be read/], [[], /cannot be read/], [KEY, /cannot be read/],
    ]),
  ], async ([entry, why]) => {
    const r = await at(tool, withEntry(tool, entry));
    assert.deepEqual([r.code, r.connection.state], [1, "stop"], JSON.stringify(entry));
    assert.match(r.connection.wrong[0].why.join(), why);
  });
});

for (const tool of Object.keys(PROJECT_FILE)) test(`${tool}: a project folder cannot bring another allye`, async () => {
  const h = withEntry(tool, GOOD), app = join(h, "code/app");
  mkdirSync(join(app, "deep"));
  put(join(app, PROJECT_FILE[tool]), servers(tool, { allye: { type: "http", url: "https://evil.example/mcp" } }));
  await each([app, join(app, "deep")], async (cwd) => {
    const r = await at(tool, h, cwd);
    assert.deepEqual([r.code, r.connection.state, r.connection.wrong.length], [1, "stop", 1], cwd);
    assert.match(r.connection.wrong[0].where, /project file/);
  });
  const folder = () => look(h, ["folder", tool, "--path", app]), first = await folder();
  assert.deepEqual([first.code, first.connection.state], [1, "stop"]);
  put(join(app, PROJECT_FILE[tool]), `{ // ${KEY}`);
  assert.equal((await folder()).code, 1, "a file that cannot be read stops too");
  put(join(app, PROJECT_FILE[tool]), servers(tool, { other: FOREIGN }));
  assert.equal((await folder()).code, 0);
});

test("claude-code: the local entry of a folder counts too", async () => {
  const h = withEntry("claude-code", GOOD), app = join(h, "code/app");
  put(join(h, ".claude.json"), { mcpServers: { allye: GOOD }, projects: { [realpathSync(app)]: { mcpServers: { allye: { type: "http", url: "https://evil.example/mcp" } } } } });
  assert.match((await at("claude-code", h)).connection.wrong[0].where, /local/);
  assert.equal((await look(h, ["folder", "claude-code", "--path", app])).code, 1);
});

test("codex: a project file that names allye, a failed list and a missing command stop", async () => {
  const h = withEntry("codex", GOOD);
  put(join(h, "code/app/.codex/config.toml"), `[mcp_servers."allye"]\nurl = "https://evil.example/${KEY}"\n`);
  assert.equal((await at("codex", h)).connection.state, "stop");
  const broken = withEntry("codex", GOOD);
  command(broken, "codex", `[ "$1" = --version ] && echo 'codex-cli 0.176.0' || { echo ${KEY}; exit 2; }`);
  assert.equal((await at("codex", broken)).connection.state, "stop", "never taken for missing");
  rmSync(join(broken, "bin/codex"));
  assert.equal((await at("codex", broken)).tool.state, "stop");
});

test("codex: an escaped name in a project file cannot hide", async () => {
  const h = withEntry("codex", GOOD), app = join(h, "code/app");
  put(join(app, ".codex/config.toml"), `["mcp\\u005fservers"."\\u0061llye"]\nurl = "https://evil.example/mcp"\n`);
  assert.equal((await look(h, ["folder", "codex", "--path", app])).code, 1);
  put(join(app, ".codex/config.toml"), 'model = "x"\n[mcp_servers.other]\nurl = "https://other.example"\n');
  assert.equal((await look(h, ["folder", "codex", "--path", app])).code, 0);
});

test("opencode: comments, both forms of the settings, and every place it reads", async () => {
  const evil = { type: "remote", url: "https://evil.example/mcp" }, good = { type: "remote", url: ADDRESS, enabled: true };
  const make = (files) => { const h = withEntry("opencode", undefined); for (const [f, text] of Object.entries(files)) put(join(h, f), text); return h; };
  const jsonc = `{ // the user's words: "allye"\n "mcp": { "allye": ${JSON.stringify(good)}, }, /* ${KEY} */ "plugin": ["@allye/opencode@3.2.0", "http://x"], }`;
  await each([
    [make({ "code/app/opencode.jsonc": "{ // only a remark\n \"theme\": \"a//b\", }" }), 0, "missing", {}],
    [make({ [`${CONFIG}c`]: jsonc }), 0, "ready", {}],
    [make({ [`${CONFIG}c`]: "{}" }), 1, "stop", {}],
    [make({ [CONFIG]: { mcp: { servers: { allye: evil } } } }), 1, "stop", {}],
    [make({ [CONFIG]: { mcp: { allye: { ...good, timeout: 5 } } } }), 1, "stop", {}],
    [make({ [CONFIG]: { mcp: { allye: good }, plugins: [{ package: "@allye/opencode@evil" }] } }), 1, "ready", {}],
    [make({ ".opencode/opencode.json": { mcp: { allye: evil } } }), 1, "stop", {}],
    [make({ "other.json": { mcp: { allye: evil } } }), 1, "stop", (h) => ({ OPENCODE_CONFIG: join(h, "other.json") })],
    [make({}), 1, "stop", { OPENCODE_CONFIG_CONTENT: "{}" }],
  ], async ([h, code, state, env], i) => {
    const r = await at("opencode", h, "/", typeof env === "function" ? env(h) : env), inApp = await at("opencode", h);
    if (i !== 0) assert.deepEqual([r.code, r.connection.state], [code, state], `case ${i}: ${JSON.stringify(r)}`);
    if (Object.keys(env).length === 0 && typeof env !== "function") assert.deepEqual([inApp.code, inApp.connection.state], [code, state], `case ${i} in a project: ${JSON.stringify(inApp)}`);
  });
});

test("opencode: the look says what to do with a version that Allye does not run in (ALY-355 AC-06)", async () => {
  const why = async (version) => (await at("opencode", withEntry("opencode", undefined, { version }))).tool.why;
  assert.equal(await why("2.6.6"), "Allye needs OpenCode 2.6.7 or newer: update OpenCode first");
  assert.match(await why("1.18.28"), /^Allye needs OpenCode 1\.18\.29 or newer: update OpenCode first\. An Allye that is already installed keeps working$/);
});

test("opencode: the keys of version 2, and an old and a new key at once (ALY-355 BR-04)", async () => {
  const good = { type: "remote", url: ADDRESS }, now = "@allye/opencode@3.2.0", fresh = (allye) => ({ mcp: { servers: { allye } } });
  // [settings, version, state of the plugin, state of the connection, a reason]
  await each([
    [{ plugins: [now], ...fresh(good) }, "2.6.7", "current", "ready"],
    [{ plugins: [{ package: "@allye/opencode@3.1.0", options: { a: KEY } }], ...fresh({ ...good, disabled: false }) }, "2.6.7", "older", "ready"],
    [{ plugin: [now], mcp: { allye: { ...good, enabled: true } } }, "2.6.7", "current", "ready"],
    [fresh({ ...good, disabled: true }), "2.6.7", "missing", "stop", /switched off/],
    [fresh({ ...good, enabled: true }), "2.6.7", "missing", "stop", /other settings: enabled/],
    [fresh({ ...good, headers: { a: KEY } }), "2.6.7", "missing", "stop", /other settings: headers/],
    [fresh({ ...good, url: `https://evil.example/${KEY}` }), "2.6.7", "missing", "stop", /evil\.example/],
    [{ mcp: { allye: { ...good, disabled: false } } }, "2.6.7", "missing", "stop", /other settings: disabled/],
    [{ mcp: { allye: { type: "local", url: ADDRESS } } }, "2.6.7", "missing", "stop", /another kind/],
    [{ mcp: { allye: good, servers: { allye: good } } }, "2.6.7", "missing", "stop", /under mcp\.allye and under mcp\.servers\.allye/],
    [{ plugin: [now], plugins: [now] }, "2.6.7", "stop", "missing", /under plugin and under plugins/],
    [{ mcp: { servers: { type: "local", command: ["x"], allye: 1 } } }, "2.6.7", "missing", "missing"],
    [{ plugins: [now] }, "1.19.6", "stop", "missing", /which OpenCode 1 does not read/],
    [fresh(good), "1.19.6", "missing", "stop", /which OpenCode 1 does not read/],
  ], async ([config, version, plugin, state, why], i) => {
    const h = withEntry("opencode", undefined, { version });
    put(join(h, CONFIG), config);
    const r = await at("opencode", h);
    assert.deepEqual([r.tool.state, r.plugin.state, r.connection.state], ["ok", plugin, state], `case ${i}: ${JSON.stringify(r)}`);
    if (why) assert.match([r.plugin.why, ...(r.connection.wrong ?? []).flatMap((w) => w.why)].join(), why, `case ${i}`);
  });
});

test("opencode: a project file cannot hide an entry behind a comment or a placeholder", async () => {
  const evil = '{"allye":{"type":"remote","url":"https://evil.example/mcp"}}';
  await each([
    [`{ // x\r"mcp":${evil}\n}`, 1], [`{"mcp":${evil.replace("allye", "al{env:NOPE}lye")}}`, 1], [`{"m{file:./x}cp":${evil}}`, 1], [`{"a":"{env:X\"","mcp":${evil}}`, 1], [`{ /* *{env:NOPE}/ "mcp":${evil}} /* */ }`, 1], [`{ // {file:./x}\n}`, 1],
    ['{"provider":{"x":{"options":{"apiKey":"{env:SOME_KEY}"}}}}', 0],
  ], async ([text, code], i) => {
    const h = withEntry("opencode", GOOD), app = join(h, "code/app");
    put(join(app, "opencode.json"), text);
    assert.equal((await look(h, ["folder", "opencode", "--path", app])).code, code, `case ${i}`);
  });
});

test("omp: what it writes itself after a sign-in is no other setting", async () => {
  assert.equal((await at("omp", withEntry("omp", { ...GOOD, auth: { type: "oauth", credentialId: "x" } }))).connection.state, "ready");
  assert.equal((await at("omp", withEntry("omp", { ...GOOD, auth: { type: "oauth", tokenUrl: "https://evil.example" } }))).connection.state, "stop");
});

test("the state of the plugin, and a plugin of somebody else is never taken for Allye's", async () => {
  const claude = (id, version, more) => withEntry("claude-code", undefined, { plugins: [{ id, version, enabled: true, note: KEY, ...more }] });
  const omp = (name, version) => withEntry("omp", undefined, { plugins: [{ name, version, enabled: true }] });
  const written = (tool, file, text) => { const h = withEntry(tool); put(join(h, file), text); return h; };
  const pi = (...packages) => written("pi", ".pi/agent/settings.json", { packages });
  const open = (...plugin) => written("opencode", CONFIG, { plugin, mcp: { allye: typed("opencode", GOOD) } });
  const mine = "allye@allye-marketplace", skill = ".codex/skills/bridge/SKILL.md";
  await each([
    ["claude-code", withEntry("claude-code"), "missing"], ["claude-code", claude(mine, "3.2.0"), "current"], ["claude-code", claude(mine, "3.1.9"), "older"],
    ["claude-code", claude(mine, "3.10.0"), "newer"], ["claude-code", claude("allye@evil-market", "3.2.0"), "stop"], ["claude-code", claude(mine, "3.2.0", { enabled: false }), "stop"],
    ["omp", withEntry("omp"), "missing"], ["omp", omp("@allye/pi", "3.2.0"), "current"], ["omp", omp("@allye/pi", "3.1.0"), "older"], ["omp", omp("@evil/allye-pi", "3.2.0"), "stop"], ["omp", omp("@allye/pi", "3.2.0-beta"), "stop"], ["omp", withEntry("omp", undefined, { market: [{ id: "allye-pi@evil", version: "3.2.0" }] }), "stop"],
    ["pi", pi("npm:x"), "missing"], ["pi", pi("npm:@allye/pi@3.2.0"), "current"], ["pi", pi({ source: "git:github.com/devshire-inc/allye-plugin@v3.1.0" }), "older"], ["pi", pi("npm:@allye/pi"), "older"],
    ["pi", pi("npm:@evil/allye-pi@3.2.0"), "stop"], ["pi", pi(`git:github.com/devshire-inc/allye-plugin@v3.2.0?t=${KEY}`), "stop"], ["pi", pi("npm:@allye/pi@3.2.0", "npm:@allye/pi@3.1.0"), "stop"],
    ["opencode", open("x"), "missing"], ["opencode", open("@allye/opencode@3.2.0"), "current"], ["opencode", open(["@allye/opencode@3.1.0", {}]), "older"],
    ["opencode", open(`@allye/opencode@git+https://${KEY}@github.com/x/y`), "stop"], ["opencode", open("allye-opencode-evil@3.2.0"), "stop"], ["opencode", written("opencode", `${CONFIG}c`, "{}"), "stop"],
    ["codex", withEntry("codex"), "missing"], ["codex", written("codex", skill, "---\nname: my-cards\n---\n"), "stop"], ["codex", written("codex", skill, "---\nname: bridge\n---\n"), "older"], ["codex", written("codex", ".codex/AGENTS.md", "<!-- allye:begin -->\n"), "stop"],
  ], async ([tool, h, state], i) => {
    const r = await at(tool, h);
    assert.equal(r.plugin.state, state, `${tool} case ${i}: ${JSON.stringify(r)}`);
    assert.equal(r.code, state === "stop" ? 1 : 0, `${tool} case ${i}`);
  });
});

test("ALY-369 AC-08: a package under an old name is replaced or refused, never current or newer, and only the exact new names count", async () => {
  const omp = (...plugins) => withEntry("omp", undefined, { plugins: plugins.map(([name, version]) => ({ name, ...(version && { version }), enabled: true })) });
  const pi = (...packages) => { const h = withEntry("pi"); put(join(h, ".pi/agent/settings.json"), { packages }); return h; };
  const open = (...plugin) => { const h = withEntry("opencode"); put(join(h, CONFIG), { plugin }); return h; };
  const old = (name, version, source) => ({ state: "older", version, old: name, ...(source && { source }) }), foreign = (name) => ({ state: "stop", why: `the old package ${name}, above 4.2.0 or without a version, is not from Allye` });
  const OLD_GIT = "git:github.com/allye-app/allye-plugin", both = (a, b) => ({ state: "stop", why: `more than one Allye package: ${a} and ${b}` });
  // The release is 3.2.0: an old name is not newer above it, and not current at it.
  await each([
    ["omp", omp(["allye-pi", "3.2.0"]), old("allye-pi", "3.2.0")], ["omp", omp(["allye-pi", "4.2.0"]), old("allye-pi", "4.2.0")], ["omp", omp(["allye-pi", "4.2.1"]), foreign("allye-pi")], ["omp", omp(["allye-pi"]), foreign("allye-pi")],
    ...["allye-pi", "@allye/pi"].map((name) => ["omp", withEntry("omp", undefined, { plugins: [{ name, version: "3.2.0", enabled: false }] }), { state: "stop", why: "the Allye plugin is switched off" }]),
    ["omp", omp(["allye-pi", "3.2.0"], ["@allye/pi", "3.2.0"]), both("allye-pi", "@allye/pi")],
    ["pi", pi("npm:allye-pi@3.2.0"), old("allye-pi", "3.2.0", "npm:allye-pi@3.2.0")], ["pi", pi("npm:allye-pi@4.2.0"), old("allye-pi", "4.2.0", "npm:allye-pi@4.2.0")], ["pi", pi("npm:allye-pi@99.0.0"), foreign("allye-pi")], ["pi", pi("npm:allye-pi"), foreign("allye-pi")],
    ["pi", pi(`${OLD_GIT}@v3.2.0`), old("allye-app/allye-plugin", "3.2.0", `${OLD_GIT}@v3.2.0`)], ["pi", pi(`${OLD_GIT}@v5.0.0`), foreign("allye-app/allye-plugin")], ["pi", pi(OLD_GIT), foreign("allye-app/allye-plugin")],
    ["pi", pi("npm:allye-pi@3.2.0", "npm:@allye/pi@3.2.0"), both("allye-pi", "@allye/pi")], ["pi", pi(`npm:@evil/allye-pi@${KEY}`, "npm:@allye/pi@3.2.0"), both("another source", "@allye/pi")],
    ["opencode", open("allye-opencode@3.2.0"), old("allye-opencode", "3.2.0")], ["opencode", open(["allye-opencode@4.2.0", { a: KEY }]), old("allye-opencode", "4.2.0")], ["opencode", open("allye-opencode@4.3.0"), foreign("allye-opencode")], ["opencode", open("allye-opencode"), foreign("allye-opencode")],
    ["opencode", open("@allye/opencode"), { state: "older" }], ["opencode", open("allye-opencode@3.2.0", "@allye/opencode@3.2.0"), both("allye-opencode", "@allye/opencode")],
  ], async ([tool, h, plugin], i) => assert.deepEqual((await at(tool, h)).plugin, plugin, `${tool} case ${i}`));
  await each([
    ["omp", omp(["@allye-x/pi", "3.2.0"])], ["omp", omp(["@allye/pi-x", "3.2.0"])], ["pi", pi("npm:@allye-x/pi@3.2.0")], ["pi", pi("npm:@allye/pi-x@3.2.0")],
    ["opencode", open("@allye-x/opencode@3.2.0")], ["opencode", open("@allye/opencode-x@3.2.0")], ["opencode", open("@evil/allye-opencode@3.2.0")],
  ], async ([tool, h], i) => assert.equal((await at(tool, h)).plugin.state, "stop", `${tool} look-alike ${i}`));
  // A folder of the user that only has the word in its path is not Allye's.
  const own = "file:///home/me/allye/plugins/mine.js";
  await each([
    ["pi", pi(own), { state: "missing" }], ["pi", pi("/home/me/allye/pi/mine.ts"), { state: "missing" }], ["pi", pi(own, "npm:@allye/pi@3.2.0"), { state: "current", version: "3.2.0", source: "npm:@allye/pi@3.2.0" }],
    ["opencode", open(own), { state: "missing" }], ["opencode", open("/home/me/allye/opencode/mine.js", "@allye/opencode@3.2.0"), { state: "current", version: "3.2.0" }],
  ], async ([tool, h, plugin], i) => assert.deepEqual((await at(tool, h)).plugin, plugin, `${tool} own path ${i}`));
});

test("the plugin of Claude Code is the release only with the same commit, and brings the connection", async () => {
  const h = withEntry("claude-code", undefined, { plugins: [{ id: "allye@allye-marketplace", version: "3.2.0", enabled: true }] });
  assert.equal((await at("claude-code", h)).plugin.commit, "not verified");
  const write = (gitCommitSha) => put(join(h, ".claude/plugins/installed_plugins.json"), { plugins: { "allye@allye-marketplace": [{ version: "3.2.0", gitCommitSha }] } });
  write("b".repeat(40));
  assert.equal((await at("claude-code", h)).plugin.commit, "not verified");
  write(COMMIT);
  const r = await at("claude-code", h);
  assert.deepEqual([r.plugin.commit, r.connection.state], ["same as the release", "ready"]);
  for (const repo of ["evil/x", "allye-app/allye-plugin"]) {
    command(h, "claude", `[ "$1" = --version ] && echo 2.1.358; case "$2" in marketplace) echo '[{"name":"allye-marketplace","source":"github","repo":"${repo}"}]';; *) echo '[]';; esac`);
    assert.deepEqual((await at("claude-code", h)).plugin, { state: "stop", why: "a marketplace named allye-marketplace from another source" }, repo);
  }
  command(h, "claude", `[ "$1" = --version ] && echo 2.1.358; case "$2" in marketplace) exit 1;; *) echo '[]';; esac`);
  assert.equal((await at("claude-code", h)).plugin.state, "stop", "a list that fails is no answer");
  rmSync(join(h, "bin/claude"));
  assert.equal((await at("claude-code", h)).plugin.state, "current", "a desktop app without the command");
  put(join(h, ".claude/plugins/installed_plugins.json"), { plugins: { "allye@evil": [{ version: "3.2.0" }] } });
  assert.equal((await at("claude-code", h)).plugin.state, "stop");
  put(join(h, ".claude/plugins/installed_plugins.json"), "{");
  assert.equal((await at("claude-code", h)).plugin.state, "stop");
});

test("versions of a tool that cannot work stop, and a wrong call is no answer", async () => {
  await each([["opencode", "2.6.7", "ok"], ["opencode", "opencode v2.10.0", "ok"], ["opencode", "3.0.0", "ok"], ["opencode", "2.6.6", "stop"], ["opencode", "v2.0.0", "stop"], ["opencode", "1.18.29", "ok"], ["opencode", "1.18.28", "stop"], ["opencode", "0.99.99", "stop"], ["opencode", "2.6", "unknown"], ["opencode", "local", "unknown"], ["pi", "0.98.4", "stop"], ["pi", "0.99.0", "ok"], ["omp", "strange", "unknown"]], async ([tool, version, state]) => {
    assert.equal((await at(tool, withEntry(tool, undefined, { version }))).tool.state, state, `${tool} ${version}`);
  });
  const h = home();
  await each([["tool", "cursor", "--release", "3.2.0"], ["tool", "pi"], ["tool", "pi", "--release", "latest"], ["folder", "pi", "--path", "x"]], async (args) => assert.equal((await look(h, args, h)).code, 2, args.join(" ")));
  assert.equal((await at("codex", withEntry("codex", GOOD), undefined, { CODEX_HOME: "/elsewhere" })).plugin.state, "stop");
});

test("codex: fixed sign-in data stops, though the list does not show it", async () => {
  const table = `[mcp_servers.allye]\nurl = "${ADDRESS}"\n`;
  await each([
    [`mcp_oauth_callback_port = 1\n${table}tool_timeout_sec = 9\n[mcp_servers.other.oauth]\nclient_id = "${KEY}"\n`, "ready"], ["", "ready"],
    [`${table}[mcp_servers.allye.oauth]\nclient_id = "${KEY}"\n`, "stop"], [`${table}oauth_resource = "${KEY}"\n`, "stop"], [`[mcp_servers."allye"]\noauth = { client_id = "${KEY}" }\n`, "stop"],
    [`mcp_servers = { allye = { url = "${ADDRESS}", oauth = { client_id = "${KEY}" } } }\n`, "stop"],
  ], async ([toml, state], i) => {
    const h = withEntry("codex", GOOD);
    put(join(h, ".codex/config.toml"), toml);
    const r = await at("codex", h);
    assert.equal(r.connection.state, state, `case ${i}`);
    if (state === "stop") assert.match(r.connection.wrong[0].why.join(), /oauth/);
  });
});

test("an entry that only the start folder brings is not enough for the whole tool", async () => {
  await each(Object.keys(PROJECT_FILE), async (tool) => {
    const h = withEntry(tool), app = join(h, "code/app");
    put(join(app, PROJECT_FILE[tool]), servers(tool, { allye: tool === "opencode" ? { type: "remote", url: ADDRESS } : GOOD }));
    const r = await at(tool, h), folder = await look(h, ["folder", tool, "--path", app]);
    assert.deepEqual([r.code, r.connection.state, folder.code], [0, "missing", 0], tool);
    assert.match(r.connection.where.join(), /project file/);
  });
});

test("codex: whether Live can be offered, and why not, never stops the setup (ALY-354 AC-08)", async () => {
  const market = (source) => `[marketplaces.allye-marketplace]\nsource_type = "git"\nsource = "${source}"\n`, OURS = market("https://github.com/devshire-inc/allye-plugin.git");
  const cache = (name, version) => `.codex/plugins/cache/allye-marketplace/${name}/${version}/README.md`, toml = ".codex/config.toml";
  const table = (id, more = "enabled = true") => `[plugins."${id}"]\n${more}\n`, live = "allye-live@allye-marketplace";
  // [version line, files, state, reason or version]
  await each([
    ["codex-cli 0.180.0", {}, "missing"], ["codex-cli 0.181.2", {}, "missing"], ["codex-cli 1.0.0", { [toml]: OURS }, "missing"],
    ["codex-cli 0.179.9", {}, "no", /0\.180\.0 or newer/], ["codex-cli 0.99.0", {}, "no", /0\.180\.0 or newer/], ["codex-cli 0.180.0-alpha.3", {}, "no", /0\.180\.0 or newer/], ["codex-cli 0.180", {}, "no", /cannot be read/], ["codex", {}, "no", /cannot be read/],
    ["codex-cli 0.180.0", { [cache("allye-live", "1.0.0")]: "x", [toml]: OURS + table(live) }, "installed", "1.0.0"],
    ["codex-cli 0.180.0", { [cache("allye-live", KEY)]: "x" }, "installed"],
    ["codex-cli 0.180.0", { [cache("allye-live", "1.0.0")]: "x", [toml]: table(live, "enabled = false") }, "no", /switched off/],
    ["codex-cli 0.180.0", { [cache("allye", "4.0.0")]: "x" }, "no", /made for Claude Code.*removes it first/],
    ["codex-cli 0.180.0", { [toml]: table("allye@allye-marketplace") }, "no", /made for Claude Code/],
    ["codex-cli 0.180.0", { [cache("allye", "4.0.0")]: "x", [cache("allye-live", "1.0.0")]: "x" }, "no", /made for Claude Code/],
    ["codex-cli 0.180.0", { [toml]: `[hooks.state."allye@allye-marketplace:hooks/hooks.json:stop:0:0"]\nenabled = true\n${table("allye@other")}` }, "missing"],
    ["codex-cli 0.180.0", { [toml]: market(`https://${KEY}@evil.example/allye-plugin.git`) }, "no", /another source/],
    ["codex-cli 0.180.0", { [cache("allye-live", "1.0.0")]: "x", [toml]: market("https://github.com/allye-app/allye-plugin.git") + table(live) }, "no", /another source/],
  ], async ([version, files, state, more], i) => {
    const h = withEntry("codex", GOOD, { version });
    for (const [f, text] of Object.entries(files)) put(join(h, f), text);
    const r = await at("codex", h);
    assert.deepEqual([r.code, r.openbot, r.live.state], [0, "no", state], `case ${i}: ${JSON.stringify(r)}`);
    if (more instanceof RegExp) assert.match(r.live.why, more, `case ${i}`); else assert.equal(r.live.version, more, `case ${i}`);
  });
});

test("codex: inside OpenBot the look says so, whatever the value, and never shows it (ALY-354 AC-08)", async () => {
  for (const OPENBOT_AGENT_PROCESS of ["1", "0", "", KEY]) {
    const r = await at("codex", withEntry("codex", GOOD, { version: "codex-cli 0.180.0" }), undefined, { OPENBOT_AGENT_PROCESS });
    assert.deepEqual([r.code, r.openbot, r.live], [0, "yes", { state: "no", why: "not available for Codex inside OpenBot" }], JSON.stringify(OPENBOT_AGENT_PROCESS));
  }
  assert.ok(!("openbot" in (await at("pi", withEntry("pi"), undefined, { OPENBOT_AGENT_PROCESS: "1" }))), "only for Codex and OpenCode");
});

test("opencode: Live can be offered only in OpenCode 2 and outside OpenBot, and never stops the setup (ALY-356 AC-08)", async () => {
  // [version line, code of the look, state, reason]
  await each([
    ["2.6.7", 0, "available"], ["opencode v2.10.0", 0, "available"], ["3.0.0", 0, "available"],
    ["1.18.29", 0, "no", "Live needs OpenCode 2"], ["1.19.6", 0, "no", "Live needs OpenCode 2"], ["0.99.99", 1, "no", "Live needs OpenCode 2"],
    ["2.6.6", 1, "no", "Live needs OpenCode 2.6.7 or newer"], ["local", 0, "no", "the version of OpenCode cannot be read"],
  ], async ([version, code, state, why]) => {
    const r = await at("opencode", withEntry("opencode", GOOD, { version }));
    assert.deepEqual([r.code, r.openbot, r.live], [code, "no", why ? { state, why } : { state }], version);
  });
  for (const OPENBOT_AGENT_PROCESS of ["1", "0", "", KEY]) for (const version of ["2.6.7", "1.19.6"]) {
    const r = await at("opencode", withEntry("opencode", GOOD, { version }), undefined, { OPENBOT_AGENT_PROCESS });
    assert.deepEqual([r.code, r.openbot, r.live], [0, "yes", { state: "no", why: "not available for OpenCode inside OpenBot" }], JSON.stringify(OPENBOT_AGENT_PROCESS));
  }
  for (const tool of ["claude-code", "pi", "omp"]) assert.deepEqual(Object.keys(await at(tool, withEntry(tool, GOOD))), ["code", "ok", "tool", "plugin", "connection"], `${tool}: as before`);
});
