# Allye — OpenBot setup guide

Paste this sentence into the chat of any OpenBot bot:

> Set up Allye for my projects: read docs/install-openbot.md of the latest release of allye-app/allye-plugin on GitHub (the release, never a branch) and go through it with me step by step.

Everything below is for the bot that gets the sentence, the setup bot. The result is one Commander bot per chosen project. Each spec then runs in its own thread, with its own temporary helpers and its own copy of the code.

This guide holds only what is special to OpenBot. The steps and their rules stand in [setup-projects.md](setup-projects.md): **read that file in full first.** `<W>` is your workspace, `<S>` is `<W>/allye-setup` and `<R>` is `<S>/record.json`.

- Use only the tools of OpenBot named here. Find them with `openbot.tool_search`, run them with `openbot.tool_call`. One is missing: stop and say which. There is no way around it through files of OpenBot itself.
- Call no memory tool of OpenBot during the setup. Write nothing into the workspace of another bot.

## Step 0: Get one released version

Needs `git`, Node.js, `curl` and `tar`; one is missing: say so and stop. Run the block in `<W>`. Set `RAW` only after checking the user's text as a whole against `^v?[0-9]+\.[0-9]+\.[0-9]+$`; otherwise leave it empty for the latest release.

```bash
RAW=''   # only a checked version number, never other text of the user
SETUP="$PWD/allye-setup"
REPO=https://github.com/allye-app/allye-plugin
allye_get() {
  local VERSION COMMIT P links name; local -a parts=()
  VERSION="$RAW"
  if [ -z "$VERSION" ]; then
    curl --proto '=https' --proto-redir '=https' --tlsv1.2 -fsSL https://api.github.com/repos/allye-app/allye-plugin/releases/latest -o "$DIR/latest.json" || return 1
    VERSION=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).tag_name' "$DIR/latest.json") || return 1
  fi
  VERSION="${VERSION#v}"
  if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then echo "No valid release version." >&2; return 1; fi
  # The commit of the tag; for an annotated tag the last line names it.
  COMMIT=$(git ls-remote "$REPO" "refs/tags/v$VERSION" "refs/tags/v$VERSION^{}" | awk '{ c = $1 } END { print c }')
  if ! [[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]]; then echo "No commit for v$VERSION." >&2; return 1; fi
  curl --proto '=https' --proto-redir '=https' --tlsv1.2 -fsSL https://github.com/allye-app/allye-plugin/archive/refs/tags/v"$VERSION".tar.gz -o "$DIR/release.tar.gz" || return 1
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

Shared step 1. The question must say: **every bot of this OpenBot server gets this access**; the user can limit it in Marketplace, Apps.

- After the yes: `openbot.save_mcp_server` {name: "allye", transport: "http", url: "https://mcp.allye.app/mcp"}. The record id of the connection is `allye`.
- `needs_sign_in`: OpenBot shows its Sign in card. End your turn and wait. Then `openbot.test_mcp_server` {name: "allye"}. The tools of Allye come with your next turn.

## Step 3: Projects, folders and models

Shared steps 2 to 4. Use the question card of OpenBot.

- **Commander:** the provider you run on, the recommended model and effort if `openbot.list_models` {provider} has them. `claude` is the company `anthropic`, `codex` is `openai`. Another provider: recommend your own model.
- **Helpers:** `node <P>/install/crew-models.mjs --harness <claude-code or codex> --current <company/model of the Commander> --available <file>`. The file holds one bare model id per line, only those of the company of the Commander from `openbot.list_models`; for `codex` write `openai/` before each id, or the script does not find them. Show its `lines`. The effort of the Commander is the effort of `coordinator` in `<P>/crew/models.json` when the script gives none. Its text "always pass model to an allye:bridge-* agent" means the general subagent: OpenBot has no such agents. Another provider: every helper runs on the model of the Commander; say so.
- The user changes a helper: with a yes, run it again with `--user "${XDG_CONFIG_HOME:-$HOME/.config}/allye/bridge.json" --set <role>=<model> --save here`. Say that this file also counts for that tool outside OpenBot, on this computer.

## Step 4: The plan

Shared step 5. It also names:

- the skill `allye-commander`, new or updated from the version in the record, one section (`Allye`, or another name if it is taken: never put a bot into a section of the user), and `Commander <KEY>` per project;
- **you get the skill too**, because OpenBot installs a skill for the bot that registers it. This is the only change to you, and the end of the setup offers to undo it;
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

1. Per Commander: `openbot.read_agent` {agentId} shows the skill `allye-commander`, the model and the access. An answer of a bot comes with Status, Result and Evidence lines: `Allye Commander <version> ready for <KEY>` stands in it exactly, alone or as the Result. `openbot.read_agent` shows no folders: compare the `Folders:` line of the answer with the record. Something differs: say it, record nothing.
2. Read the lists again and write `<S>/lists.json` with the same small fields as in Step 1. `setup snapshot --in <S>/lists.json > <S>/after.json`, then delete `lists.json`. Then `setup compare --before <S>/before.json --after <S>/after.json --record <R> --setup-bot <your agent id>`. `foreign` must be 0. Else show what changed; a sign-in or something the user did meanwhile can be the reason. Never repair it. Name each list of `notCompared`. Only a description differs: read that bot again first, for a copy slip is possible. A new connection reaches every bot: `compare` marks only that as `expected`. Say what was not compared: instructions, memory, chats, folders, any text after the first 300 characters of a bot's description, permission levels, account, backup models, the model to return to after a limit, browser profile and Computer Use readiness.
3. Ask whether to remove the skill from yourself (recommended): `openbot.uninstall_skill` {skillId}. The Commanders and the shared library keep it.
4. Tell the user how to start: open `Commander <KEY>` and write an idea. Questions and approvals come in the thread of that spec.

## Run it again or update

Paste the sentence again into the same bot: its record is there. Shared step 8 says what happens. The same version and `next` is `none`: say that all is set up and ask only whether to add a project. Skip the plan and the closing question. After `revise_skill`, `next` gives each Commander the new revision and asks it to rewrite its instructions. Never edit an installed copy of the skill.

## List and remove

Shared step 9. Each needs its own yes:

- **Commander:** ask it first with `openbot.send_message`, then `openbot.delete_agent` {agentIds: [agentId]}. Its chats, threads and files go with it, and nothing brings them back.
- **Section:** `openbot.delete_section` {sectionId}. Bots in it stay.
- **Skill:** `openbot.uninstall_skill` {skillId, agentId} per bot of the record. The copy in the shared library stays; the user removes it in OpenBot.
- **The skill on yourself**, if it is still there: `openbot.uninstall_skill` {skillId}.
- **Connection:** only if the record holds it: `openbot.remove_mcp_server` {name: "allye"}. Say first that every bot loses it.
- **The setup folder** `<S>` in your workspace, with the downloaded release. It holds the record, so it goes last, when nothing else of the record is left. Check that it is a real folder and no link.

## What is not checked

- Release tags are trusted as published. The archive is compared with the commit of its tag, but no signature is checked.
- The comparison sees only the small fields of Step 1. Not compared: instructions, memory, chats, folders, any text after the first 300 characters of a bot's description, permission levels, account, backup models, the model to return to after a limit, browser profile and Computer Use readiness. The setup makes no memory call.
- Two setups that start in the same second can both create a Commander.
- Helpers on their own model were observed only with Claude. Other providers are not proved.

## Testing an unreleased version

Only when the user names a local folder of this repository and a full commit id. Instead of the block of Step 0, set `FOLDER` and `COMMIT`, both checked (a real folder, 40 characters of `0-9a-f`), and run in `<W>`:

```bash
SETUP="$PWD/allye-setup"
allye_test() {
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

`<P>` is the printed folder; go on with point 2 of Step 0. Say in the plan that this is a test of that commit, not a release. Its record refuses another commit of the same version: remove the test items first, then start with a new record.
