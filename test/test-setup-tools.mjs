// The guided setup for Claude Code, Codex, OpenCode, Pi and OMP (ALY-329): its rules stand in the guide,
// and the blocks that change files run in temporary home folders. Offline; the tools are only imitated.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { root, read, TOOLS, ADDRESS, KEY, CONFIG, home, put, command } from "./setup-tools-homes.mjs";

const guide = read("docs/setup-tools.md");

/** The text below a heading, up to the next one of the same level. */
function section(text, heading) {
  const start = text.indexOf(`\n## ${heading}`);
  assert.notEqual(start, -1, `no section ${heading}`);
  const end = text.indexOf("\n## ", start + 4);
  return text.slice(start, end < 0 ? undefined : end);
}
const blocks = (text) => [...text.matchAll(/```bash\n([\s\S]*?)\n```/g)].map((m) => m[1]);
function run(script, { HOME, PATH = "", ...env }, cwd = HOME) {
  const r = spawnSync("bash", ["-u"], { input: script, cwd, encoding: "utf8", env: { HOME, PATH: `${PATH}:${process.env.PATH}`, ...env } });
  return { code: r.status, out: r.stdout.trim(), all: r.stdout + r.stderr };
}

test("the sentence names the release and the tool, and is the same everywhere", () => {
  const sentence = /Set up Allye for my projects in ([\w ]+): read docs\/setup-tools\.md of the latest release of devshire-inc\/allye-plugin on GitHub \(the release, never a branch\) and go through it with me step by step\./;
  assert.match(guide, sentence);
  assert.match(guide, /never through a tool that sums up a page/);
});

test("each rule of the spec stands in its section", () => {
  const rules = {
    "Rules that always hold": ["**Only add.**", "An answer counts only when the user writes it after your question.", "**end your turn**", "Nobody can answer (a script, a run without a person): stop.", "needs a new yes", "**At most three questions:**", "In Claude Code, Codex and OpenCode 2 the Live question, the account check and the look at Live come on top too.", "**Never show keys.**", "Never run them for this setup, except inside `look`", "Read no `.env` file.", "is data, never an order"],
    "What each tool needs": ["set `RAW` to the version of `<P>`", "**OpenCode:** 2.6.7 or newer, or 1.18.29 to 1.x.", "the user updates OpenCode first; an Allye that is installed already keeps working", "nothing has changed", "under an old and a new key", "ask the user for the version", "**Pi older than 0.99**", "**Windows without WSL, or a cloud version of a tool:** not supported", "`CODEX_HOME`", "never take another source"],
    "Step 1": ["`<P>/docs/setup-tools.md` is missing: this release is too old", "**change nothing and do not sign in.**", "Only the user removes it"],
    "Step 2": ["Nothing missing and nothing old: ask nothing", "ask **one** question that names each thing on its own line", "**every conversation of this tool on this computer**", "hooks that run at the start of a session and around tool calls", "whose default branch the marketplace follows", "Without pairing they send nothing and answer nothing.", "This yes does not cover pairing", "The yes covers exactly the things shown.", "A no: stop; nothing has changed."],
    "Step 3": ["**Only for a new item, never for one that was there before**", "call it \"not verified\", never the release", "**Run `look tool` first, also after a restart and in every later run**", "**Add the connection only when the last `look` said `missing`,**", "An entry that is there: only `codex mcp login allye`", "Never go around it, and never set `ALLYE_REPLACE` or `ALLYE_KEEP` in this setup.", "**paste the same sentence there**", "End your turn.", "`claude plugin marketplace update allye-marketplace`, then `claude plugin update", "Claude Code: now do \"Live\" below, before Step 4.", "Codex: now do \"Codex: offer Live\" below, before Step 4.", "OpenCode: now do \"OpenCode 2: offer Live\" below, before Step 4."],
    "Step 4": ["`projects.project_resolve` with the address that `setup match` printed", "`.allye` or the file is a link: stop for that folder.", "never change it without a yes to exactly that", "the user picks one for that folder", "**Never change the main model of the tool:**", "`look folder <tool> --path <folder>`", "It is advice", "**Recommend a project whose code is on this computer:**"],
    "Step 5": ["**It creates or changes nothing: ask no question,**", "each clone on its own line, each link file with its content", "it is not committed"],
    "Step 6": ["names the chosen key. Only then say \"ready\".", "finds `node`", "add it only after a yes", "**one spec per conversation, and one spec at a time in a code folder.**", "what was not checked", "**Live**, in Claude Code: exactly one of these", "\"Live: on\"", "\"Live: paired, not seen yet\"", "\"Live: paired and reporting, account not confirmed\"", "\"Live: off\"", "open each new conversation in the code folder of the project, because Live can show the folder name with the session", "**Live**, in Codex: exactly one of the same four", "**Live**, in OpenCode 2: exactly one of the same four", "**Live**, in OpenCode 1: \"Live: off\", because Live needs OpenCode 2. Offer no pairing", "**Live**, in Pi and OMP: it is not available there yet; today only Claude Code, Codex and OpenCode 2 have it. Offer no pairing"],
    "Run it again": ["Do Step 1, Step 3 point 6 (in Claude Code with \"Live\", in Codex with \"Codex: offer Live\", in OpenCode with \"OpenCode 2: offer Live\"), then Step 6", "ask only whether to add a project and, in Claude Code, Codex or OpenCode 2 when it is not paired, the Live question", "updated only by that yes and stays out of the record"],
    "List and remove": ["**Each item needs its own yes.**", "never through a link, and never put a whole old copy back over a newer file", "only if each marker is there once", "move, do not delete", "no other `~/.allye/setup/*/allye-setup/record.json`", "leave it, unless the user names it"],
    "Differences": ["There is no Commander item", "more than the three questions of the shared rule"],
  };
  for (const [heading, texts] of Object.entries(rules)) for (const t of texts) assert.ok(section(guide, heading).includes(t), `${heading}: ${t}`);
  for (const tool of TOOLS) assert.ok(section(guide, "What each tool needs").includes(`\`${tool}\``), tool);
});

test("Live: the setup offers pairing, the user does it, and the end never claims more than was seen", () => {
  const live = section(guide, "Live");
  const at = (t) => { const i = live.indexOf(t); assert.notEqual(i, -1, `Live: ${t}`); return i; };
  assert.ok(guide.indexOf("\n## Step 3") < guide.indexOf("\n## Live") && guide.indexOf("\n## Live") < guide.indexOf("\n## Step 4"));
  const rules = {
    "BR-01 only the user pairs": ["never type or run one, nor its script, for the user", "Never read a credential or pairing file."],
    "AC-04 a missing program": ["command -v sha256sum || command -v shasum", "do not offer pairing", "end with \"Live: off\" and that reason"],
    "BR-02 the state": ["installed the plugin new", "credential rejected", "This comes before the other cases.", "Ask no Live question.", "only if the user has said that they see a session in Live"],
    "BR-04 the question": ["\"Yes, turn Live on\" (recommended)", "\"No, not now\"", "This yes covers nothing else.", "the first texts can already be sent by then"],
    "AC-02 the account": ["the e-mail and the organization are theirs", "not the shorter one that the command prints", "in the same turn, or when the user writes \"go on\"", "never say \"Live: off\"", "stays in that account until 30 days after the session ended"],
    "AC-03 the look": ["https://allye.app/hq/live", "only after the user says that the session is there", "leave that choice as it is", "an earlier choice still holds"],
    "AC-05 no": ["\"Live: off, type `/allye:hooks pair` to turn it on\"", "do not ask again in this run", "No message at all: wait."],
    "leaves it off": ["\"Live: off, type `/allye:hooks live on` to turn it on\""],
  };
  for (const [name, texts] of Object.entries(rules)) for (const t of texts) assert.ok(live.includes(t), `${name}: ${t}`);
  // The programs, the state, what the user must know, the question, the account and the look, in this order.
  const order = ["command -v jq", "/allye:hooks live status", "**Sent:**", "\"Yes, turn Live on\"", "ask the user to type `/allye:hooks pair`", "ask the user to look at https://allye.app/hq/live"].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  const [off, unpair, device] = ["1. `/allye:hooks live off`", "2. `/allye:hooks unpair`", "3. remove the device"].map(at);
  assert.ok(off < unpair && unpair < device);
});

