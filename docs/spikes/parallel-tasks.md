# Several Engineers at once: what was seen

Evidence for the rule that Bridge builds independent tasks of one spec at the same time (ALY-328). Only what was run is written as seen.

## Proof on an invented repository (2026-12-28)

An invented repository with small helper functions, no packages and no Allye data. Seven tasks in six independent tracks; one track had two tasks that depend on each other, one renamed a file.

1. Six linked worktrees were made from the same start commit, outside the checkout, each on its own local branch.
2. Six Engineers were started in one step. All six returned after 10 to 25 seconds, and each had changed only the files of its own track.
3. Each track was checked in its own copy with `check run`, `check lane` and `check scan`, committed on its own branch and confirmed.
4. The tracks were joined one at a time with an open merge. The checks of all tracks joined so far ran on the open merge, before the merge was committed and confirmed.

| Step | Result |
|---|---|
| Six tracks: scope, lane, scan, confirm | 6 of 6 passed |
| Six joins, each with the checks of all joined tracks | 6 of 6 passed, no conflict |
| Full tests on the joined result | 28 passed, 0 failed |
| Time of all checks and joins together | 11 seconds |

A check on an open merge gives a valid receipt: the later merge commit holds exactly the checked tree.

## Harnesses

| Harness | Several helpers in one step | Limit of the harness |
|---|---|---|
| Claude Code 2.1.358 | seen: six at once | documented: 64, or 32 with little memory |
| OpenBot, a thread on Claude | seen: six at once, the same run | the one of the provider |
| Codex | documented, not observed | not stated |
| OpenCode | documented from 2.3.0, not observed | not stated |
| OMP | read in its source, not observed | 32, more wait |
| Pi | not possible: it has no subagents | - |

The sources stand in `crew/harnesses.json`.

## What the design check found

Before the build, a planner and a security reviewer checked the design for any number of copies. Each of these is now a rule or a test:

- A hook of the repository could change a file while a join was committed.
- Undoing a merge could delete work that the user had staged in the meantime.
- A memory measurement on an unchanged commit never ran.
- An approval for one package installation could have been used after the lockfile changed.
- A stop between a commit and its log line could not be resumed.
