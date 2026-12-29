# Observed: the Allye plugin in OpenCode 2 and 1.19.6 (ALY-355)

What was really run on 2026-12-28 with OpenCode 2.6.7 and 1.19.6, and what was not. Both ran with temporary home and settings folders, an empty environment and an empty git project; sharing and self-update were off. Test data only; private names and paths are left out.

The plugin was built from the development branch and put into OpenCode's package cache under the number of the last release, 3.5.0, because Allye 4.0.0 was not on npm yet. So the download of the published package was not part of the run. The part with a model used one OpenAI model.

| Part | OpenCode 2.6.7 | OpenCode 1.19.6 |
|---|---|---|
| The plugin loads | observed | observed, from a local path |
| Helpers, skills, tools | observed | observed: the same as with Allye 3.5.0 |
| `/bridge` and helpers at work with a model | observed | not observed |
| Install guide, Step 3 | observed | not observed |
| Real Allye tools | **not observed** | **not observed** |

## Without a model

**OpenCode 2.6.7**

- The six helpers are there as subagents, with the Bridge skill and the valid organization skills. A linked, a writable, a damaged and a too big organization skill were left out, and so was one that called itself `bridge`.
- The start text is there once, for the main conversation and for each helper.
- Each helper is offered the tools of its role, also when the user's rules allow everything.
- Permission decisions: a tool outside the role is denied, `.env` is denied, `.env.example` is allowed, a path outside the project asks, the skill folders are allowed.
- The user's model, description, `ask` and `deny` for a helper stay. An agent under an old id exists and has no tool.
- Loading again, removing the plugin and a second entry for it doubled nothing.

**OpenCode 1.19.6:** agents, tools, skills and commands were the same as with Allye 3.5.0, with default settings and with old helper ids in the settings. Under "allow all" the names were the same in another order.

**Found and corrected during the run, then seen working:** OpenCode 2 wants the path of the `SKILL.md` file, not of its folder; and it makes no command of a skill, so the plugin now adds `/bridge` itself.

## With a model, in 2.6.7

- The start text was there exactly once in every request seen.
- `/bridge inspect` loaded the skill, picked as a command and typed as text. `@bridge inspect` stays plain text; the model then loaded the skill by itself.
- The Inspector and Shield helpers were started and read their role files without a question. Helpers run in the background: the call that starts one ends at once.
- The main conversation read the skill's files without a question. It may do everything by default, so this proves nothing about the folder rule.
- **Pathfinder, the helper with the fewest tools,** with default rules and with "allow all": editing, a shell and starting a helper were not offered. Reading `.env` was refused, reading a plain file worked. Code Mode (`execute`) was offered only under "allow all"; in it the tools outside the role did not exist or were refused by the plugin. No file changed. For this test its instructions were replaced by neutral ones, because with its own text the model did not even try.
- Allye tools for a helper worked against a local stand-in server named `allye`, directly and through Code Mode.

## The install guide, Step 3

Run with the real OpenCode 2.6.7 for Allye 4.0.0: a new settings file is private and holds the connection and the pinned plugin; an existing one keeps its other entries and its file mode. A second run changes nothing in the settings, but writes one more backup. OpenCode 2.6.7 reads both entries.

## What to know

- **A load error is not shown.** The plan said that `opencode plugin list` shows the plugin and a load error. That did not hold: a plugin that cannot be fetched is only missing from the list, with nothing in the log.
- `opencode mcp list` and `opencode plugin list` can answer empty while a new server still loads the settings: wait a few seconds and run them again. Do not use `--standalone` for this check.
- "Connected" from `opencode mcp auth` proves only the sign-in. `opencode mcp list` must show the connection as connected.
- Bridge needs `node` on the PATH that OpenCode sees. Without it, Bridge says that it is blocked.
- OpenCode 2 ignores a local folder as the plugin's source, without a message. The npm form works.
- The `skill` tool of OpenCode 2 lists only ten files of a skill, so the role files of Bridge are not in that list. They are there and can be read.
- OpenCode 1.19.6 tries to install a package of its own into the settings folder. Without a network a start took minutes, with the old and the new plugin alike.

## Known limit

Code Mode has a function `llm()` when the user switches on `codemode_agents` (`experimental.codemode_agents`, `experimental.all_flags` or `OPENCODE_FLAGS`); it is off in the releases. It asks for no permission, so the plugin cannot stop a helper from using it. It is one call of a model without tools and without the conversation: it costs tokens and opens no file. `agent()`, from the same switch, asks for the permission to start a helper and is refused. Read in the [source of OpenCode 2.6.7](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/core/src/tool/plugin/codemode-agents.ts), not tried.

## Not observed

- **Real Allye tools.** The sign-in worked, but the test account got no access to the tools. So no call of a real Allye tool was seen in OpenCode 2, and neither was the way OpenCode opens the connection to the real server.
- The guided setup and the update guide with a real OpenCode; both ran only in temporary home folders with an imitated `opencode`.
- The published package, and an upgrade from OpenCode 1 to 2 on one computer.
- Limits of the helpers other than Pathfinder in calls that a model makes; they were checked without a model.
- `Bun.file(".env")` in Code Mode: `Bun` does not exist there by default. The refusal is only tested offline.
- macOS, and Windows with or without WSL.
