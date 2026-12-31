# Allye — OpenBot setup guide

Paste this sentence into the chat of any OpenBot bot:

> Set up Allye for my projects: read docs/install-openbot.md of the latest release of devshire-inc/allye-plugin on GitHub (the release, never a branch) and go through it with me step by step.

Everything below is for the bot that gets the sentence, the setup bot. The result is one Commander bot per chosen project. Each spec then runs in its own thread, with its own temporary helpers and its own copy of the code. Parts of a spec that do not depend on each other are built at the same time, each by one Engineer in a further copy; packages in those copies are installed only after a yes in that thread.

This guide holds only what is special to OpenBot. The steps and their rules stand in [setup-projects.md](setup-projects.md): **read that file in full first.** `<W>` is your workspace, `<S>` is `<W>/allye-setup` and `<R>` is `<S>/record.json`.

- Use only the tools of OpenBot named here. Find them with `openbot.tool_search`, run them with `openbot.tool_call`. One is missing: stop and say which. There is no way around it through files of OpenBot itself.
- **The user answers three times and signs in once:** one yes at the start for what is missing, the projects, and one yes for the final list. Ask nothing else unless shared rule "One question at a time" names it.
- Call no memory tool of OpenBot during the setup. Write nothing into the workspace of another bot.

## First: Check the tools

Always, also for a test of an unreleased version, and before any other step. This block only looks. Run it in `<W>`:

```bash
allye_tools() {
  local t v bad=0
  for t in git curl tar gzip awk node npm gh; do
    if ! command -v "$t" >/dev/null 2>&1; then
      echo "$t: missing"; case "$t" in npm|gh) ;; *) bad=1 ;; esac
    elif [ "$t" = node ]; then
      v=$(node -p 'process.versions.node' 2>/dev/null)
      if [ "${v%%.*}" -ge 22 ] 2>/dev/null; then echo "node: $v"; else echo "node: ${v:-does not start}, too old or broken (needs 22 or newer)"; bad=1; fi
    else echo "$t: ok"; fi
  done
  if [ -n "$(git config --global user.name 2>/dev/null)" ] && [ -n "$(git config --global user.email 2>/dev/null)" ]; then echo "git name and e-mail: set"; else echo "git name and e-mail: missing"; fi
  if command -v gh >/dev/null 2>&1; then if gh auth status >/dev/null 2>&1; then echo "gh sign-in: ok"; else echo "gh sign-in: missing"; fi; fi
  [ "$bad" = 0 ] && echo "TOOLS OK" || echo "TOOLS MISSING"
}
allye_tools; unset -f allye_tools
```

- **`TOOLS OK`:** go on with "One yes at the start". Keep each other `missing` line for the final list; it does not stop the setup.
- **`node: missing`, but `$HOME/.local/bin/node` is there:** do not install. Put `export PATH="$HOME/.local/bin:$PATH"` before your commands and run the block again.
- **`node` missing otherwise:** it belongs to "One yes at the start"; it brings `npm` too. The official Docker image of OpenBot comes without Node.js and `gh`.
- **`node` too old or broken:** do not replace it. Say which one it is; the user updates it. Stop.
- **`git`, `curl`, `tar`, `gzip` or `awk` missing:** say which one and that the owner of the computer has to install it. Stop; nothing has changed.

### One yes at the start

1. Read `openbot.list_mcp_servers` {}. A connection `allye` with another address than `https://mcp.allye.app/mcp`: stop, as in shared step 1.
2. `node` is missing: run block 1 of "Install Node.js". It changes nothing.
3. Neither Node.js nor the connection is missing: ask nothing and go on with Step 0.
4. Else ask **one** question card that names each missing thing on its own line, and only those:
   - **Node.js:** what "Install Node.js" point 2 says;
   - **Allye:** connect this server to `https://mcp.allye.app/mcp`. **Every bot of this OpenBot server gets this access**; the user can limit it in Marketplace, Apps. A Sign in card follows.

   Answers: "Yes, do this" (recommended) and "No, stop". **The yes covers exactly the things shown, nothing else.** Only Node.js: install it, say what will not work and stop. Only Allye while Node.js is missing: change nothing, for the setup needs Node.js to record it, and stop. A no: stop; nothing has changed.
5. Install Node.js now. Connect Allye in Step 2 by the same yes; do not ask again. An install that fails: stop and do not connect.

### Install Node.js

