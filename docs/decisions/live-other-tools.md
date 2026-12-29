# Live in other tools than Claude Code

ALY-354 [D-03], [D-10], [D-11] and [D-12]. Codex is the first other tool.

## Context

Live and the pinned preferences worked only in Claude Code. Codex runs hooks with nearly the same payloads, and it can read this repository as a plugin source. Then it would find the Claude Code plugin with all its hooks, also the one that answers permissions. Codex also asks the user to review the hooks of a plugin again whenever any file of that plugin changes.

## Decision

- **One program cleans and sends.** `hooks/live-report.sh` stays the only one that cleans texts and sends events. Another tool calls it with the same payload shape, or through an adapter that passes a closed list of fields. So there is one privacy rule to test, not one per tool.
- **The credential says which tool it is.** Each tool has its own pairing and its own private file, and the client kind in that file decides what is sent. Ending one tool does not end the other.
- **A small Codex plugin of its own.** `packages/allye-codex` holds only the hooks, copies of the needed scripts and the skill `allye-hooks`. `.agents/plugins/marketplace.json` offers it as `allye-live`. Codex takes that file before the one of Claude Code, so the Claude Code hooks cannot land in Codex. Bridge and the connection keep their present install.
- **A version of its own.** The plugin's version changes only when its content changes, not with each Allye release. A test holds a list of versions and content hashes, and compares with the release tags.
- **No answers from Allye in Codex for now.** While a hook waits, the Codex terminal is blocked. The plugin has no answer hook, and the answer hook of Claude Code ends at once for another kind.

## Consequences

- A change of a shared script needs a copy (`scripts/sync-codex-plugin.sh`) and a new plugin version; users of Codex then review the hooks once more. The tests fail when one is forgotten.
- Codex sends less than Claude Code: no hash of a call, no title, no folder name. The list is in [Live session reporting](../live-reporting.md#codex).
- Users install one more plugin for Live, trust it and pair it themselves.

## Other choices

- Writing into the user's own Codex hooks file: it would mix with the user's hooks.
- Offering the whole repository as a Codex plugin: Bridge and the connection would be there twice, and Codex would check the whole folder at each hook.
- Links instead of copies: Codex installs only plain files and folders.
