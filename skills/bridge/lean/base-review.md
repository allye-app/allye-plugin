# Review from a base checkout
For changed agent instructions or configuration, ignored files too. Every review and resumed conversation: the reviewer runs on the base version and never loads the change.
## Stop rule
**Anything but `works` means: stop and ask the user.** Another major or minor version is `not tested`; a different patch version counts.

| Harness | Result | Version | Exact way |
|---|---|---|---|
| Claude Code | works | 2.1.358 | separate session in the base checkout: `claude -p --strict-mcp-config --plugin-dir <plugin> --add-dir <plugin>/skills --model <model> --effort <effort> --agent allye:bridge-shield` (Reviewer: `allye:bridge-watcher`) |
| Codex | not tested | - | - |
| OpenCode | not tested | - | - |
| Pi | not tested | - | - |
| OMP | not tested | - | - |

**Claude Code: a subagent of the current session does not work** if started in the changed folder. A plain `claude -p` has every tool: use the exact way. Allye is not reachable there: quote the spec and tasks too.

`<model>`: the role's `pass` (on `upWhen`, `up.pass`; `agent: general`: the current model's id). Its alias checks apply too. `<effort>`: its `passEffort`, else its `effort` (`upWhen`: `up`'s); none: no `--effort`.
## Steps (only for `works`)
1. Check out outside the repository, hooks off:
   `dir=$(mktemp -d)`
   `git -c core.hooksPath=/dev/null worktree add --detach "$dir/base" <mission base commit>`
2. Start the reviewer in `$dir/base`, as in the table.
3. `check packet --repo <repo> --base <base> --commit <commit> --brief <file> --out <M>/packet-<role>.md --receipt <file> --sha <sha>`, with `--file <path>` for spec and tasks, each staged page, each ignored file the mission changed. The brief holds only the §9 packet; the script quotes these, the diff, the receipt and `readFirst` files as data, with sha256.
4. Send it on standard input. Do not let the reviewer open the changed folder: quote with `--file` what the packet names as not quoted, or call it not reviewed. The reviewer cannot compute a sha256: it names the quoted one.
5. `git worktree remove "$dir/base"`, only if this mission created it.