Say in the question, in one plain sentence: "Node.js is the free program that runs Allye's check scripts, and this computer does not have it." This covers Linux and macOS; on another system the user installs it from nodejs.org.

1. Find out what would be installed. This changes nothing:

```bash
allye_node_look() {
  local os arch line
  case "$(uname -s)" in Linux) os=linux ;; Darwin) os=darwin ;; *) echo "No official build for this system here." >&2; return 1 ;; esac
  case "$(uname -m)" in x86_64|amd64) arch=x64 ;; aarch64|arm64) arch=arm64 ;; *) echo "No official build for this processor here." >&2; return 1 ;; esac
  line=$(curl --proto '=https' --proto-redir '=https' --tlsv1.2 -fsSL https://nodejs.org/dist/latest-v26.x/SHASUMS256.txt | grep -E "^[0-9a-f]{64}  node-v26\.[0-9]+\.[0-9]+-$os-$arch\.tar\.gz$")
  if ! [[ "$line" =~ ^([0-9a-f]{64})\ \ node-v([0-9.]+)-(.+)\.tar\.gz$ ]]; then echo "No version found at nodejs.org." >&2; return 1; fi
  echo "NODE_VERSION=${BASH_REMATCH[2]}"; echo "NODE_BUILD=${BASH_REMATCH[3]}"; echo "NODE_SHA=${BASH_REMATCH[1]}"
  echo "Source: https://nodejs.org/dist/v${BASH_REMATCH[2]}/node-v${BASH_REMATCH[2]}-${BASH_REMATCH[3]}.tar.gz"
  echo "Folder: $HOME/.local/lib/allye-node/node-v${BASH_REMATCH[2]}-${BASH_REMATCH[3]}"
  echo "Commands: node, npm and npx in $HOME/.local/bin"
}
allye_node_look; unset -f allye_node_look
```

2. The question shows the version (Node.js 26, a long-term support version), the source, the folder, the checksum (`NODE_SHA`) and the three commands, and says: no admin rights are needed; every bot of this computer can use it; the file is compared with the checksum that nodejs.org publishes, which comes from the same site and is no signature; nothing updates it by itself. **Only a yes to exactly this installs it.** No second question.
3. After the yes set the three printed values and run:

```bash
NODE_VERSION='' NODE_BUILD='' NODE_SHA=''   # the values the user said yes to
allye_node() {
  local name lib bin sum c made=''
  [[ "$NODE_VERSION" =~ ^26\.[0-9]+\.[0-9]+$ && "$NODE_BUILD" =~ ^(linux|darwin)-(x64|arm64)$ && "$NODE_SHA" =~ ^[0-9a-f]{64}$ ]] || { echo "Values missing or wrong." >&2; return 1; }
  name="node-v$NODE_VERSION-$NODE_BUILD"; lib="$HOME/.local/lib/allye-node"; bin="$HOME/.local/bin"
  mkdir -p "$lib" "$bin" || return 1
  mkdir "$lib/lock" 2>/dev/null || { echo "Another install runs, or a stopped one left $lib/lock; ask the user before you remove that folder." >&2; return 1; }
  LOCKN="$lib/lock"
  for c in node npm npx; do
    if [ -e "$bin/$c" ] || [ -L "$bin/$c" ]; then echo "$bin/$c is there already; it stays." >&2; return 1; fi
  done
  TMPN=$(mktemp -d "$lib/tmp.XXXXXX") || return 1
  if [ ! -e "$lib/$name" ]; then
    curl --proto '=https' --proto-redir '=https' --tlsv1.2 -fsSL "https://nodejs.org/dist/v$NODE_VERSION/$name.tar.gz" -o "$TMPN/node.tar.gz" || return 1
    if command -v sha256sum >/dev/null 2>&1; then sum=$(sha256sum "$TMPN/node.tar.gz"); else sum=$(shasum -a 256 "$TMPN/node.tar.gz"); fi
    if [ "${sum%% *}" != "$NODE_SHA" ]; then echo "The checksum is wrong; the file is not used." >&2; return 1; fi
    tar -xzf "$TMPN/node.tar.gz" --no-same-owner -C "$TMPN" || return 1
    if [ "$("$TMPN/$name/bin/node" -v)" != "v$NODE_VERSION" ]; then echo "This Node.js does not run here." >&2; return 1; fi
    mv "$TMPN/$name" "$lib/$name" || return 1
  elif [ -L "$lib/$name" ] || [ "$("$lib/$name/bin/node" -v)" != "v$NODE_VERSION" ]; then echo "$lib/$name is there but does not work; look at it first." >&2; return 1; fi
  for c in node npm npx; do
    if ln -s "$lib/$name/bin/$c" "$bin/$c"; then made="$made $c"; else for c in $made; do rm -f "$bin/$c"; done; return 1; fi
  done
  if [ "$("$bin/node" -v)" != "v$NODE_VERSION" ]; then for c in $made; do rm -f "$bin/$c"; done; echo "The links do not work here." >&2; return 1; fi
  echo "Installed Node.js $NODE_VERSION"
}
TMPN='' LOCKN=''
allye_node || echo "Stopped; Node.js is not ready." >&2
[ -z "$TMPN" ] || rm -rf "$TMPN"
[ -z "$LOCKN" ] || rmdir "$LOCKN"
unset -f allye_node; unset TMPN LOCKN
```