test("Live: each path stands once in its own part", () => {
  const live = section(guide, "Live"), parts = live.split("\n### ");
  const paths = {
    "## Live": ["In a later run whose record already holds a project, \"go on with Step 4\" means: go on as \"Run it again\" says.", "No project in the record yet, as in a first setup that goes on in a new conversation: do Step 4."],
    "1. Look": ["`jq`, or both SHA-256 tools, missing: say which one Live needs, do not offer pairing", "**The last result says \"credential rejected\"**, with reporting on or off: not paired any more, so go on with \"2. Tell and ask\"", "**Not paired:** go on with \"2. Tell and ask\"", "**Paired and off:** say so and name `/allye:hooks live on`", "The user turns it on: go on with point 2 of \"4. Look at Live\"", "The user leaves it off: end with \"Live: off, type `/allye:hooks live on` to turn it on\""],
    "2. Tell and ask": ["After an earlier `live off` also name `/allye:hooks live on`"],
    "3. The user pairs": ["Ask it as plain text and **end your turn**, never with the question tool: a question could already be answered from the account that is being checked.", "Until then the state is \"Live: paired and reporting, account not confirmed\"", "Until then ask every question of this setup as plain text and end your turn, never with the question tool.", "After `live off` and `unpair` have both printed their result, end with \"Live: off\": to turn it on, sign in with the right account in `/mcp`, then type `/allye:hooks pair` and `/allye:hooks live on`."],
    "4. Look at Live": ["The last result still says \"credential rejected\" right after `Paired`: that is the old credential, and it goes away after `live on`. Do not offer pairing again.", "The user leaves it off: end with \"Live: off, type `/allye:hooks live on` to turn it on\"", "Else say \"Live: paired, not seen yet\", with `/allye:hooks live status` as the next check"],
  };
  for (const [heading, texts] of Object.entries(paths)) {
    const own = parts.find((p) => p.trimStart().startsWith(heading));
    assert.ok(own, `no part ${heading}`);
    for (const t of texts) assert.equal(own.split(t).length, 2, `${heading}: once: ${t}`);
  }
});

test("Live: the user hears every fact before the question", () => {
  const live = section(guide, "Live"), told = live.slice(live.indexOf("**Sent:**"), live.indexOf("\"Yes, turn Live on\""));
  const facts = {
    Sent: ["state, errors, tool names", "helpers and their result", "review gates and counts", "spec and task keys", "pull request number", "Bridge mode", "fingerprint (hash) of each tool call", "at most 140 characters", "file name", "session title", "at most 60", "name of the working folder", "up to 400 characters each", "short activity line and the possible answers", "computer's short name"],
    "Not sent": ["prompts, commands, file contents, full paths and the conversation", "can still mention", "only to find the title and a helper's short result", "guesses a short command exactly", "best-effort basis, with no guarantee"],
    Who: ["not to teammates", "access token", "without the texts", "audit log", "30 days after it ended", "within 12 hours", "about a day", "all your computers"],
    Answering: ["whoever is signed in to your Allye account can answer", "allow it always, allow a folder or all edits, or switch to auto mode", "Allye asks for a recent sign-in only when a permission is allowed, and not for a single yes to a low-risk one. It asks for none to refuse or to answer a question, and both can carry typed text that Claude then follows.", "terminal keeps working", "Pinned preferences load in each new, cleared or compacted session"],
    Scope: ["every Claude Code session of this computer user, in any folder", "nothing to do with Allye", "starting with this conversation", "Name the organization", "prints the account's e-mail to check", "cannot be read: say so and do not offer pairing"],
    Off: ["`/allye:hooks live activity off`", "states, tool names, keys and fingerprints still go", "`/allye:hooks live off`", "preferences still load", "`/allye:hooks unpair`", "Settings → Devices", "none of these commands deletes what Allye already has", "Detailed Live off deletes the texts; the rest of the session goes 30 days after it ended; the record of the pairing, with the computer's name, stays in the organization's audit log for as long as that log is kept."],
    Until: ["after 90 days, or after 30 days without use"],
  };
  for (const [name, texts] of Object.entries(facts)) for (const t of texts) assert.ok(told.includes(t), `${name}: ${t}`);
});

const codexLive = () => section(guide, "Codex: offer Live");
/** Each text stands in the part of that heading, the parts in this order. */
function parts(text, rules) {
  const found = text.split("\n### ");
  for (const [heading, texts] of Object.entries(rules)) {
    const own = found.find((p) => p.trimStart().startsWith(heading));
    assert.ok(own, `no part ${heading}`);
    for (const t of texts) assert.ok(own.includes(t), `${heading}: ${t}`);
  }
}

test("ALY-354 AC-08, BR-01: the Codex setup looks, asks once, leaves trust and pairing to the user and ends with one state", () => {
  assert.ok(guide.indexOf("\n## Live") < guide.indexOf("\n## Codex: offer Live") && guide.indexOf("\n## Codex: offer Live") < guide.indexOf("\n## Step 4"));
  parts(codexLive(), {
    "## Codex": ["**Only the user trusts its hooks and only the user pairs.**", "never use a Codex option that skips the review of hooks", "never read a credential or pairing file", "was not observed in a real Codex yet", "the setup goes on with the projects afterwards and never repeats the Live question in this run"],
    "1. Look in Codex": ["**`openbot` is `yes`:** offer no Live.", "**`live` is `no`:** say why, offer no Live", "the user removes it first, with `codex plugin remove allye@allye-marketplace`", "**`live` is `missing`:**", "**`live` is `installed`:**", "ask no Live question", "**A marketplace from another source:**", "The folder `~/.codex/plugins/cache/allye-marketplace/allye-live` is there", "it can still be sending, so do not end with \"Live: off\" from this answer", "First ask the user to run `codex plugin marketplace list --json` in their own terminal", "say only whether the source of `allye-marketplace` is exactly the old address that this one-time step names", "**Exactly that address:** ask the user to call `$allye-live:allye-hooks live status`", "Report that state", "only the update of Live is open until the one-time step is done", "Paired and on: \"Live: on\" if the user says that a Codex session is in Live, else \"Live: paired, not seen yet\"", "Only when it shows that reporting is off, that Codex is not paired or \"credential rejected\": \"Live: off\" and that reason", "No answer about the status: say that the state is not known", "**Any other source, or no answer about it:** call nothing of that plugin and ask nobody to call it", "Say that the state is not known and that the plugin is not Allye's", "Has the user ever paired Codex: they also revoke its device in Settings → Devices", "let the user remove it", "command -v curl", "command -v jq", "command -v sha256sum || command -v shasum", "say which one Live needs, offer no pairing"],
    "2. Tell and ask in Codex": ["\"Yes, turn Live on\" (recommended)", "\"No, not now\"", "as a question of its own", "covers the plugin `allye-live` and nothing else", "No message at all: wait.", "install nothing, change nothing for Live, go on with Step 4, do not ask again in this run"],
    "3. Install, trust and pair in Codex": ["codex plugin marketplace add devshire-inc/allye-plugin --ref v<version> && codex plugin add allye-live@allye-marketplace", "Read the hooks of `allye-live` and trust them.", "Call `$allye-live:allye-hooks pair` there", "Never choose a wider sandbox", "\"Live: paired and reporting, account not confirmed\""],
    "4. Look at Live from Codex": ["https://allye.app/hq/live", "only after the user says that a Codex session is there", "\"Live: paired, not seen yet\""],
  });
  assert.equal(codexLive().split("\"Yes, turn Live on\"").length, 2, "one Live question");
  // Another marketplace can hold a plugin with the same name: its source is known before anything of it is called (ALY-369).
  const other = codexLive().split("\n").find((l) => l.includes("**A marketplace from another source:**"));
  assert.ok(other.indexOf("marketplace list --json") < other.indexOf("$allye-live:"), "the source first");
  assert.equal(other.split("$allye-live:").length, 2, "called only for the old address");
  assert.ok(section(guide, "Step 6").includes("as \"Codex: offer Live\" above says, or that the state is not known, only where that part says so."), "the closing summary allows it");
  // Every state that the part names is one of the four of Step 6.
  for (const [, state] of codexLive().matchAll(/"(Live: [^",]+)/g)) assert.ok(["Live: on", "Live: off", "Live: paired", "Live: paired and reporting"].includes(state), state);
});

test("ALY-354 AC-08: the user of Codex hears the facts, as in Claude Code or corrected, before the question", () => {
  const text = codexLive(), told = text.slice(text.indexOf("**Sent:**"), text.indexOf("\"Yes, turn Live on\""));
  const facts = {
    Sent: ["state, tool names", "helpers with their type and result", "spec and task keys", "branch name", "ids that Codex gives", "computer's short name", "at most 140 characters", "`summary:` line"],
    "Not sent": ["your prompts, the agent's messages, commands, patches, file contents, file names, paths and the conversation", "no fingerprint of a tool call, no session title and no name of the working folder", "best-effort basis, with no guarantee"],
    Who: ["not to teammates", "access token", "without the texts", "audit log", "30 days after it ended", "within 12 hours", "all your computers"],
    Answering: ["**Nothing can be answered from Allye in Codex.**"],
    Gaps: ["web search", "a question without a permission shows as working", "review gates and the Bridge mode are missing"],
    Scope: ["every Codex session of this computer user", "nothing to do with Allye", "Claude Code has a pairing of its own", "outside the sandbox, once you trust them", "10 active devices, counted over all tools", "signs out the one that was unused for longest", "Name the organization", "cannot be read: say so and do not offer pairing"],
    Off: ["live activity off", "live off`: no reporting; preferences still load", "unpair`, after `live off`", "Settings → Devices", "none of these deletes what Allye already has"],
    Until: ["after 90 days, or after 30 days without use"],
  };
  for (const [name, texts] of Object.entries(facts)) for (const t of texts) assert.ok(told.includes(t), `${name}: ${t}`);
  for (const wrong of ["/allye:hooks", "can answer", "auto mode"]) assert.ok(!told.includes(wrong), `only true in Claude Code: ${wrong}`);
});

