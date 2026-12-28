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

## One Engineer against several on the same tasks (2026-12-28)

An invented repository without packages, one spec with eight small tasks, the same start commit, the same packets and models (Engineers and Inspector on Sonnet 5.6, Shield on Opus 5.6), both runs at the same time on one computer. The script gave five tracks for the first wave and one track for the last two tasks.

| | One Engineer | Five, then one |
|---|---|---|
| **Build time: first Engineer start to the last checked commit** | **144 s** | **166 s** |
| of it work of the Engineers, one after another in the chain | 125 s | 44 s, then about 40 s |
| of it checks and joins | 5 s | 16 s |
| of it pauses between the steps | 14 s | about 66 s |
| Total time up to the end of the reviews: build, full tests (5 and 1 s), slower review (69 and 90 s) | about 218 s | about 258 s |
| Hand-offs (Engineers and two reviews) | 3 | 8 |
| Usage of the Engineers, as the tool counts tokens | 59,000 | 264,000 |
| Usage of the Inspector and of Shield | 66,000 and 60,000 | 67,000 and 67,000 |
| Findings: critical, high, medium, low | 0, 0, 5, 5 | 0, 0, 3, 9 |

What this says:

- No work was lost, no join failed and no serious finding came with several Engineers. One Engineer: 10 findings, 5 of them medium. Several: 12, 3 of them medium. Some were the same in both.
- **For tasks of less than a minute it does not pay on the clock.** The work itself was about 30 seconds shorter, but the Commander needed longer between the steps than the Engineers saved. Each Engineer also reads the rules and the spec again, so the usage was about four times as high.
- The push proposal was not part of the runs: both stopped after the reviews, which took 69 and 90 seconds.
- This is one run of each kind. It is evidence, not a promise.

**Larger tasks, from the build of this feature itself.** Three independent tasks were built at the same time by three Engineers. They took 10, 5 and 2 minutes: the wave was over after 10 minutes, where one Engineer would have needed about 18. There was no run with one Engineer to compare with, so this is a sum, not a measurement.