4. Run the first block again as a new command. `node: missing` although it was installed: `$HOME/.local/bin` is not on the search path of the bots. Put `export PATH="$HOME/.local/bin:$PATH"` before your commands and go on. A bot with limited access may not write there: then only the user can install it.
5. **Why it stays, and works for every bot:** all bots of one OpenBot run as the same user and share that home folder. In the official Docker image, `~/.local/bin` is on the search path and the home folder is the data volume, so both outlive a restart and an update of the image. Without that volume an update removes it. With the desktop app the search path comes from the user's shell. Step 6 checks it from each Commander.

## Step 0: Get one released version

Only after `TOOLS OK`. Run the block in `<W>`. Set `RAW` only after checking the user's text as a whole against `^v?[0-9]+\.[0-9]+\.[0-9]+$`; otherwise leave it empty for the latest release.

```bash
RAW=''   # only a checked version number, never other text of the user
SETUP="$PWD/allye-setup"
REPO=https://github.com/devshire-inc/allye-plugin
allye_get() {
  local VERSION COMMIT P links name; local -a parts=()
  command -v node >/dev/null 2>&1 || { echo "Node.js is missing: do 'First: Check the tools'." >&2; return 1; }
  VERSION="$RAW"
  if [ -z "$VERSION" ]; then
    curl --proto '=https' --proto-redir '=https' --tlsv1.2 -fsSL https://api.github.com/repos/devshire-inc/allye-plugin/releases/latest -o "$DIR/latest.json" || return 1
    VERSION=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).tag_name' "$DIR/latest.json") || return 1
  fi
  VERSION="${VERSION#v}"
  if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then echo "No valid release version." >&2; return 1; fi
  # The commit of the tag; for an annotated tag the last line names it.
  COMMIT=$(git ls-remote "$REPO" "refs/tags/v$VERSION" "refs/tags/v$VERSION^{}" | awk '{ c = $1 } END { print c }')
  if ! [[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]]; then echo "No commit for v$VERSION." >&2; return 1; fi
  curl --proto '=https' --proto-redir '=https' --tlsv1.2 -fsSL https://github.com/devshire-inc/allye-plugin/archive/refs/tags/v"$VERSION".tar.gz -o "$DIR/release.tar.gz" || return 1
  if [ "$(gzip -dc "$DIR/release.tar.gz" | git get-tar-commit-id)" != "$COMMIT" ]; then echo "The archive is not of commit $COMMIT." >&2; return 1; fi
  tar -tzf "$DIR/release.tar.gz" >"$DIR/names" && tar -tvzf "$DIR/release.tar.gz" >"$DIR/types" || return 1
  P="allye-plugin-$VERSION"
  links=$(LC_ALL=C grep -a '^[lh]' "$DIR/types" | LC_ALL=C grep -a -Ev "^l[^/>]*(/[^/>]*)? $P/hooks/test/shims/[A-Za-z0-9_]+ -> _wrap\.sh$" || :)
  if LC_ALL=C grep -a -Eq '^/|(^|/)\.\.(/|$)' "$DIR/names" || [ -n "$links" ]; then echo "The archive holds absolute or parent paths, or links." >&2; return 1; fi
  for name in skills templates install crew manifests docs package.json; do parts+=("$P/$name"); done
  tar -xzf "$DIR/release.tar.gz" --no-same-owner -C "$DIR" "${parts[@]}" || return 1
  if [ -n "$(find "$DIR" \( -type l -o -type f -links +1 \) -print -quit)" ]; then echo "The archive contains links." >&2; return 1; fi
  if [ ! -f "$DIR/$P/docs/setup-projects.md" ] || [ ! -f "$DIR/$P/manifests/openbot/SKILL.md" ] || [ ! -f "$DIR/$P/install/setup.mjs" ]; then echo "v$VERSION has no OpenBot setup." >&2; return 1; fi
  echo "Allye $VERSION, commit $COMMIT"
  echo "P=$DIR/$P"
}
if [ ! -L "$SETUP" ] && (umask 077; mkdir -p "$SETUP") && DIR=$(mktemp -d "$SETUP/release.XXXXXX"); then
  allye_get || { rm -rf "$DIR"; echo "Stopped; nothing was installed." >&2; }
else echo "Cannot use $SETUP." >&2; fi
unset -f allye_get
```