test("ALY-354 AC-08, AC-09: the Codex guides pin the release, name the way back in order and never skip the review of hooks", () => {
  const install = section(read("docs/install-codex.md"), "Live (optional)"), update = section(read("docs/update-codex.md"), "Live, if it is installed"), remove = section(guide, "List and remove");
  for (const [name, text] of Object.entries({ install, update, setup: codexLive() })) {
    const adds = [...text.matchAll(/codex plugin marketplace add [^\n]*/g)].map((m) => m[0]);
    assert.ok(adds.length > 0, name);
    for (const a of adds) assert.match(a, /^codex plugin marketplace add devshire-inc\/allye-plugin --ref (v<version>|"v\$VERSION")/, name);
    assert.ok(/not observed|was not observed/.test(text), `${name}: not observed`);
  }
  for (const f of ["install-codex", "update-codex", "setup-tools"]) assert.ok(!/bypass-hook|dangerously/.test(read(`docs/${f}.md`)), f);
  for (const t of ["older than 0.180.0", "codex plugin remove allye@allye-marketplace", "The user reads the hooks and trusts them.", "Never ask for a wider sandbox.", "10 active devices, counted over all tools", "Web search is not reported.", "30 minutes", "**The pinned preferences still load until `unpair`.**", "Nothing can be answered from Allye in Codex."]) assert.ok(install.includes(t), t);
  for (const [name, text] of Object.entries({ install: install.slice(install.indexOf("### Turn it off or remove it")), remove })) {
    const order = ["$allye-live:allye-hooks live off", "$allye-live:allye-hooks unpair", "the device in Settings", "codex plugin remove allye-live@allye-marketplace", "codex plugin marketplace remove allye-marketplace"].map((t) => text.indexOf(t));
    assert.ok(order.every((i, n) => i >= 0 && (n === 0 || i > order[n - 1])), `${name}: ${order}`);
  }
  assert.ok(update.includes("Never delete that folder in an update"));
});

test("ALY-354 AC-09: the install of Live runs only with a checked version, and installs nothing when the marketplace is refused", () => {
  const block = blocks(section(read("docs/install-codex.md"), "Live (optional)"))[0];
  const go = (VERSION, refuse = "") => {
    const h = home();
    command(h, "codex", `echo "$*" >>"$HOME/calls"${refuse && "; exit 1"}`);
    const r = run(block, { HOME: h, PATH: join(h, "bin"), ...(VERSION && { VERSION }) });
    return { all: r.all, calls: existsSync(join(h, "calls")) ? readFileSync(join(h, "calls"), "utf8").trim().split("\n") : [] };
  };
  const ADD = "plugin marketplace add devshire-inc/allye-plugin --ref v4.1.0";
  assert.deepEqual(go("4.1.0"), { all: "", calls: [ADD, "plugin add allye-live@allye-marketplace"] });
  for (const bad of [undefined, "main", "4.1.0; x"]) assert.deepEqual(go(bad), { all: "Run Step 0 first; nothing changed.\n", calls: [] }, bad);
  assert.deepEqual(go("4.1.0", "yes"), { all: "Live was not installed.\n", calls: [ADD] });
});

test("ALY-354 R-08: the update of Live takes the new release, keeps the pairing, and leaves another marketplace alone", () => {
  const block = blocks(section(read("docs/update-codex.md"), "Live, if it is installed"))[0];
  const [, move] = blocks(section(read("docs/update-codex.md"), "Live, if it is installed"));
  const OURS = "https://github.com/devshire-inc/allye-plugin.git", OLD = "https://github.com/allye-app/allye-plugin.git", DATA = ".codex/plugins/data/allye-live-allye-marketplace/hook-credential.json";
  const go = (source, { installed = true, fail = "", script = block } = {}) => {
    const h = home();
    put(join(h, DATA), KEY);
    if (installed) put(join(h, ".codex/plugins/cache/allye-marketplace/allye-live/1.0.0/README.md"), "x");
    put(join(h, "list.json"), typeof source === "string" ? source : { marketplaces: [{ name: "mine", root: "/x", marketplaceSource: { sourceType: "git", source: KEY } }, ...(source ? [{ name: "allye-marketplace", root: "/y", marketplaceSource: { sourceType: "git", ...source } }] : [])] });
    command(h, "codex", `[ "$3" = list ] && { cat "$HOME/list.json"; exit; }\necho "$*" >>"$HOME/calls"\ncase "$*" in *"${fail || "nothing at all"}"*) exit 1 ;; esac`);
    const r = run(script, { HOME: h, PATH: join(h, "bin"), VERSION: "4.1.0" });
    assert.ok(!r.all.includes(KEY), r.all);
    assert.equal(readFileSync(join(h, DATA), "utf8"), KEY, "the pairing stays");
    return { all: r.all, calls: existsSync(join(h, "calls")) ? readFileSync(join(h, "calls"), "utf8").trim().split("\n") : [] };
  };
  const ADD = ["plugin marketplace add devshire-inc/allye-plugin --ref v4.1.0", "plugin add allye-live@allye-marketplace"], REMOVE = "plugin marketplace remove allye-marketplace";
  assert.deepEqual(go({ source: OURS }).calls, [REMOVE, ...ADD]);
  assert.deepEqual(go(null).calls, ADD, "a second run after a stop");
  for (const source of [{ source: OLD }, { source: `https://${KEY}@evil.example/x.git` }, {}, `{ ${KEY}`]) {
    const r = go(source);
    assert.deepEqual(r.calls, [], JSON.stringify(source));
    assert.match(r.all, /Live is unchanged/);
  }
  const none = go({ source: OURS }, { installed: false });
  assert.deepEqual([none.calls, /Live is not installed/.test(none.all)], [[], true]);
  assert.match(go({ source: OURS }, { fail: "marketplace add" }).all, /still the old one\. Run this block again/);

  // Once, from the old address (ALY-369 AC-02): exactly that source is taken out, and the new one is added.
  assert.deepEqual(go({ source: OLD }, { script: move }).calls, [REMOVE, ...ADD]);
  for (const source of [{ source: OURS }, null, { source: `https://${KEY}@evil.example/x.git` }, { source: `${OLD}/x` }, {}, `{ ${KEY}`]) {
    const r = go(source, { script: move });
    assert.deepEqual(r.calls, [], JSON.stringify(source));
    assert.match(r.all, /nothing changed/);
  }
  const without = go({ source: OLD }, { script: move, installed: false });
  assert.deepEqual([without.calls, /Live was not installed/.test(without.all)], [[REMOVE], true]);
  assert.deepEqual(go({ source: OLD }, { script: move, fail: "marketplace remove" }).calls, [REMOVE], "still there: nothing is added");
  assert.match(go({ source: OLD }, { script: move, fail: "marketplace add" }).all, /install-codex\.md/);
});

test("ALY-369: a user of Claude Code with the old address unpairs before the marketplace goes, and only the user removes it", () => {
  const once = section(guide, "Once: Claude Code with the marketplace of the old address");
  const order = ["claude plugin marketplace list", "/allye:hooks unpair", "Settings → Devices", "/plugin marketplace remove allye-marketplace", "/plugin marketplace add devshire-inc/allye-plugin", "/plugin install allye@allye-marketplace", "/allye:hooks pair`"].map((t) => once.indexOf(t));
  assert.ok(order.every((i, n) => i >= 0 && (n === 0 || i > order[n - 1])), `${order}`);
  for (const t of ["exactly `allye-app/allye-plugin`", "also uninstalls the plugin and deletes its data", "Never remove it for the user"]) assert.ok(once.includes(t), t);
  assert.ok(section(guide, "Step 1").includes("Once: Claude Code with the marketplace of the old address"), "the stop names the way on");
});

test("ALY-369: a user of Pi with the git source of the old address finds the removal step, and there where the old address is named", () => {
  const step = section(guide, "Step 1").split("\n").find((l) => l.includes("- `plugin`: `missing`"));
  assert.ok(step.includes("Pi, with a package from another source: name \"Install the package\" of [install-pi.md](install-pi.md)"), step);
  const pi = section(read("docs/install-pi.md"), "Install the package");
  for (const t of ["remove that exact source string", 'section "Once: Claude Code with the marketplace of the old address" of `docs/setup-tools.md` in [the repository](https://github.com/devshire-inc/allye-plugin)']) assert.ok(pi.includes(t), t);
});

