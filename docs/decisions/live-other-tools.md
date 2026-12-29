# Live in other tools than Claude Code

ALY-354 [D-03], [D-10], [D-11] and [D-12]. Codex is the first other tool. OpenCode 2 and the answers from Allye there came with ALY-356: see [below](#opencode-2-and-answers-from-allye).

## Context

Live and the pinned preferences worked only in Claude Code. Codex runs hooks with nearly the same payloads, and it can read this repository as a plugin source. Then it would find the Claude Code plugin with all its hooks, also the one that answers permissions. Codex also asks the user to review the hooks of a plugin again whenever any file of that plugin changes.

## Decision

- **One program cleans and sends.** `hooks/live-report.sh` stays the only one that cleans texts and sends events. Another tool calls it with the same payload shape, or through an adapter that passes a closed list of fields. So there is one privacy rule to test, not one per tool.
- **The credential says which tool it is.** Each tool has its own pairing and its own private file, and the client kind in that file decides what is sent. Ending one tool does not end the other.
- **A small Codex plugin of its own.** `packages/allye-codex` holds only the hooks, copies of the needed scripts and the skill `allye-hooks`. `.agents/plugins/marketplace.json` offers it as `allye-live`. Codex takes that file before the one of Claude Code, so the Claude Code hooks cannot land in Codex. Bridge and the connection keep their present install.
- **A version of its own.** The plugin's version changes only when its content changes, not with each Allye release. A test holds a list of versions and content hashes, and compares with the release tags.
- **No answers from Allye in Codex for now.** While a hook waits, the Codex terminal is blocked. The plugin has no answer hook, and the answer script ends at once for a Codex credential.

## Consequences

- A change of a shared script needs a copy (`scripts/sync-codex-plugin.sh`) and a new plugin version; users of Codex then review the hooks once more. The tests fail when one is forgotten.
- Codex sends less than Claude Code: no hash of a call, no title, no folder name. The list is in [Live session reporting](../live-reporting.md#codex).
- Users install one more plugin for Live, trust it and pair it themselves.

## Other choices

- Writing into the user's own Codex hooks file: it would mix with the user's hooks.
- Offering the whole repository as a Codex plugin: Bridge and the connection would be there twice, and Codex would check the whole folder at each hook.
- Links instead of copies: Codex installs only plain files and folders.

## OpenCode 2 and answers from Allye

ALY-356 [D-11], [D-12] and [D-13].

### Context

OpenCode 2 gives a plugin its events, hooks around each tool call, and a way to reply to an open permission or question while its own screen stays usable. No process has to be held while somebody decides.

### Decision

- **Permissions and questions of OpenCode are answered from Allye already in the first version.**
- **The same programs.** An adapter in `packages/allye-opencode` hands a closed list of fields to `hooks/live-report.sh`, and the same payload shape as Claude Code's to `hooks/live-answer.sh`, which stays the only program that opens, waits, checks and cleans a request. The build copies the scripts from `hooks/` into the package, so the repository holds no second copy.
- **Reply, do not block.** The plugin answers the open request instead of holding the tool call, so the first answer counts, in OpenCode or in Allye.
- **Less or equal, never more.** Allye offers at most what OpenCode's screen offers. Rules and values come from what OpenCode holds, never from Allye. "Always" is left out wherever OpenCode would save something wider than the one thing asked, and for every shell command.
- **No new names at Allye.** A request names tools that Allye already knows.

### Consequences

- Whoever is signed in to the owner's Allye account can allow a command on that computer while OpenCode asks. The setup says so before pairing, and `live activity off` stops answering.
- Fewer choices than in OpenCode: see [the table](../live-reporting.md#answering-from-allye-in-opencode).
- The adapter follows how OpenCode names its actions and patterns. A new version can change them; what the plugin cannot place stays in OpenCode or is asked at high risk.
- What only a real run proves is listed in [observed](../spikes/live-opencode.md).

### Other choices

- A reporter written again in TypeScript: no need for `bash` and `jq`, but a second privacy cleaner to keep equal.
- Answering through OpenCode's permission hook: it would hold the tool call.
- Sending the pattern of "always" to Allye: it would show more, but it can hold parts of a command.