1. It stopped: tell the user why. Nothing has changed.
2. `<P>` is the printed folder. **Go on with `<P>/docs/install-openbot.md` and `<P>/docs/setup-projects.md`**, not with a text you read elsewhere.
3. Tell the user the version and the commit, and that no signature is checked.
4. Build the skill folder: `node <P>/install/setup.mjs package --plugin <P> --commit <commit> --out <S>/<version>/allye-commander` (make the folder `<S>/<version>` first; if the target exists, use `verify-package --folder <it>` instead and compare the hash with the record). Keep its `hash`.
5. No `<R>`: `setup record init --file <R> --release-version <version> --commit <commit> --package <hash>`. It exists: `setup record release` with the same values, as in shared step 8.

## Step 1: Look, change nothing

1. Read `openbot.list_agents` {}, `openbot.list_sections` {}, `openbot.list_local_skills` {}, `openbot.list_mcp_servers` {}, `openbot.list_models` {}, and `openbot.read_agent` {agentId} for each bot, {} for yourself.
2. Write `<S>/lists.json`: `{"agents": [], "sections": [], "skills": [], "connections": []}`, with an entry for every item and exactly these small fields, `null` where OpenBot gives no value:
   - agents {id, name, title, provider, model, reasoningEffort, access, section, skills, description, computerUse, notifications, routines, mcpServers}: `section` is the section id from `agentAssignments` of `openbot.list_sections`, or `null`; `skills` is `["<skillId>@<installedVersion>:<on|off>"]` from `openbot.read_agent`; `description` stands exactly as `openbot.list_agents` gives it, at most 300 characters; `routines` is the list of ids from `openbot.read_agent`, or `[]`; `mcpServers` is the list of the names of the connections it gets, or `[]`;
   - sections {id, name, parentId}; skills {id, name, version, description}; connections {name, url, enabled}. A url is written without user name, password or query.

   Then `setup snapshot --in <S>/lists.json > <S>/before.json`, then delete `lists.json`. Ids, installed skill versions and hashes stay, no texts. Not compared: instructions, memory, chats, folders, any text after the first 300 characters of a bot's description, permission levels, account, backup models, the model to return to after a limit, browser profile and Computer Use readiness. The setup changes none of them on a bot that it did not create. There is a `before.json` already: if `next` was `none` at the start: replace it. One of a stopped run: keep it as `<S>/before-<time>.json`, for shared step 6 needs it.
3. `setup record check` with the live list, as in shared step 6.
4. A shared skill `allye-commander` that is not in your record: stop. Another bot has made a setup here; go on in that bot. Older `bridge` skills stay untouched.

## Step 2: Connect Allye

Shared step 1. The yes at the start covers it.

- Missing: record the intent, then `openbot.save_mcp_server` {name: "allye", transport: "http", url: "https://mcp.allye.app/mcp"}. The record id of the connection is `allye`.
- `needs_sign_in`: OpenBot shows its Sign in card. End your turn and wait. Then `openbot.test_mcp_server` {name: "allye"}. The tools of Allye come with your next turn.

## Step 3: Projects, folders and models

Shared steps 2 to 4. Only the projects are a question; use the question card of OpenBot. Folders and models go into the final list.

- **Commander:** the provider you run on, the recommended model and effort if `openbot.list_models` {provider} has them. `claude` is the company `anthropic`, `codex` is `openai`. Another provider: recommend your own model.
- **Helpers:** `node <P>/install/crew-models.mjs --harness <claude-code or codex> --current <company/model of the Commander> --available <file>`. The file holds one bare model id per line, only those of the company of the Commander from `openbot.list_models`; for `codex` write `openai/` before each id, or the script does not find them. Show its `lines`. The effort of the Commander is the effort of `coordinator` in `<P>/crew/models.json` when the script gives none. Its text "always pass model to an allye:bridge-* agent" means the general subagent: OpenBot has no such agents. Another provider: every helper runs on the model of the Commander; say so.
- The user changes a helper in the final list: run it again with `--user "${XDG_CONFIG_HOME:-$HOME/.config}/allye/bridge.json" --set <role>=<model> --save here`. Say that this file also counts for that tool outside OpenBot, on this computer.