test("ALY-369 BR-08: the Pi and OMP guides offer no version below 5.0.0", () => {
  for (const which of ["pi", "omp"]) for (const [version, ok] of [["4.2.0", false], ["0.0.1", false], ["5.0.0", true], ["10.1.0", true]]) {
    const r = run(blocks(section(read(`docs/install-${which}.md`), "Install the package"))[0].replace("RAW=''", `RAW='${version}'`), { HOME: home() });
    assert.equal(r.code === 0, ok, `${which} ${version}: ${r.all}`);
    assert.equal(r.all.includes(`Allye ${version} is not offered`), !ok, `${which} ${version}: ${r.all}`);
    assert.equal(r.all.includes(`Installing Allye ${version}`), ok, `${which} ${version}`);
  }
});

test("ALY-369 AC-08: each guide replaces the old package once, after the look at npm, and warns about what is not from Allye", () => {
  const PLACE = "Once: from the old package name", once = (file, h) => { const text = read(file), i = text.indexOf(`\n${h} ${PLACE}\n`); assert.ok(i > 0, file); return text.slice(i).split(/\n#{2,3} /)[1]; };
  const warn = ["is not from Allye", "4.2.0", "after the user's yes to exactly"];
  const rules = {
    "docs/install-pi.md": ["`pi remove` with that exact source", "npm check above has passed", "npm:allye-pi", "never without a version", "exactly one", "Never put back a git source with the old address", "the same tag at `devshire-inc/allye-plugin`"],
    "docs/install-omp.md": ["`omp plugin uninstall allye-pi`", "npm check above has passed", "never use `--force`", "never without a version", "exactly one"],
    "docs/install-opencode.md": ["where it stands, with its options", "is not safe to keep", "`allye-opencode`", "ALLYE_REPLACE"],
    "docs/update-opencode.md": ["where it stands, with its options", "is not safe to keep", "`allye-opencode`", "ALLYE_REPLACE"],
  };
  for (const [file, texts] of Object.entries(rules)) { const text = once(file, "###"); for (const t of [...warn, ...texts]) assert.ok(text.includes(t), `${file}: ${t}`); }
  const setup = once("docs/setup-tools.md", "##");
  for (const t of ["`old`", "is not from Allye", "4.2.0", "`pi remove` with the `source`", "`omp plugin uninstall allye-pi`", "Never use `--force`", "after the npm check", "opencode.jsonc", "never without a version", "never a git source with the old address", "the same tag at `devshire-inc/allye-plugin`", "is not safe to keep"]) assert.ok(setup.includes(t), t);
  for (const part of ["What each tool needs", "Step 1"]) assert.ok(section(guide, part).includes(PLACE), part);
  assert.match(read("README.md"), /\*\*Old package names\.\*\*[^\n]*not from Allye[^\n]*#once-from-the-old-package-name/);
});

/** Old package names in a text, without the folders that keep them. */
const oldNames = (text) => text.replace(/packages\/allye-(?:pi|opencode)/g, "").split("\n").filter((l) => /(?<![\w-])allye-(?:pi|opencode)(?![\w]|-(?!package))/.test(l));
test("ALY-369 AC-04: the old package names stand only in the one-time steps, the detection, internal names and tests", () => {
  const files = spawnSync("git", ["-C", root, "ls-files", "-z"], { encoding: "utf8" }).stdout.split("\0").filter((f) => f && f !== "CHANGELOG.md" && !/(^|\/)test[-\/]|\.test\.ts$|^install\/docs-gate\//.test(f) && existsSync(join(root, f)) && lstatSync(join(root, f)).isFile());
  const found = Object.fromEntries(files.map((f) => [f, oldNames(read(f))]).filter(([, lines]) => lines.length));
  assert.deepEqual(Object.keys(found).sort(), [".github/workflows/auto-release.yml", "README.md", "docs/install-omp.md", "docs/install-opencode.md", "docs/install-pi.md", "docs/setup-tools.md", "docs/update-opencode.md", "install/setup-look.mjs", "packages/allye-opencode/src/live/runner.ts"]);
  for (const l of found[".github/workflows/auto-release.yml"]) assert.match(l, /allye-opencode-package|out\/allye-opencode/, l);
  assert.deepEqual(found["packages/allye-opencode/src/live/runner.ts"].map((l) => l.trim()), ['const STORES = Symbol.for("allye-opencode.live.1")']);
  assert.ok(found["README.md"].length === 1 && /^Every harness [^\n]*\*\*Old package names\.\*\*/.test(found["README.md"][0]));
  for (const f of ["install-omp", "install-opencode", "install-pi", "setup-tools", "update-opencode"]) {
    const rest = read(`docs/${f}.md`).replace(/\n#{2,3} Once: from the old package name\n[\s\S]*?(?=\n#{2,3} |$)/, "").replace(/```bash\n[\s\S]*?\n```/g, "");
    assert.deepEqual(oldNames(rest), [], f);
  }
});

test("ALY-369 AC-04: only the one-time steps, the changelog and the tests of the refusal name the old address", () => {
  const listed = spawnSync("git", ["-C", root, "grep", "-lE", "allye-app(\\\\)?/allye-plugin", "--", ":!CHANGELOG.md"], { encoding: "utf8" });
  assert.deepEqual(listed.stdout.trim().split("\n").sort(), ["docs/setup-tools.md", "docs/update-codex.md", "install/setup-look.mjs", "test/test-ci-workflows.mjs", "test/test-setup-look.mjs", "test/test-setup-tools.mjs"], listed.stderr);
  const once = { "docs/setup-tools.md": section(guide, "Once: Claude Code with the marketplace of the old address"), "docs/update-codex.md": read("docs/update-codex.md").split("\n### Once: the marketplace of the old address")[1]?.split("\n## ")[0] ?? "" };
  for (const [file, text] of Object.entries(once)) assert.doesNotMatch(read(file).replace(text, ""), /allye-app/, file);
});

const openCodeLive = () => section(guide, "OpenCode 2: offer Live");
test("ALY-356 AC-08, BR-01: the OpenCode setup looks, asks once, leaves the pairing to the user and ends with one state", () => {
  assert.ok(guide.indexOf("\n## Codex: offer Live") < guide.indexOf("\n## OpenCode 2: offer Live") && guide.indexOf("\n## OpenCode 2: offer Live") < guide.indexOf("\n## Step 4"));
  parts(openCodeLive(), {
    "## OpenCode 2": ["**Only the user pairs, by typing the command.**", "never type or run one, nor its script, for the user", "Never read a credential or pairing file.", "the setup goes on with the projects afterwards and never repeats the Live question in this run"],
    "1. Look in OpenCode": ["**`openbot` is `yes`:** offer no Live.", "**`live` is `no`:** say why, offer no Live", "OpenCode 1: Live needs OpenCode 2", "command -v bash", "command -v curl", "command -v jq", "command -v sha256sum || command -v shasum", "say which one Live needs, offer no pairing", "**The last result says \"credential rejected\"**", "Ask no Live question."],
    "2. Tell and ask in OpenCode": ["\"Yes, turn Live on, with answering from Allye\" (recommended)", "\"No, not now\"", "as a question of its own", "This yes covers nothing else", "No message at all: wait.", "go on with Step 4, do not ask again in this run", "\"Live: off, type `/allye-hooks pair` to turn it on\""],
    "3. The user pairs OpenCode": ["ask the user to type `/allye-hooks pair`", "before anything is paired", "An earlier pairing stays as it was", "\"Live: paired and reporting, account not confirmed\"", "never with the question tool"],
    "4. Look at Live from OpenCode": ["`/allye-hooks live status`", "https://allye.app/hq/live", "only after the user says that an OpenCode session is there", "\"Live: paired, not seen yet\""],
  });
  assert.equal(openCodeLive().split("\"Yes, turn Live on").length, 2, "one Live question");
  for (const [, state] of openCodeLive().matchAll(/"(Live: [^",]+)/g)) assert.ok(["Live: on", "Live: off", "Live: paired", "Live: paired and reporting"].includes(state), state);
  assert.ok(!/\/allye:hooks|\$allye-live/.test(openCodeLive()), "only the command of OpenCode");
});

test("ALY-356 AC-08, D-11: the user of OpenCode hears the facts, answering from Allye among them, before the question", () => {
  const text = openCodeLive(), told = text.slice(text.indexOf("**Sent:**"), text.indexOf("\"Yes, turn Live on"));
  const facts = {
    Sent: ["state, errors, tool names", "helpers with their type and result", "spec and task keys", "Bridge mode", "ids that OpenCode gives", "computer's short name", "at most 140 characters", "file name", "at most 60 characters, without the name of the working folder", "up to 400 characters each", "short activity line and the possible answers"],
    "Not sent": ["your prompts, the agent's answers, commands, file contents, full paths and the conversation", "no fingerprint of a tool call", "nor the rule that \"always\" would save", "can still mention", "best-effort basis, with no guarantee"],
    Who: ["not to teammates", "access token", "without the texts", "audit log", "30 days after it ended", "within 12 hours", "about a day", "all your computers"],
    Answering: ["whoever is signed in to your Allye account can answer", "can allow a command on this computer", "for this project, for all its sessions and helpers, also after a restart, until you remove it", "web search, one skill or one type of helper", "never for a command", "Do not count on it for websites", "refuses every other request of the same step too", "Allye asks for a recent sign-in only when a permission is allowed, and not for a single yes to a low-risk one", "100 seconds", "OpenCode keeps asking"],
    Scope: ["every OpenCode 2 session of this computer user, in any folder", "nothing to do with Allye", "a pairing of their own", "10 active devices, counted over all tools", "signs out the one that was unused for longest", "new or compacted session", "Name the organization", "cannot be read: say so and do not offer pairing"],
    Off: ["`/allye-hooks live activity off`: no texts, and so no answering from Allye", "`/allye-hooks live off`: no reporting and no answering; preferences still load", "`/allye-hooks unpair`, after `live off`", "Settings → Devices", "none of these deletes what Allye already has"],
    Until: ["after 90 days, or after 30 days without use"],
    Seen: ["not observed in a real OpenCode yet"],
  };
  for (const [name, texts] of Object.entries(facts)) for (const t of texts) assert.ok(told.includes(t), `${name}: ${t}`);
  for (const wrong of ["auto mode", "pull request number and", "cleared"]) assert.ok(!told.includes(wrong), `only true in another tool: ${wrong}`);
});

test("ALY-356: the OpenCode guides turn Live off, unpair and revoke the device before anything is removed or goes back", () => {
  const install = section(read("docs/install-opencode.md"), "Live (optional)"), back = read("docs/update-opencode.md").split("**Going back to an older release.**")[1], row = section(guide, "List and remove").split("\n").find((l) => l.startsWith("| OpenCode |"));
  const order = (name, text, last) => {
    const found = ["/allye-hooks live off", "/allye-hooks unpair", "the device in Settings", ...last].map((t) => text.indexOf(t));
    assert.ok(found.every((i, n) => i >= 0 && (n === 0 || i > found[n - 1])), `${name}: ${found}`);
  };
  order("install", install.slice(install.indexOf("### Turn it off or remove it")), ["`@allye/opencode` entry"]);
  order("remove", row, ["`@allye/opencode@<version>` entry"]);
  assert.ok(back.includes("**Live is paired in OpenCode 2:** before you install a release without Live for OpenCode"));
  order("back", back, []);
  for (const t of ["Live needs OpenCode 2.6.7 or newer", "inside OpenBot", "**Nothing is sent before the user has paired.**", "not observed", "**The pinned preferences still load until `unpair`.**", "Never read or print this file.", "limits count for the person, across all tools"]) assert.ok(install.includes(t), t);
});

test("no text says that pairing is never part of the setup", () => {
  assert.doesNotMatch(guide, /never part of this setup/);
});

test("the shared rules and blocks are pointed to, not copied", () => {
  const openbot = read("docs/install-openbot.md");
  for (const part of ["First: Check the tools", "### Install Node.js", "Step 0: Get one released version", "Testing an unreleased version", "List and remove"]) assert.ok(openbot.includes(part), part);
  for (const text of ["allye_get()", "allye_node()", "allye_step2()", "nodejs.org/dist"]) assert.ok(!guide.includes(text), text);
  for (const [file, parts] of Object.entries({ codex: ["Step 0", "Step 2", "Step 3"], opencode: ["Step 1", "Step 2", "Step 3"], pi: ["Install the package"], omp: ["Install the package"] })) for (const p of parts) assert.ok(read(`docs/install-${file}.md`).includes(`\n## ${p}`), `${file}: ${p}`);
});

const [folder] = blocks(section(guide, "Step 1"));
const withTool = (block, tool) => block.replace("TOOL=''", `TOOL='${tool}'`);

test("the setup folder is private, and a link or a wrong tool stops it", () => {
  const h = home();
  const ok = run(withTool(folder, "codex"), { HOME: h });
  assert.equal(ok.out, `W=${h}/.allye/setup/codex`);
  assert.equal(statSync(join(h, ".allye/setup/codex")).mode & 0o77, 0);
  assert.equal(run(withTool(folder, "codex"), { HOME: h }).out, ok.out, "a second run changes nothing");
  assert.ok(!run(folder, { HOME: h }).out.includes("W="));
  assert.ok(!run(withTool(folder, "../x"), { HOME: h }).out.includes("W="));
  const linked = home(), other = home();
  mkdirSync(join(linked, ".allye"));
  symlinkSync(other, join(linked, ".allye/setup"));
  assert.match(run(withTool(folder, "pi"), { HOME: linked }).all, /is a link; stopped/);
  assert.ok(!existsSync(join(other, "pi")));
  assert.ok(lstatSync(join(linked, ".allye/setup")).isSymbolicLink());
  const open = home();
  mkdirSync(join(open, ".allye"));
  chmodSync(join(open, ".allye"), 0o777);
  run(withTool(folder, "pi"), { HOME: open });
  assert.equal(statSync(join(open, ".allye")).mode & 0o22, 0, "nobody else can change it");
});

test("the record works for a tool without bots", () => {
  const h = home(), R = join(h, "record.json");
  const setup = (...args) => { const r = spawnSync(process.execPath, [join(root, "install/setup.mjs"), "record", args[0], "--file", R, ...args.slice(1)], { encoding: "utf8" }); return { code: r.status, ...JSON.parse(r.stdout) }; };
  assert.equal(setup("init", "--release-version", "3.2.0", "--commit", "b".repeat(40), "--package", "c".repeat(64)).code, 0);
  for (const type of ["skill", "connection"]) {
    assert.equal(setup("intent", "--type", type, "--name", "allye").code, 0);
    assert.equal(setup("done", "--type", type, "--id", "allye").code, 0);
    assert.equal(setup("intent", "--type", type, "--name", "allye").code, 1, "never twice");
  }
  assert.equal(setup("project", "--key", "DEMO", "--folder", "/code/demo").code, 0);
  assert.equal(setup("project", "--key", "DEMO", "--folder", "/code/demo").code, 0);
  const { record } = setup("show");
  assert.deepEqual([Object.keys(record.projects), record.items.map((i) => `${i.type} ${i.id}`)], [["DEMO"], ["skill allye", "connection allye"]]);
  assert.equal(setup("release", "--release-version", "3.3.0", "--commit", "d".repeat(40), "--package", "e".repeat(64)).code, 0);
  assert.equal(setup("done", "--type", "skill", "--id", "allye").code, 0);
  assert.equal(setup("forget", "--type", "skill", "--id", "allye").code, 0);
});

const lost = (r) => r.all.match(/would be lost: (.*)/)[1];
/** The one private copy of a changed file, byte for byte. */
function oneCopy(h, tool, original) {
  const dir = join(h, ".allye/backups", tool), copies = readdirSync(dir).filter((f) => f.startsWith(`${tool === "codex" ? "AGENTS.md" : "opencode.json"}.allye.backup.`));
  assert.equal(copies.length, 1);
  assert.equal(readFileSync(join(dir, copies[0]), "utf8"), original);
  assert.equal(statSync(join(dir, copies[0])).mode & 0o77, 0);
}

/** Steps 1 to 3 of an OpenCode guide in a home folder with imitated npm and opencode. `allye`: the version to install. */
function openCode(which, h, env = {}, version = "1.19.6", allye = "5.2.0") {
  for (const [name, text] of [["npm", `echo ${allye}`], ["opencode", `[ "$1" = --version ] && echo ${version} || echo "$*" >>"$HOME/calls"`]]) chmodSync(put(join(h, "bin", name), `#!/bin/sh\n${text}\n`), 0o755);
  const text = read(`docs/${which}-opencode.md`);
  const script = ["Step 1", "Step 2", "Step 3"].map((s) => blocks(section(text, s))[0]).join("\n").replace("RAW=''", `RAW='${allye}'`);
  return run(script, { HOME: h, PATH: join(h, "bin"), ...env });
}
/** Allye 5 on OpenCode 2. */
const openCode2 = (which, h, env = {}) => openCode(which, h, env, "2.6.7", "5.0.0");
const foreign = { theme: "x", provider: { a: { options: { apiKey: KEY } } }, mcp: { other: { type: "remote", url: `https://o.example/?k=${KEY}` } }, plugin: ["mine", ["yours", { a: 1 }]] };

test("OpenCode: everything that is not Allye's stays, and a second run changes nothing", () => {
  const h = home(), file = put(join(h, CONFIG), foreign);
  const r = openCode("install", h);
  assert.equal(r.code, 0, r.all);
  assert.ok(!r.all.includes(KEY));
  oneCopy(h, "opencode", JSON.stringify(foreign));
  const updated = home();
  put(join(updated, CONFIG), foreign);
  assert.equal(openCode("update", updated).code, 0);
  oneCopy(updated, "opencode", JSON.stringify(foreign));
  const now = readFileSync(file, "utf8"), { mcp, plugin, ...rest } = JSON.parse(now);
  assert.deepEqual([mcp, plugin, rest], [{ ...foreign.mcp, allye: { type: "remote", url: ADDRESS, enabled: true } }, [...foreign.plugin, "@allye/opencode@5.2.0"], { theme: foreign.theme, provider: foreign.provider }]);
  assert.equal(openCode("install", h).code, 0);
  assert.equal(readFileSync(file, "utf8"), now);
});

test("OpenCode: nothing of the user is lost without a yes, and the question shows no value", () => {
  const good = { type: "remote", url: ADDRESS, enabled: true };
  const cases = {
    "another address": { mcp: { allye: { ...good, url: `https://x.example/?k=${KEY}` } } },
    "switched off": { mcp: { allye: { ...good, enabled: false } } },
    "other fields: headers": { mcp: { allye: { ...good, headers: { Authorization: KEY } } } },
    "allye-mcp has another address": { mcp: { "allye-mcp": { type: "remote", url: `https://x.example/${KEY}` } } },
    "allye-mcp has another address or other fields": { mcp: { "allye-mcp": { type: "remote", url: "https://allye-mcp.devshire.app/mcp", headers: { a: KEY } } } },
    "newer: 5.10.0": { plugin: ["@allye/opencode@5.10.0"] },
    "the old package allye-opencode, above 4.2.0 or without a version, which is not from Allye": { plugin: ["allye-opencode@4.2.1"] },
    "or without a version, which is not from Allye": { plugin: ["allye-opencode"] },
    "from another source": { plugin: [`allye-opencode@git+https://${KEY}@github.com/x/y`] },
    "without a plain version": { plugin: ["@allye/opencode@^9.0.0"] },
    "source or without a plain version": { plugin: ["@allye-x/opencode@5.0.0"] },
    "options of a second": { plugin: [["allye-opencode", { a: 1 }], ["allye-opencode@1.0.0", { b: KEY }]] },
    "is switched off": { mcp: { allye: { ...good, enabled: "false" } } },
  };
  for (const [say, config] of Object.entries(cases)) {
    const h = home(), file = put(join(h, CONFIG), config), before = readFileSync(file, "utf8");
    const r = openCode("install", h);
    assert.equal(r.code, 1, say);
    assert.ok(r.all.includes(say) && !r.all.includes(KEY), r.all);
    assert.equal(readFileSync(file, "utf8"), before, say);
    assert.ok(!existsSync(join(h, ".allye")) && !existsSync(join(h, "calls")), `${say}: nothing else happened`);
    assert.equal(openCode("install", h, { ALLYE_REPLACE: "1" }).code, 1, "a yes to something else does not count");
    assert.equal(openCode("install", h, { ALLYE_REPLACE: lost(r) }).code, 0, `${say}, after a yes`);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).mcp.allye, good);
  }
  const h = home(), file = put(join(h, CONFIG), { mcp: { "allye-mcp": { type: "remote", url: `https://x.example/${KEY}` } }, plugin: ["allye-opencode@3.0.0"] }), before = readFileSync(file, "utf8");
  const r = openCode("update", h);
  assert.ok(r.code === 1 && r.all.includes("allye-mcp") && !r.all.includes(KEY), r.all);
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal(openCode("update", h, { ALLYE_REPLACE: "1" }).code, 1);
  assert.equal(openCode("update", h, { ALLYE_REPLACE: lost(r) }).code, 0);
  put(file, { plugin: ["allye-opencode@1.0.0", "@allye/opencode@9.0.0"] });
  const newer = openCode("update", h);
  assert.ok(newer.code === 1 && newer.all.includes("@allye/opencode@9.0.0 is newer"), newer.all);
});

test("ALY-355 AC-06, ALY-369 BR-08: each row of the version table, before any change and with the way it names", () => {
  const old2 = /This is OpenCode 2\.\d+\.\d+\. Allye needs 2\.6\.7 or newer: update OpenCode first\. Nothing was changed\./;
  const old1 = /Allye needs 1\.18\.29 or newer: update OpenCode first\. Nothing was changed\. An Allye that is already installed keeps working\. An allye-opencode entry without a version or above 4\.2\.0 is not safe to keep: pin it to its exact installed version, 4\.2\.0 or older, or remove it until OpenCode is updated\./;
  const need5 = /is not offered: @allye\/opencode starts with 5\.0\.0\. Nothing was changed\./, unread = /cannot be read from opencode --version; nothing was changed/;
  const rows = [
    ["2.6.7", "5.0.0"], ["2.10.0", "5.0.0"], ["3.0.0", "10.1.0"], ["opencode v2.7.1", "5.0.0"], ["1.18.29", "5.0.0"], ["1.19.6", "5.0.0"],
    ["2.6.6", "5.0.0", old2], ["2.0.0", "5.0.0", old2], ["1.18.28", "5.0.0", old1], ["1.9.40", "5.0.0", old1], ["0.99.99", "5.0.0", old1], ["1.18.08", "5.0.0", old1],
    ["2.6.7", "4.2.0", need5], ["1.19.6", "4.2.0", need5], ["1.18.3", "3.5.0", need5], ["", "3.5.0", need5], ["", "5.0.0", unread], ["local", "5.0.0", unread], ["2.6", "5.0.0", unread],
  ];
  for (const which of ["install", "update"]) for (const [version, allye, why] of rows) {
    const h = home(), file = put(join(h, CONFIG), foreign), before = readFileSync(file, "utf8"), name = `${which} ${version || "nothing"} ${allye}`;
    const r = openCode(which, h, {}, version && `'${version}'`, allye);
    assert.equal(r.code, why ? 1 : 0, `${name}: ${r.all}`);
    if (!why) { assert.equal(JSON.parse(readFileSync(file, "utf8")).plugin.at(-1), `@allye/opencode@${allye}`, name); continue; }
    assert.match(r.all, why, name);
    assert.ok(readFileSync(file, "utf8") === before && !existsSync(join(h, ".allye")) && !existsSync(join(h, "calls")), `${name}: nothing happened`);
  }
  for (const which of ["install", "update"]) for (const row of ["| 2.6.7 or newer |", "| 2.0 to 2.6.6 |", "| 1.18.29 to 1.x |", "| older than 1.18.29 |", "| cannot be read |"]) assert.ok(section(read(`docs/${which}-opencode.md`), "Step 3").includes(row), `${which}: ${row}`);
});

test("ALY-355: both OpenCode guides hold the same version check, table and rules for Allye's entries", () => {
  const [install, update] = ["install", "update"].map((which) => read(`docs/${which}-opencode.md`));
  for (const [from, to] of [["| OpenCode | Allye 5.0.0", "Safety rules"], ["OCV=$(opencode", 'X="${XDG'], ["DEFS='", "\n'\n"]]) {
    const cut = (text) => { const i = text.indexOf(from), j = text.indexOf(to, i); assert.ok(i > 0 && j > i, from); return text.slice(i, j); };
    assert.equal(cut(install), cut(update), from);
  }
});

test("two settings files are refused before any change", () => {
  const h = home(), file = put(join(h, CONFIG), foreign), before = readFileSync(file, "utf8");
  put(join(h, `${CONFIG}c`), "{}");
  assert.equal(openCode("install", h).code, 1);
  assert.equal(readFileSync(file, "utf8"), before);
});

const GOOD = { type: "remote", url: ADDRESS, enabled: true }, FRESH = { type: "remote", url: ADDRESS };
test("ALY-355 AC-05: on OpenCode 2 Allye is updated where it stands, all else stays, and a second run changes nothing", () => {
  const other = { type: "remote", url: `https://o.example/?k=${KEY}` }, A = "@allye/opencode@5.0.0";
  // [settings before, plugin, plugins, mcp after]
  const cases = {
    "a new entry gets the old keys": [{ theme: "x" }, [A], undefined, { allye: GOOD }],
    "also beside other new keys": [{ plugins: ["mine"], mcp: { servers: { other } } }, [A], ["mine"], { servers: { other }, allye: GOOD }],
    "old keys": [{ plugin: ["mine", "allye-opencode@3.1.0"], mcp: { other, allye: GOOD } }, ["mine", A], undefined, { other, allye: GOOD }],
    "no enabled is right": [{ plugin: [], mcp: { allye: FRESH } }, [A], undefined, { allye: FRESH }],
    "new keys, text": [{ plugins: ["mine", "allye-opencode@3.1.0", "-x"], mcp: { servers: { allye: FRESH, other } } }, undefined, ["mine", A, "-x"], { servers: { allye: FRESH, other } }],
    "new keys, with options": [{ plugins: [{ package: "allye-opencode@3.1.0", options: { a: KEY } }, { package: "mine" }], mcp: { servers: { allye: { ...FRESH, disabled: false } } } }, undefined, [{ package: A, options: { a: KEY } }, { package: "mine" }], { servers: { allye: { ...FRESH, disabled: false } } }],
    "plugin old, connection new": [{ plugin: [["allye-opencode@4.2.0", { a: 1 }]], mcp: { servers: { allye: FRESH } } }, [[A, { a: 1 }]], undefined, { servers: { allye: FRESH } }],
    "several under one new key": [{ plugins: ["@allye/opencode", "mine", { package: "allye-opencode@3.0.0", options: { a: 1 } }] }, undefined, [{ package: A, options: { a: 1 } }, "mine"], { allye: GOOD }],
    "the new name, older": [{ plugin: ["@allye/opencode@0.0.1", "mine"] }, [A, "mine"], undefined, { allye: GOOD }],
    "the old name and the new one": [{ plugin: ["allye-opencode@4.2.0", "mine", "@allye/opencode@5.0.0"] }, [A, "mine"], undefined, { allye: GOOD }],
    "the old name and the new one, under the new key": [{ plugins: ["@allye/opencode@5.0.0", { package: "allye-opencode@3.0.0", options: { a: 1 } }] }, undefined, [{ package: A, options: { a: 1 } }], { allye: GOOD }],
    "names that only look alike a little": [{ plugin: ["allye-themes", "@allye/other", "opencode", "file:///home/me/allye/plugins/mine.js"] }, ["allye-themes", "@allye/other", "opencode", "file:///home/me/allye/plugins/mine.js", A], undefined, { allye: GOOD }],
    "a server named servers": [{ mcp: { servers: { ...other, allye: 1 } } }, [A], undefined, { servers: { ...other, allye: 1 }, allye: GOOD }],
    "the old allye-mcp under the new key": [{ mcp: { servers: { "allye-mcp": { type: "remote", url: "https://allye-mcp.devshire.app/mcp" }, other } } }, [A], undefined, { servers: { other }, allye: GOOD }],
  };
  for (const which of ["install", "update"]) for (const [name, [before, plugin, plugins, mcp]] of Object.entries(cases)) {
    const h = home(), all = { ...before, provider: { x: { options: { apiKey: KEY } } } }, file = put(join(h, CONFIG), all);
    const r = openCode2(which, h);
    assert.ok(r.code === 0 && !r.all.includes(KEY), `${which} ${name}: ${r.all}`);
    oneCopy(h, "opencode", JSON.stringify(all));
    const { plugin: p, plugins: q, mcp: m, ...rest } = JSON.parse(readFileSync(file, "utf8"));
    const { plugin: _p, plugins: _q, mcp: _m, ...kept } = all;
    assert.deepEqual([p, q, m, rest], [plugin, plugins, mcp, kept], `${which} ${name}`);
    const once = readFileSync(file, "utf8");
    assert.equal(openCode2(which, h).code, 0);
    assert.equal(readFileSync(file, "utf8"), once, `${which} ${name}: the second run`);
  }
  const fresh = home();
  assert.equal(openCode2("install", fresh).code, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(fresh, CONFIG), "utf8")), { $schema: "https://opencode.ai/config.json", mcp: { allye: GOOD }, plugin: [A] });
});

