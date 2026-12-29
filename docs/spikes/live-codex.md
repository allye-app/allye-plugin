# Observed: Live in Codex (ALY-354)

One short real run of 2026-12-29: Codex 0.180.0 in the terminal on Linux, in temporary folders, with invented data, signed in with a ChatGPT plan. The plugin `allye-live` was installed from the branch of this change, not from a release.

**Pairing with Allye and the Live screen were not observed.** The test server refused the test account at the MCP connection, so no pairing code came from Allye. The hooks were then run against an imitated Allye on the same computer, which recorded what they sent. Run this part again before the release, or say that it was not observed.

| Part | State |
|---|---|
| Install from the marketplace with `--ref` | seen, with a branch as the ref; a release tag not observed |
| The screen that asks to review the hooks, and `/hooks` | seen: Codex lists the hooks as new, and they run only after "trust" |
| How the skill is called | seen: `$allye-live:allye-hooks pair` |
| The sandbox and the pairing script | seen: the sandbox refuses the data folder. The skill printed the command; asked to run it outside, Codex ran it after its approval step |
| Allye refuses the pairing | seen: the skill stopped, cancelled the challenge and stored nothing |
| Pairing with Allye, account and organization question, Live screen | **not observed** |
| Started, working, a shell call, `apply_patch`, a helper, waiting for a permission, idle | seen (imitated Allye) |
| Idle after Esc | seen (imitated Allye) |
| A new session after `/clear`, with the preferences loaded again | seen (imitated Allye); compaction not observed |
| Pinned preferences reach the model | seen with two short entries (imitated Allye); a long text not observed |
| Planted text in the prompt, command, patch, answer and paths | seen: none of it was sent, and no fingerprint of a call |
| Closing the terminal screen with `/quit` | seen: the session stays open in a background server of Codex; no end was sent at once |
| `SessionEnd` | seen once, later than the closing of the screen |
| The process name `codex` when Codex is killed | seen: the watcher sent the end of each open session |
| Removing and adding the marketplace again | seen: the pairing data stays (imitated Allye). Whether hooks are reviewed again after a changed content: not observed |
| Hooks in the desktop app, macOS | **not observed** |

Two effects to know:

- With automatic approval review, Codex also runs the permission hook, so Live can show "waiting for you" for a moment although nobody has to act.
- A helper tool of Codex reaches Live under the name that Codex gives it, for example `collaborationspawn_agent`.

What the plugin and the guides say beyond this table was read in the public source of Codex 0.180.0 (tag `rust-v0.180.0`).