## Step 4: The final list

Shared step 5. It also names:

- Node.js, if you installed it, with its version and folder;
- the skill `allye-commander`, new or updated from the version in the record, one section (`Allye`, or another name if it is taken: never put a bot into a section of the user), and `Commander <KEY>` per project;
- **you get the skill too**, because OpenBot installs a skill for the bot that registers it. This is the only change to you, and **the end of the setup takes it off you again by itself**. The Commanders and the shared library keep it;
- **a new bot gets your own access**, wide or limited, as `openbot.read_agent` {} shows it. With full access a list of folders is no limit. Show the repository folders of each Commander; with full access they stand only in its instructions, not in its settings. Offer to stop so that the user can limit you first; only the user can widen it again.

## Step 5: Create

Shared step 6. `next` names the step; these are the calls:

| Step | Call |
|---|---|
| `create` skill | `openbot.create_skill` {sourcePath: "allye-setup/<version>/allye-commander"}; keep skillId and revision |
| `create` section | `openbot.create_section` {name} |
| `create` commander | `openbot.create_agent` {name, title: "Leads <KEY>", description, initialMessage, provider, model, reasoningEffort}, with limited access also {folders} |
| `skill` | `openbot.install_local_skill` {skillId, revision, agentId}, with the revision from `openbot.list_local_skills` |
| `section` | `openbot.assign_agent_section` {agentId, sectionId} |
| `instructions` | `openbot.send_message` {recipientAgentIds: [agentId], text, expectsReply: true} |
| `checked` | Step 6 |
| `update` skill | `openbot.revise_skill` {skillId, expectedRevision, sourcePath}; then `setup record done --file <R> --type skill --id <skillId>` |

- The `sourcePath` of `openbot.create_skill` and `openbot.revise_skill` is relative to `<W>`: `allye-setup/<version>/allye-commander`.
- **Full access:** leave `folders` out. The folders stand in the text of `instructions`.
- **Limited access:** pass them, and create all bots before you end the turn. OpenBot takes `folders` only in a turn that a message of the user started: the answer of a bot, a relay or a task report is not enough. It refuses them: tell the user to write one message in this chat or add the folders in the settings of the bot.
- The description starts with the marker of `record intent`, then: "Leads the Allye project <KEY>: one thread per spec." No name or text from Allye.
- initialMessage: `Allye setup of project <KEY>. Do nothing yet and answer only: waiting. The next message tells you what to do.`
- The text of `instructions`: `Allye setup. Load the skill allye-commander and do what "Your instructions" there says. Project: <KEY>. Team id: <id>. Repository folders: <paths or none>. Version: <version>.` It holds only checked keys, ids, folders and the version.
- After each of `skill`, `section` and `instructions`: `setup record step --file <R> --project <KEY> --step <step>`.

## Step 6: Check and finish

1. Per Commander: `openbot.read_agent` {agentId} shows the skill `allye-commander`, the model and the access. An answer of a bot comes with Status, Result and Evidence lines: `Allye Commander <version> ready for <KEY>` stands in it exactly, alone or as the Result. `openbot.read_agent` shows no folders: compare the `Folders:` line of the answer with the record. Its third line is `Tools:` with the versions of `node`, `npm` and `git` that it ran itself, and `gh`. `node` must be 22 or newer: this proves that Node.js works for the Commander and not only for you. Something differs, or `node` or `git` is missing: say it, record nothing.
2. Read the lists again and write `<S>/lists.json` with the same small fields as in Step 1. `setup snapshot --in <S>/lists.json > <S>/after.json`, then delete `lists.json`. Then `setup compare --before <S>/before.json --after <S>/after.json --record <R> --setup-bot <your agent id>`. `foreign` must be 0. Else show what changed; a sign-in or something the user did meanwhile can be the reason. Never repair it. Name each list of `notCompared`. Only a description differs: read that bot again first, for a copy slip is possible. A new connection reaches every bot: `compare` marks only that as `expected`. Say what was not compared: instructions, memory, chats, folders, any text after the first 300 characters of a bot's description, permission levels, account, backup models, the model to return to after a limit, browser profile and Computer Use readiness.
3. Take the skill off yourself, without a question, for the final list announced it: `openbot.uninstall_skill` {skillId} without agentId, only with the skillId of the record, and only when every Commander is checked. Then `openbot.read_agent` {} no longer shows it: report that. It fails: say so and go on.
4. Tell the user how to start: open `Commander <KEY>` and write an idea. Questions and approvals come in the thread of that spec. Say also: Live is not available in OpenBot yet; today only Claude Code, Codex and OpenCode 2 have it, outside OpenBot. Offer no pairing.