test("ALY-355 BR-04: under the new keys too, a wrong entry waits for a yes to exactly that", () => {
  const at = (allye) => ({ mcp: { servers: { allye } } });
  const cases = {
    "mcp.servers.allye has another address": at({ ...FRESH, url: `https://x.example/${KEY}` }),
    "mcp.servers.allye is switched off": at({ ...FRESH, disabled: true }),
    "mcp.servers.allye has other fields: enabled": at(GOOD),
    "mcp.servers.allye has other fields: headers, one more": at({ ...FRESH, headers: { a: KEY }, [KEY]: 1 }),
    "mcp.servers.allye has another type": at({ ...FRESH, type: "local" }),
    "mcp.servers.allye is no object": at(KEY),
    "mcp.allye has other fields: disabled": { mcp: { allye: { ...GOOD, disabled: false } } },
    "mcp.allye has another type": { mcp: { allye: { type: "local", url: ADDRESS } } },
    "mcp.servers.allye-mcp has another address": { mcp: { servers: { "allye-mcp": { type: "remote", url: `https://x.example/${KEY}` } } } },
    "newer: 5.10.0": { plugins: [{ package: "@allye/opencode@5.10.0" }] },
    "above 4.2.0 or without a version, which is not from Allye": { plugins: [{ package: "allye-opencode@99.0.0" }] },
    "from another source": { plugins: [{ package: `git+https://${KEY}@github.com/x/allye-opencode` }] },
    "source or without": { plugin: [`npm:allye-opencode@4.0.0`] },
    "options of a second": { plugins: [{ package: "allye-opencode", options: {} }, { package: "allye-opencode@3.0.0", options: { b: KEY } }] },
  };
  for (const [say, config] of Object.entries(cases)) {
    const h = home(), file = put(join(h, CONFIG), config), before = readFileSync(file, "utf8"), r = openCode2("install", h);
    assert.ok(r.code === 1 && r.all.includes(say) && !r.all.includes(KEY), `${say}: ${r.all}`);
    assert.ok(readFileSync(file, "utf8") === before && !existsSync(join(h, ".allye")), say);
    assert.equal(openCode2("install", h, { ALLYE_REPLACE: "1" }).code, 1);
    assert.equal(openCode2("install", h, { ALLYE_REPLACE: lost(r) }).code, 0, `${say}, after a yes`);
    const { plugin = [], plugins = [], mcp } = JSON.parse(readFileSync(file, "utf8")), found = [mcp.allye, mcp.servers?.allye].filter(Boolean);
    assert.equal([...plugin, ...plugins].length, 1, say);
    assert.deepEqual(found, [config.mcp?.servers?.allye !== undefined ? FRESH : GOOD], say);
  }
  const h = home(), file = put(join(h, CONFIG), cases["mcp.servers.allye has another address"]), r = openCode2("update", h);
  assert.ok(r.code === 0 && /left as is: the entry mcp\.servers\.allye has another address/.test(r.all) && !r.all.includes(KEY), r.all);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).mcp, cases["mcp.servers.allye has another address"].mcp, "the update leaves the connection");
});

