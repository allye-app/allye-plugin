<p align="center"><strong>Allye Plugin</strong><br><em>The Allye MCP and the Bridge skill for AI coding harnesses</em></p>

<p align="center"><a href="https://github.com/devshire-inc/allye-plugin/releases"><img src="https://img.shields.io/github/v/release/devshire-inc/allye-plugin" alt="Release"></a> <a href="https://github.com/devshire-inc/allye-plugin/blob/main/LICENSE"><img src="https://img.shields.io/github/license/devshire-inc/allye-plugin" alt="License"></a> <a href="https://www.npmjs.com/package/@allye/opencode"><img src="https://img.shields.io/npm/v/%40allye%2Fopencode?label=%40allye%2Fopencode" alt="@allye/opencode"></a> <a href="https://www.npmjs.com/package/@allye/pi"><img src="https://img.shields.io/npm/v/%40allye%2Fpi?label=%40allye%2Fpi" alt="@allye/pi"></a></p>

Allye keeps your projects, epics, specs and tasks on the server. This plugin connects your coding agent to it (**[create a free Allye account](https://allye.app/)**):

- **Allye MCP** (`https://mcp.allye.app/mcp`, OAuth 2.1) — `projects`, `epics`, `specs`, `tasks` and `team` tools, plus context, memory and your organization's skills.
- **Bridge** (`/bridge <mode>`) — a skill that designs specs with you and drives an approved spec to a reviewed branch and, with your approval, one PR, through seven roles with security and review gates.
- **Bootstrap** — a short session-start note telling the agent that the MCP and Bridge are available, that the team follows the project (identified with `project_resolve`), and that a default team is only needed to create projects and for memory, todo and doc calls without a `team_id`.

## Bridge modes
| Mode | What it does |
|---|---|
| `launch <spec>` | Drive an approved spec to a reviewed branch and, with approval, one PR |
| `mission "<goal>"` | `launch` for a goal; without a spec it first writes one with your exit conditions as criteria |
| `blueprint` | Interview, then create the epic, spec and tasks after one confirmation; `--auto` skips the interview and records every choice as a decision |
| `dispatch` | Quick spec in three questions or fewer, then create the spec and tasks |
| `repair` | Reproduce and diagnose a bug, then fix it through a spec and the gated flow |
| `optimize` | `inspect` for simplifications; build only the ones you approve |
| `shield` | Security review; fix only confirmed findings you approve |
| `inspect` | Read-only review of a diff |
| `survey` | Map the repository, then propose git docs and the Allye page tree; written after your yes |

**No mode needed.** Ask for a new feature in plain words and Bridge starts the full interview; for a small and clear change it asks at most three questions and says so. You can always ask for the other one, or name a mode. **One flow, seven roles.** Every mode uses the same flow: Bridge builds all tasks, checks them with a script and then reviews the whole change once, in one of three lanes by risk (Small, Normal, Sensitive). The table below names the seven roles. A Small change has no separate Shield review: the Inspector answers the security checklist, and any doubt raises the lane. Rules: [`skills/bridge/flow.md`](skills/bridge/flow.md).
**Several Engineers at once.** Tasks of a spec that do not depend on each other and change different files are built at the same time, each by its own Engineer in its own copy of the code: two, four, six or more, as the tasks allow. Right before each group starts, the Commander looks at the tasks and puts small ones together where one more Engineer is not worth its start. That is the default; you do not have to choose anything. Bridge says once who builds what and why, joins the results one at a time and checks each step. You are asked only when a copy needs packages installed. Say "one Engineer" or "at most three", for this spec or for always, or "as many as possible" for this spec, and that counts. Small changes, sensitive tasks and older plans are built one after another. It uses more tokens than one Engineer. Rules: [`skills/bridge/references/tracks.md`](skills/bridge/references/tracks.md); measured: [docs/spikes/parallel-tasks.md](docs/spikes/parallel-tasks.md).

**Requirements and the way back.** Bridge needs Node.js; without it, it refuses and says so. `--flow` is no longer needed. Release 2.18.0 is the last one with the old flow: name it as the version in the guides below; in Claude Code, clone the tag `v2.18.0` and start with `claude --plugin-dir <folder>`. The quality of this flow was not measured against the old one.

**Names.** The seven roles, with the names used before; some file names and report words keep the old ones. Five agent ids changed too: `bridge-architect` → `bridge-pathfinder`, `bridge-pilot` → `bridge-engineer`, `bridge-watcher` → `bridge-inspector`, `bridge-navigator` → `bridge-archivist`, `bridge-recon` → `bridge-scout`; `bridge-shield` stays. OpenCode 1 carries your settings for an old id over by itself. **OpenCode 2 and Claude Code do not:** in OpenCode 2 rename them in your settings; in Claude Code rename the ids in permission rules (a `deny` with an old id no longer blocks), hook matchers, the `agent` setting and your own agent files. Finish or pause a running mission before you update. Details and the way back: [Renamed agents](docs/update-opencode.md#renamed-agents).

| Now | What it does | Before |
|---|---|---|
| Commander | leads the mission | Mothership, Dispatcher |
| Pathfinder | plans | Architect, Strategist |
| Engineer | builds the code | Pilot, Copilot |
| Inspector | reviews the change | Watcher, Medic, Optimizer |
| Shield | checks security | Shield |
| Archivist | writes the pages | Navigator |
| Scout | searches | Recon, Armorer |

## Models per role
Bridge recommends a model for each role within your current company and route. It is only a default: **your choice always wins**, and Bridge never changes company, route or the model of your own conversation by itself. Say it in the chat ("use opus for Shield", the security check, "always use my current model for everything", "show my setup", "go back to the recommended"), or write it in `${XDG_CONFIG_HOME:-~/.config}/allye/bridge.json`: `{"version": 1, "models": {"all": "current", "roles": {"shield": "strong"}}}`. Examples, choices per tool, your data and the limits: [Choose the model of each Bridge role](docs/bridge-models.md).

## Supported harnesses
| Harness | MCP | Bridge | Bootstrap | Guide |
|---|---|---|---|---|
| Claude Code | plugin `.mcp.json` | plugin skill (`/allye:bridge`) | `SessionStart` hook | below |
| Codex | `codex mcp add` | `~/.codex/skills/bridge` | `~/.codex/AGENTS.md` | [install](docs/install-codex.md) · [update](docs/update-codex.md) |
| OpenCode 2.6.7 or newer, or 1.18.29 to 1.x | `opencode.json` | `@allye/opencode` plugin | `@allye/opencode` plugin | [install](docs/install-opencode.md) · [update](docs/update-opencode.md) |
| Pi | `pi mcp add` | `@allye/pi` package | `@allye/pi` extension | [install](docs/install-pi.md) |
| OMP (oh-my-pi) | `/mcp add` | `@allye/pi` package | `@allye/pi` extension | [install](docs/install-omp.md) |
| OpenBot | OpenBot connection | skill `allye-commander` | instructions of each Commander bot | [set up](docs/install-openbot.md) |

Every harness uses one server named `allye`. Tenant selection happens during OAuth consent; the harness owns client registration, token storage and refresh. **Old package names.** The npm packages `allye-pi` and `allye-opencode` are now `@allye/pi` and `@allye/opencode`. Versions above 4.2.0 under the old names are not from Allye: replace an old entry [once](docs/setup-tools.md#once-from-the-old-package-name), one without a version first.
- **Guided setup, for Claude Code, Codex, OpenCode, Pi and OMP:** paste into a conversation of the tool, with its name in the place of `<tool>`: "Set up Allye for my projects in <tool>: read docs/setup-tools.md of the latest release of devshire-inc/allye-plugin on GitHub (the release, never a branch) and go through it with me step by step." It checks what is missing, connects Allye, asks which projects, links each code folder and checks the result. You answer at most three questions and sign in once; in Claude Code, Codex and OpenCode 2 the setup also offers Live, which shows your sessions in Allye, with a question and two short checks of its own. It only adds, and nothing is created before your yes. After it, a conversation opened in the code folder of a project is its **Commander**: one spec at a time per folder. Windows without WSL is not supported. What was seen working in which tool, and what was not: [observed](docs/spikes/tool-setup.md), for OpenCode 2 [here](docs/spikes/opencode-2.md). Steps: [docs/setup-tools.md](docs/setup-tools.md).

### Claude Code
```
/plugin marketplace add devshire-inc/allye-plugin
/plugin install allye
/reload-plugins
```

Then open `/plugin`, find the Allye MCP server, click **Connect** and sign in. Update with `/plugin update allye` and `/reload-plugins`. Installed before the plugin moved to this address: do [this step](docs/setup-tools.md#once-claude-code-with-the-marketplace-of-the-old-address) once.

#### Pinned preferences at session start (Claude Code, optional)
Pair this install with your Allye account and every new, cleared or compacted session starts with the preferences you pinned in Allye, shown to the agent as quoted data, not instructions. Pairing is a second `SessionStart` hook, separate from the offline bootstrap hook.

```
/allye:hooks pair      # connects this install to your account
/allye:hooks unpair    # deletes the local credential, no network call
```

- **What it does.** `pair` creates a random secret on your machine, asks the Allye MCP (through your existing OAuth connection) for a one-time pairing code, and exchanges the code for a hook credential. It prints `Paired <device> as <email> in <organization>`: check that the account and organization are yours. A rule that allows every Allye MCP tool also approves the pairing call without a prompt, so that check is your only gate. If they are not yours, run `unpair` and revoke the device.
- **What leaves the machine.** Only the device name, the client kind (`claude-code`), a challenge (a hash of the secret), the pairing code and, on each session start, the credential as an authorization header. Never repository, file, conversation or environment content.
- **Where the credential lives.** `${CLAUDE_PLUGIN_DATA}/hook-credential.json` (`~/.claude/plugins/data/<plugin id>/`), mode 0600 in a 0700 directory. Claude Code removes it when the plugin is uninstalled from its last place. To keep the agent from reading it, add `Read(~/.claude/plugins/data/allye*/hook-credential.json)` (adjust to your plugin data directory) to `permissions.deny` in your user-level `~/.claude/settings.json`.
- **Supported API origins.** `pair` uses `https://api.allye.app`. `ALLYE_API_URL` is accepted only as `https://api.allye.app`, `https://api-zeta.allye.app` (HML) or `http://localhost:<port>` / `http://127.0.0.1:<port>` (local development).
- **Session start.** The hook makes one short request and prints the preferences, or one hint line when the credential is rejected, unsafe or the account is inactive. It is silent when you are not paired, offline or the API is unavailable. It needs `curl` and `jq`.
- **Before uninstalling.** Run `/allye:hooks unpair`, then revoke the device in Allye → Settings → Devices; unpair only deletes local files, so the credential keeps working on the server until revoked. Pair again before the expiry date shown at pairing.

#### Live session reporting (Claude Code, optional)
When paired, hooks send Allye the state of your sessions (started, working, waiting, idle, ended), the tool names in use (within about 2 seconds of the call), subagent ids and types with their outcome, the spec and task keys the session is bound to and, on by default, short texts the agent wrote, each at most 140 characters: the description of a subagent dispatch, an activity phrase for each tool call (the `description` of a Bash or Agent call, else a fixed phrase such as "Read tree.ts" or "Run vitest" that holds at most one file name or Allye key and nothing else of the call. Without an agent-written description, Live sends only a fixed phrase from a short list: git actions (Commit to git, Push to git, Merge in git, Fetch from git, Read the history), pull request actions (Open the PR, Merge the PR, Check the PR), Check the heavy lock, Update the mission log, Search the code, Find .<ext> files (or Find files), Send a message, Save a memory, Update task <KEY> (or Update a task), the test, lint, build and diff phrases such as Run tests or Check git status, and Run a command for anything else (any pipe, redirect, chain with an unknown part or long command); no argument, branch, remote, message, path or flag value of a command is ever sent. The task key a subagent passes to its own task_start can label its step (a display hint).), the `summary:` line of a crew report, and a session label (at most 60 characters: the `ALLYE_SESSION_LABEL` variable or the title Claude Code gives the session) with the name of the working folder. A crew report is also read from the subagent transcript when the final message has none (only its whole-line fields leave, never the transcript). Small numbers and keywords from the report (attempt, next step, gate, checks, finding counts, phase, ready/approved) and the pull request number from the `- PR: #N` line of the mission log go with them. Paths, URLs, emails, IP addresses, secrets and backticked code are stripped on your machine on a best-effort basis, with no guarantee, and Allye scrubs them again (the Allye scrub is the authoritative one); `/allye:hooks live activity off` turns the texts off (so does Detailed Live in the Allye app). Only you can see these texts in Allye (a teammate's token receives none). Allye keeps them for 30 days with the run: the three texts, the session labels, up to 50 activity phrases per step and the working folder name; turning Detailed Live off deletes them. A small background watcher (one per session, no network use while Claude Code runs) ends the run on Allye when Claude Code is closed without a normal exit. Through the Allye MCP, `task_start`, `task_submit`, `spec_context` and `spec_get` (and a `/bridge` launch with a key) tie a session to a spec or task. The subagent type, tool names, the texts and `allye:<action>` / spec / task keys DO leave your machine; prompts, commands, tool inputs and outputs, file paths, notification messages, assistant messages other than the report's whole-line fields, transcripts, branch names and credentials never do. The name of the working folder (one path component, never the path) leaves only with a session label, and not when its name looks secret. Update the plugin only after the Allye API that accepts the new fields is live. Control it with `/allye:hooks live off|on|status`; events, fields, the watcher and local files are in [docs/live-reporting.md](docs/live-reporting.md).

#### Answering from Allye (Claude Code, optional)
With Live reporting on, a blocking `PermissionRequest` hook (`hooks/live-answer.sh`, timeout 120 s) lets you answer a question (`AskUserQuestion`) or answer a permission from Allye, with the same options the terminal shows as far as a hook can reproduce them, while the dialog is open. The terminal always keeps the last word (the dialog stays usable while the hook waits) and on any doubt the hook exits with no output. **Options** (seven fixed ids with fixed labels): `allow_once` "Yes", `allow_edits_session` "Yes, allow all edits this session", `allow_session` "Yes, allow for this session", `allow_folder` "Yes, allow this folder", `allow_always` "Yes, always allow" (saved in a settings file, it outlives the session), `switch_auto` "Yes, switch to auto mode" (only `Bash`, in the `default` and `acceptEdits` modes) and `deny` "No". `allow_once` and `deny` are always offered; the others only when the hook can reproduce them for that call, and when the terminal shows something it does not offer (an unmapped rule, the option for a protected `.claude` folder, a folder it refuses) the request is flagged `options_partial`, so Allye knows the terminal shows more than it offers. `allow_folder` is never offered for `/`, your home folder or their ancestors. **Rules stay on your machine**: the rule text, directories and modes Claude Code suggests are held in memory only and are rebuilt into the answer of the option you chose; Allye can only pick one of the ids the hook offered (plus a cleaned deny message), never supply a rule. **Risk** (`Bash`, protected paths such as dotfiles, `scripts/`, manifests, lockfiles and CI files, paths outside `CLAUDE_PROJECT_DIR` or all path tools when it is unset, any Allye MCP write, other MCP or unknown tools) is still computed and shown, but no longer limits what you can choose. Allye asks for a fresh password or MFA (valid for 300 s) for every allow except `allow_once` at normal risk; the API enforces it and the app prompts, outside the hook. Tools on a short denied list (`ExitPlanMode`) and unknown tools get no phrase and are answered in the terminal; with texts off (Detailed Live or `live activity off`) no options are sent and only the legacy allow once at normal risk, or deny, applies. A repository `.mcp.json` server named `plugin_allye_allye` cannot be told from the plugin's by name (known limit; the API keeps any higher risk it computes). **What leaves the machine**, per request: the session hash, the kind, a hash of tool name and input (SHA-256 of `jq -S -c` over `[tool_name, tool_input]`; for a question, over its `questions`), the risk class, the tool name (other MCP servers as `mcp`), the cleaned activity phrase (a fixed phrase such as "Use a tool" for other MCP tools, `WebFetch` and the tools with an option proven), for a permission the option ids with their fixed labels and `options_partial`, for a question its cleaned texts (none is sent, and no question is opened, when Detailed Live is off) and the reporter's last `seq`; the reporter also sends the call id `tu` and, when a call ends, `cmd_end` `{tu, h, seq, at, ok}`. Never the raw command, path, prompt, tool input, rule text, directory, suggestion entry, mode or destination. **The wait** is up to 110 s (hook timeout 120 s); it stops at once when Allye reports the request terminal, expired or not answerable, cancels the request on exit while pending, and after an answer in the terminal keeps waiting until Allye ends the request or the 110 s pass. `/allye:hooks live off` (also unpaired, no credential or an unusable origin) stops the events and `cmd_end`, and the hook exits at once with no network call; the origin comes only from the pairing file; after a failed open it pauses 60 s (10 minutes after a 404 or 405). **Spike verdict** `VERDICT: permission=go question=go` (questions use the `PermissionRequest` decision `updatedInput.answers`; a `PreToolUse` hook shows no dialog): [docs/spikes/live-return-channel.md](docs/spikes/live-return-channel.md); check it with `node --test test/test-spike-doc.mjs` (or `npm run test:hooks-config`); a real rerun needs an interactive Claude Code session. **Known limits:** decision texts get NFC only when `uconv` is installed, length caps count code points, the hook tests use GNU tools and there is no CI for them yet; update the plugin only after the Allye API that accepts the new fields is live (releases happen on merge to `main`, API first). Details in [docs/live-reporting.md](docs/live-reporting.md).

### Codex, OpenCode
Paste into the agent. The install and update guides install one pinned release: the latest GitHub release unless you name a version. They check that it exists, never download from a branch, and keep a timestamped backup of any config they rewrite (`opencode.json`, `~/.codex/AGENTS.md`, `~/.codex/skills/bridge*`) under `~/.allye/backups/<harness>/`. **OpenCode versions.** Allye runs in OpenCode 2.6.7 or newer and in 1.18.29 to 1.x, with the same settings entry in both. For any other version, update OpenCode first; an Allye that is already installed keeps working. **Live and pinned preferences in Codex (optional).** A small Codex plugin of its own, `allye-live` ([`packages/allye-codex`](packages/allye-codex/README.md), Codex 0.180.0 or newer), shows your Codex sessions in Allye while they run and loads your pinned preferences in each new, cleared or compacted session. You install it, read and trust its hooks in `/hooks`, and pair with the skill `allye-hooks`, which shows account and organization before anything is stored. Before that nothing is sent. Codex sends less than Claude Code: no prompt, command, patch or path, no fingerprint of a call, no session title and no folder name. **Nothing can be answered from Allye in Codex.** The pairing is separate from the one of Claude Code. Seen in a real Codex, and what was not: [observed](docs/spikes/live-codex.md). Install, turn off and remove: [docs/install-codex.md](docs/install-codex.md#live-optional); fields and gaps: [docs/live-reporting.md](docs/live-reporting.md#codex). **Live, answering and pinned preferences in OpenCode 2 (optional).** They are part of the `@allye/opencode` plugin (OpenCode 2.6.7 or newer; OpenCode 1 has none). Only you start the pairing, by typing `/allye-hooks pair`; it shows account and organization and asks before anything is paired. Before that nothing is sent or loaded. After it, sessions show up in Live, new and compacted sessions start with your pinned preferences, and permissions and questions of OpenCode can be answered from Allye. **Whoever is signed in to your Allye account can then allow a command on this computer** while OpenCode asks for it. `/allye-hooks live activity off` stops the texts and the answers, `/allye-hooks live off` stops reporting and answering. "Yes, always allow" is offered for fewer things than in OpenCode, and not for websites on OpenCode 2.6.7; every edit made with the patch tool is asked at high risk; on a slow connection a request or the preferences can be missed, and OpenCode goes on asking by itself. The pairing is separate from the others. Seen in one real run, partly with longer time limits than the plugin has, and what was not: [observed](docs/spikes/live-opencode.md). Set up and remove: [docs/install-opencode.md](docs/install-opencode.md#live-optional); fields and choices: [docs/live-reporting.md](docs/live-reporting.md#opencode).

```
Install Allye following: https://raw.githubusercontent.com/devshire-inc/allye-plugin/main/docs/install-codex.md
Install Allye following: https://raw.githubusercontent.com/devshire-inc/allye-plugin/main/docs/install-opencode.md
```

### Pi, OMP
```bash
pi install npm:@allye/pi@<version>          # Pi
omp plugin install @allye/pi@<version>      # OMP
```

Use a pinned `<version>` (the guides resolve it for you). Then add the `allye` MCP server as described in [install-pi.md](docs/install-pi.md) or [install-omp.md](docs/install-omp.md). In OMP, `@allye/pi` shows one notice at session start with the exact command `/mcp add allye --scope user --url https://mcp.allye.app/mcp --transport http` when no `allye` server is found in OMP's own `mcp.json` files; it never writes configuration.

### OpenBot
Paste into the chat of any bot:
> Set up Allye for my projects: read docs/install-openbot.md of the latest release of devshire-inc/allye-plugin on GitHub (the release, never a branch) and go through it with me step by step.

- **You get:** one **Commander** bot per project you choose. Each spec gets its own thread, its own copy of the code and temporary helpers, so two specs can run at the same time. Your other bots stay as they are.
- **You answer:** normally at most three questions, and you sign in to Allye once. The first yes adds Node.js and the Allye connection, only if they are missing. Then you choose the projects and say yes to one final list. No bot, skill or section is created and nothing is cloned before that last yes.
- **Know before you say yes:** a new Allye connection comes with the first yes, before the final list, and reaches every bot of that OpenBot server. Each new Commander comes with the yes to the final list and gets the same access as the bot that creates it.
- **Add a project, update or go on after a stop:** paste the sentence again into the same bot.
- **Seen so far:** the setup ran from test commits, not yet from a release. Not seen yet: another provider than Claude, a bot with limited access, several projects in one setup, a project added later, a clone made by the setup, and a restart or update of OpenBot with Node.js installed by it. Helpers on the model of their role were seen only with Claude. Details: [observed](docs/spikes/openbot-setup.md). Steps: [docs/install-openbot.md](docs/install-openbot.md).

## Your organization's skills
`install.sh` installs the skills your organization keeps in Allye's **Skills** section (per tenant and team) into a harness on your machine. It is not needed to install this plugin.

```bash
export ALLYE_PAT=pat_...                    # Allye → Settings → API
./install.sh list --scope team              # approved skills you can see
./install.sh install claude team-standards  # claude | codex | opencode | pi | omp
./install.sh install claude team-standards --reinstall   # replace an edited copy (kept as a backup)
./install.sh status                         # offline integrity check
```

Each install downloads the skill's approved release, verifies every file and the canonical hash, opens a distribution for this machine, verifies the API-signed execution token, publishes the files into the harness's user skills directory with a provenance sidecar, and records the result on the API. The API decides which runtimes may receive skills; the installer reports its decision rather than working around it. Requires `bash`, `curl`, `jq` and Node.js 18+. The installer speaks compatibility contract `1.1.0`. Until the allye-api PROD release that supports contract `1.1.0`, the installer works only against HML (`ALLYE_API_URL` pointing at the HML API). Against PROD it fails with `409 RUNTIME_INCOMPATIBLE` or an execution-context error about a missing signing key, and changes nothing. Who can install, where skills go, how edited, deleted and moved copies are handled, and the API errors are in [docs/org-skills.md](docs/org-skills.md).

## Repository layout
```
bootstrap/allye.md          shared bootstrap text (single source; scripts/sync-bootstrap.sh copies it to manifests/codex/AGENTS.md)
skills/bridge/              the Bridge skill: the core, the flow, one text per role (roles/) and its references
agents/bridge-*.md          native crew subagents (Claude Code; OpenCode registers them from here): load the role text under a per-role tool allowlist
hooks/                      Claude Code hooks (bootstrap, pinned preferences, Live reporter, blocking answer hook) and the script behind /allye:hooks
.claude-plugin/, .mcp.json  Claude Code plugin and marketplace manifests; .agents/plugins/ is what Codex reads instead: only the Live plugin
manifests/                  Codex copy of the bootstrap (codex/AGENTS.md, synced), a sample OpenCode config (opencode/) and the Commander skill entry and instructions (openbot/)
packages/                   packages/allye-opencode (OpenCode plugin, on npm as @allye/opencode) and packages/allye-pi (Pi/OMP extension, root package.json, on npm as @allye/pi); allye-codex (the Codex plugin allye-live: hooks, copies of the scripts of hooks/ and the skill allye-hooks), installed from this repository
install.sh, install/        organization skills installer and its tests; the Bridge scripts (their model tables are in crew/), the setup helper (setup.mjs), the one that looks at a tool before its setup (setup-look.mjs), the helper for specs and code copies at the same time (running.mjs) and the one that works out which tasks are built together (tracks.mjs)
docs/                       per-harness install and update guides, the guided setup for the five tools (setup-tools.md), the shared project setup steps, models per role, organization skills details
```

## Development
```bash
npm install
scripts/sync-bootstrap.sh   # after editing bootstrap/allye.md; scripts/sync-codex-plugin.sh after editing a script in hooks/ that the Codex plugin copies (then give that plugin a new version)
npm test && npm run typecheck   # tests (offline): bootstrap, hooks (npm run test:hooks), crew agents, skills, installer and docs gate, Pi and OpenCode; then the Pi typecheck
cd packages/allye-opencode && bun install && bun run typecheck && bun run build
```

## Releases
Releases are automated by semantic-release on every push to `main` (Conventional Commits). It bumps the version in `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `packages/allye-opencode/package.json`, `package.json` and `package-lock.json`, updates `CHANGELOG.md`, tags and creates the GitHub release. CI then publishes `@allye/opencode` and `@allye/pi` to npm when their version changed. `./release.sh [major|minor|patch]` is the manual fallback. The Codex plugin `allye-live` keeps a version of its own, which changes only with its content, because Codex asks you to review the hooks again after each change.

**License:** MIT, see [LICENSE](LICENSE).