## Run it again or update

Paste the sentence again into the same bot: its record is there. Shared step 8 says what happens. The same version and `next` is `none`: say that all is set up and ask only whether to add a project. Skip the final list. The skill is still on you after a stopped run: do Step 6 point 3. After `revise_skill`, `next` gives each Commander the new revision and asks it to rewrite its instructions. Never edit an installed copy of the skill.

## List and remove

Shared step 9. Each needs its own yes:

- **Commander:** ask it first with `openbot.send_message`, then `openbot.delete_agent` {agentIds: [agentId]}. OpenBot takes this only in a turn that a message of the user started, so after the answer of the Commander ask the user to write "Delete Commander <KEY>". Its chats, threads and files go with it, and nothing brings them back.
- **Section:** `openbot.delete_section` {sectionId}. Bots in it stay.
- **Skill:** `openbot.uninstall_skill` {skillId, agentId} per bot of the record. The copy in the shared library stays; the user deletes it in the settings of any bot, Skills, Local: open the skill, "Delete from library".
- **The skill on yourself**, if it is still there: `openbot.uninstall_skill` {skillId}.
- **Connection:** only if the record holds it: `openbot.remove_mcp_server` {name: "allye"}. Say first that every bot loses it.
- **The setup folder** `<S>` in your workspace, with the downloaded release. It holds the record, so it goes last of what the record lists, when nothing else of the record is left. Check that it is a real folder and no link.
- **Node.js:** only if this guide installed it: the folder `~/.local/lib/allye-node` and the links `node`, `npm` and `npx` in `~/.local/bin` that point into it. Say first that every Commander and maybe other bots need it. Last of all, after every `setup` call: the setup needs Node.js itself.

## What is not checked

- Release tags are trusted as published. The archive is compared with the commit of its tag, but no signature is checked.
- The comparison sees only the small fields of Step 1. Not compared: instructions, memory, chats, folders, any text after the first 300 characters of a bot's description, permission levels, account, backup models, the model to return to after a limit, browser profile and Computer Use readiness. The setup makes no memory call.
- Two setups that start in the same second can both create a Commander.
- Node.js: the checksum comes from the same site as the file, and no signature is checked. In the official Docker image, version 0.96.9, its build file and settings were read; a restart and an update with Node.js in it were not observed.
- Helpers on their own model were observed only with Claude. Other providers are not proved.

## Testing an unreleased version

Only when the user names a local folder of this repository and a full commit id. **"First: Check the tools" comes first here too.** Instead of the block of Step 0, set `FOLDER` and `COMMIT`, both checked (a real folder, 40 characters of `0-9a-f`), and run in `<W>`:

```bash
SETUP="$PWD/allye-setup"
allye_test() {
  command -v node >/dev/null 2>&1 || { echo "Node.js is missing: do 'First: Check the tools'." >&2; return 1; }
  [[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]] || { echo "COMMIT must be a full commit id." >&2; return 1; }
  git -C "$FOLDER" archive --format=tar --prefix=allye-plugin-test/ --output="$DIR/test.tar" "$COMMIT" -- skills templates install crew manifests docs package.json || return 1
  tar -xf "$DIR/test.tar" --no-same-owner -C "$DIR" || return 1
  echo "P=$DIR/allye-plugin-test"
}
if [ ! -L "$SETUP" ] && (umask 077; mkdir -p "$SETUP") && DIR=$(mktemp -d "$SETUP/release.XXXXXX"); then
  allye_test || { rm -rf "$DIR"; echo "Stopped; nothing was installed." >&2; }
else echo "Cannot use $SETUP." >&2; fi
unset -f allye_test
```

`<P>` is the printed folder; go on with point 2 of Step 0. Say in the final list that this is a test of that commit, not a release. Its record refuses another commit of the same version: do "List and remove" first, with the copy in the shared library, then start with a new record.