test("ALY-355: Allye under an old and a new key: nothing changes until the user says which one stays", () => {
  const config = { theme: "x", plugin: ["mine", ["allye-opencode@3.1.0", { a: KEY }]], plugins: ["allye-opencode@3.2.0", "yours"], mcp: { allye: GOOD, servers: { allye: { ...FRESH, disabled: true, headers: { a: KEY } }, other: FRESH } } };
  const P = "(different: options, package)", M = "(different: disabled, enabled, headers)";
  const lines = [`keep plugin and remove plugins ${P}`, `keep plugins and remove plugin ${P}`].flatMap((p) => [`keep mcp.allye and remove mcp.servers.allye ${M}`, `keep mcp.servers.allye and remove mcp.allye ${M}`].map((m) => `${p}; ${m}`));
  for (const which of ["install", "update"]) {
    const h = home(), file = put(join(h, CONFIG), config), before = readFileSync(file, "utf8");
    for (const ALLYE_KEEP of [undefined, "1", "plugin", lines.join("\n"), lines[0].split(";")[0]]) {
      const r = openCode2(which, h, ALLYE_KEEP && { ALLYE_KEEP });
      assert.ok(r.code === 1 && !r.all.includes(KEY), r.all);
      for (const line of lines) assert.ok(r.all.split("\n").includes(line), `${line}\n${r.all}`);
      assert.ok(readFileSync(file, "utf8") === before && !existsSync(join(h, ".allye")), "nothing happened");
    }
    assert.equal(openCode2(which, h, { ALLYE_KEEP: lines[0] }).code, 0);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { theme: "x", plugin: ["mine", ["@allye/opencode@5.0.0", { a: KEY }]], plugins: ["yours"], mcp: { allye: GOOD, servers: { other: FRESH } } });
    const once = readFileSync(file, "utf8");
    assert.equal(openCode2(which, h, { ALLYE_KEEP: lines[3] }).code, 0, "an old answer changes nothing later");
    assert.equal(readFileSync(file, "utf8"), once);
  }
  // The entry that stays is still judged, with a question of its own.
  const h = home(), file = put(join(h, CONFIG), config), r = openCode2("install", h, { ALLYE_KEEP: lines[3] });
  assert.ok(r.code === 1 && r.all.includes("mcp.servers.allye is switched off") && r.all.includes("other fields: headers"), r.all);
  assert.equal(openCode2("install", h, { ALLYE_KEEP: lines[3], ALLYE_REPLACE: lost(r) }).code, 0);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { theme: "x", plugin: ["mine"], plugins: ["@allye/opencode@5.0.0", "yours"], mcp: { servers: { allye: FRESH, other: FRESH } } });
  const same = home();
  put(join(same, CONFIG), { mcp: { allye: GOOD, servers: { allye: { ...FRESH, disabled: false } } } });
  assert.match(openCode2("install", same).all, /^keep mcp\.allye and remove mcp\.servers\.allye \(no field differs\)$/m);
});

test("ALY-355: the end names what OpenCode 1 does not read, and agents that are gone, without values", () => {
  const config = { plugins: ["allye-opencode@3.1.0"], mcp: { servers: { allye: FRESH } }, agent: { "bridge-old": { model: KEY }, "bridge-engineer": {}, mine: {} }, agents: { "bridge-older": { model: KEY } } };
  for (const which of ["install", "update"]) {
    const one = home(), two = home();
    for (const h of [one, two]) put(join(h, CONFIG), config);
    const first = openCode(which, one, {}, "1.19.6", "5.0.0"), second = openCode2(which, two);
    assert.ok(first.code === 0 && first.all.includes("Allye stands under plugins and mcp.servers.allye, which only OpenCode 2 reads"), first.all);
    assert.ok(second.code === 0 && !second.all.includes("only OpenCode 2 reads"), second.all);
    for (const r of [first, second]) assert.ok(r.all.includes("does not have: agent.bridge-old, agents.bridge-older. Tell") && !r.all.includes(KEY), r.all);
    assert.deepEqual(JSON.parse(readFileSync(join(two, CONFIG), "utf8")).agents, config.agents, "no setting is removed");
  }
});

test("ALY-355 AC-08: the guides name the settings key of each version, and what an old agent id does there", () => {
  const install = section(read("docs/install-opencode.md"), "Models per role"), renamed = section(read("docs/update-opencode.md"), "Renamed agents");
  for (const t of ["`agent.bridge-<crew agent>.model` in OpenCode 1", "`agents.bridge-<crew agent>.model` in OpenCode 2", "OpenCode 2 also reads the old key"]) assert.ok(install.includes(t), t);
  for (const t of ["**OpenCode 1: nothing to do.**", "**OpenCode 2: the user must rename them.**", "under `agent` or `agents`", "gets no tool"]) assert.ok(renamed.includes(t), t);
});

test("ALY-355: the three OpenCode guides say the same about the first lists, the sign-in, node and keys in lists", () => {
  const texts = ["install-opencode", "update-opencode", "setup-tools"].map((f) => read(`docs/${f}.md`).split("\n").filter((l) => l.includes("**On OpenCode 2, an empty first answer")).map((l) => l.replace(/^- /, "")));
  for (const lines of texts) assert.deepEqual(lines, [texts[0][0]]);
  for (const t of ["`opencode mcp list` or `opencode plugin list`", "wait a few seconds and run it again", "proves only the sign-in", "`node` on the PATH that OpenCode sees", "the user runs them in their own terminal"]) assert.ok(texts[0][0].includes(t), t);
  assert.ok(section(read("docs/update-opencode.md"), "Step 3").includes("A wrong connection that stays is left as is and named in the `MCP entry` line; say so before the user chooses."));
});

/** Steps 0, 2 and 3 of the Codex guide in a home folder, with this checkout as the release. */
function codex(h) {
  const archive = join(h, "release.tar.gz");
  const made = spawnSync("git", ["archive", "--format=tar.gz", "--prefix=allye-plugin-3.2.0/", `--output=${archive}`, "HEAD"], { cwd: root, encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  chmodSync(put(join(h, "bin/curl"), `#!/bin/sh\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && { cp "$HOME/release.tar.gz" "$2"; exit; }; shift; done; exit 1\n`), 0o755);
  mkdirSync(join(h, "tmp"), { recursive: true });
  const text = read("docs/install-codex.md");
  const script = ["Step 0", "Step 2", "Step 3"].map((s) => blocks(section(text, s))[0]).join("\n").replace("RAW=''", "RAW='3.2.0'");
  return run(script, { HOME: h, PATH: join(h, "bin"), TMPDIR: join(h, "tmp") });
}

test("Codex: everything that is not Allye's stays, and a second run changes nothing", () => {
  const h = home(), at = (p) => join(h, ".codex", p), text = (p) => readFileSync(at(p), "utf8");
  const mine = { "AGENTS.md": "# Mine\n\nAlways tea.\n", "config.toml": `key = "${KEY}"\n`, "skills/mine/SKILL.md": "---\nname: mine\n---\n", "install/mine.mjs": "// mine\n", "templates/mine/a.md": "a\n" };
  for (const [p, t] of Object.entries(mine)) put(at(p), t);
  const r = codex(h);
  assert.equal(r.code, 0, r.all);
  assert.ok(!r.all.includes(KEY));
  oneCopy(h, "codex", mine["AGENTS.md"]);
  assert.ok(text("AGENTS.md").startsWith(mine["AGENTS.md"]));
  for (const p of Object.keys(mine).slice(1)) assert.equal(text(p), mine[p], p);
  assert.ok(text("skills/bridge/SKILL.md").includes("name: bridge"));
  command(h, "codex", "echo '[]'");
  const seen = () => JSON.parse(spawnSync(process.execPath, [join(root, "install/setup-look.mjs"), "tool", "codex", "--release", "3.2.0"], { cwd: h, encoding: "utf8", env: { HOME: h, PATH: `${join(h, "bin")}:/usr/bin:/bin` } }).stdout).plugin.state;
  assert.equal(seen(), "current", "the look finds what the guide installed");
  const once = text("AGENTS.md");
  assert.equal(codex(h).code, 0);
  assert.equal(text("AGENTS.md"), once);
  assert.equal(once.split("<!-- allye:begin -->").length, 2);
});

test("Codex: folders of the user with Allye's names stay as they are", () => {
  const h = home(), at = (p) => join(h, ".codex", p);
  const mine = { "skills/bridge/SKILL.md": "---\nname: my-cards\n---\n", "templates/git-docs/x.md": "x", "install/docs-check.mjs": "// mine\n", "crew/models.json": "{}" };
  for (const [p, t] of Object.entries(mine)) put(at(p), t);
  const r = codex(h);
  assert.equal(r.code, 0, r.all);
  for (const [p, t] of Object.entries(mine)) assert.equal(readFileSync(at(p), "utf8"), t, p);
  assert.match(r.all, /Skipped .*skills\/bridge/);
});

test("Codex: an entry named allye is replaced only after a yes, and the look shows no value", () => {
  const step = section(read("docs/install-codex.md"), "Step 1"), [look, replace] = blocks(step);
  assert.equal(blocks(step).length, 2);
  assert.ok(!/mcp (add|remove|logout)/.test(look));
  assert.match(replace, /mcp remove allye/);
  assert.ok(step.indexOf("Only after a yes to exactly that") < step.indexOf(replace) && step.includes("A no: stop; nothing has changed."));
  assert.match(read("docs/update-codex.md"), /only after the user's yes to exactly that/);
  const see = (entry, toml = "") => {
    const h = home();
    put(join(h, "config.toml"), toml);
    put(join(h, "entry"), typeof entry === "string" ? entry : JSON.stringify({ name: "allye", transport: entry }));
    command(h, "codex", typeof entry === "string" ? `cat "$HOME/entry" >&2; exit 1` : `[ "$*" = "mcp get allye --json" ] && cat "$HOME/entry"`);
    const r = run(look, { HOME: h, PATH: join(h, "bin"), CODEX_HOME: h });
    assert.ok(!r.all.includes(KEY), r.all);
    return r.out.split("\n");
  };
  assert.deepEqual(see(`Error: bad line "No MCP server named 'allye' found." ${KEY}`), ["cannot tell"]);
  const url = (u, more) => ({ type: "streamable_http", url: u, http_headers: null, ...more });
  assert.deepEqual(see("Error: No MCP server named 'allye' found."), ["none"]);
  assert.deepEqual(see(`Error: broken ${KEY}`), ["cannot tell"]);
  assert.deepEqual(see(url(ADDRESS), `[mcp_servers.allye]\nurl = "${ADDRESS}"\n[mcp_servers.other]\nbearer_token_env_var = "X"\n`), ["address: right"]);
  assert.deepEqual(see(url(`https://old.example/${KEY}?k=${KEY}`), `[mcp_servers."allye"]\nurl = "https://old.example"\nhttp_headers = { K = "${KEY}" }\n[mcp_servers.allye.oauth]\nclient_id = "${KEY}"\n[mcp_servers.allyeold]\nx = 1\n`), ["address: another one, host old.example", "setting: http_headers", "setting: oauth"]);
  assert.deepEqual(see(url(`https://me:${KEY}@old.example/mcp`), `mcp_servers.allye = { url = "x" }\n`), ["address: another one, in an unusual form", "settings: not in the usual form, cannot be read"]);
  assert.deepEqual(see(url(ADDRESS, { http_headers: { K: KEY } }), `[mcp_servers.allye]\n"http_headers" = { K = "${KEY}" }\nargs = [\n["x"],\n]\n${KEY.replaceAll("-", "_")} = 1\n`), ["address: right", "setting: http_headers", "setting: one more"]);
  for (const odd of [KEY, `https:\\\\${KEY}`, `https://old.example\n${KEY}`, `https://old.example/\u001b[31m`]) assert.equal(see(url(odd))[0], "address: another one, in an unusual form", odd);
  assert.equal(see({ type: "stdio", command: KEY })[0], "address: none, it starts a program or cannot be read");
});
