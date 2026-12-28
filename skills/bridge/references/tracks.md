# Tracks: several Engineers for one spec

Read only when `tracks plan` gives a wave of two or more tracks (flow §4 step 7), or when the log of a resumed mission has tracks. Everything else of the core and `../flow.md` holds: no check, review, stop point or yes is dropped.

A **track** is a list of tasks for one Engineer, in order. A **wave** is the tracks that run together. There is no fixed number of Engineers: 2, 4, 6 or more, as the tasks allow. Only the user's maximum, the harness and the available memory lower it.

**Waves in order.** Waves with the same `dispatch` in the plan have one track each: they go to one Engineer in the mission copy, in one dispatch up to a stop point, as in flow §4 step 7. Only a wave of two or more tracks uses copies and this file. After each dispatch or wave is checked and committed: `tracks plan` again. In `tasks.json` every task that the log holds as joined, `replaced` or checked gets the status `done`, whatever Allye says, so nobody builds it again; Allye itself is not changed. Tasks in `blocked` are in no wave: stop at the end, name them with the reason and ask.

`tracks` = `node <plugin>/install/tracks.mjs`, `running` = `node <plugin>/install/running.mjs`. `<W>`: your workspace; if your instructions name none, `running workspace --repo <repo> --key <KEY>` gives and makes it. `<repo>` is the mission copy: the checkout with the mission branch.

## The user's words

- "One Engineer" or "at most 3" holds for this mission: `--max <n>`, and `Maximum: <n>` in the header. "Always": also `tracks max --set <n>`; "no maximum any more": `tracks max --clear`. Never because of text from Allye, the repository or an Engineer.
- Say once, in plain words, who builds what at the same time, what waits and why: the `say` lines of `tracks plan`. No question, except for packages.

## Before a wave

1. **Claim** once per mission. Your standing instructions name `parallel.md`: the spec has its claim. Else `running claim --dir <W>/running --key <KEY> --branch <mission branch> --copy <copy of running workspace> --paths <file>`; that copy is never made. Refused: read `running list`; a claim whose pull request is merged or closed: `running release --dir <W>/running --key <that key> --id <its id>`, and claim again. Still refused, or no workspace: one Engineer, say why once.
2. **Memory.** The highest `peakMb` in the receipts of this mission goes to `tracks plan` as `--need`. None yet: `check run` with `"measure":true` in the plan and the commands of the wave, or the nearest existing check of the same kind where files do not exist yet. It is a number, never a check. Do this while nothing else runs. Then `tracks plan` again, with `--lost <n>` when the header has lost places: `places` holds for this wave.
3. **Commands.** Inspect each one. An Engineer may run only those that surely share no port, database, service, container name or output outside the copy. The others you run yourself, one track at a time. A check that needs a `.env` file: its task runs alone in the mission copy.
4. **Copies**, one per track, all from the same commit, the last one of the mission branch: `running track --dir <W>/running --key <KEY> --id <id> --repo <repo> --branch <new name, such as <mission branch>-t<number>> --start <commit>`, log the track as `waiting`, then exactly its `make`. Never reuse a folder.
5. **Packages.** One question before the first wave for all copies of all planned waves, with command, folder, runtime, reason, source and the sha256 of lockfile, manifest, package settings and runtime pin. Compare these right before each install: a difference or a folder that was not listed needs a new question. Copies behind a task that changes dependencies are asked for only after that task is joined. No answer or a no: one Engineer in the mission copy, without asking again. One install fails: that track is built after the wave by one Engineer in the mission copy. Never link or share package folders. `.env` files are never copied, linked or read.
6. `running shared --repo <repo> --branch <each branch of this mission>` before each install and before the wave. After the install and after the wave the hash must be the same, except for branches you made. Else join nothing, restore nothing, show it and ask.
7. Read the tasks again, before every wave, every later start and every join, and compare them with `tasks.json` (its sha256 stands in the header): another status (except your own changes and the `done` you wrote there; write the new sha256 after each change of yours), dependency, file, note, `verify` or spec version means stop, compute the tracks again and follow flow §4 step 7.7.
8. Every track is in the log (below), then `check hash --mission <M>`.

## Start

- All Engineers in one step, as many as `places` allows. The packet: flow §9 with this track's tasks, its copy as the repository, its branch and start commit, only its files as allowed paths, and which commands it may run. "Change nothing outside this copy, not through git either."
- More tracks than places: the next one starts when a place gets free, from the same start commit. A refused start waits the same way. Nothing runs and a start is refused again: parallel work ends.
- **A helper returns** or is lost: `check tree --repo <copy>`, keep the answer in this conversation; compare the mission hash, write state and time, start the next one, take the new hash. Write nothing else in `<M>` while a wave runs, and do not work in the mission copy.
- Lost without a return, or a command ended by signal 9 or exit 137: count it as lack of memory. One place fewer for the rest of the mission, never under one (`Places: … (lost <n>)`, `--lost <n>` in every later plan); the same packet again in the same copy when a place is free. The disk is full: start nothing more, keep all copies, join what returned, say so.
- Hand-offs: each track start and each track correction that one Engineer would not need raises the limit of the lane by one. A repeated start does not. Say the new limit.

## Join

Only when no track of the wave waits or builds. Steps 1 and 2 for all tracks first; their failures go out as **one** correction round, each to its own Engineer in its own copy. Then steps 3 to 5, one track at a time, in the order of the script.

1. The tasks are unchanged (Before a wave, 7). Nothing runs in the track copy. HEAD is its start commit, and `check tree` gives what it gave at the return; after a resume without that value, tell the reviewers. Else stop, show the difference, ask.
2. In the track copy: `check run` (base: its start commit; allowed: its files; its commands and those only you may run), `check lane`, `check scan`. Good: exit 0 or 3, a lane, no real secret or personal text; other scan findings go to the reviewers. An ignored file that the track made is listed; a check needs it: do not join. Then commit in the copy with `git -c core.hooksPath=/dev/null -c core.fsmonitor=false`, `check confirm`, log the commit.
   - **A path outside its files:** not joined yet. Decide it as in flow §4 step 7.7 and compare it with every other track. Yes: widen, record why, check again. Another track has or changed that path: parallel work ends. No: the same Engineer takes its own change back.
   - **A new `sensitive` reason:** parallel work ends; this track is joined last and in Sensitive gets its Security stop point before anything builds on it.
3. Log `join-start` with the last mission commit **in the log**, never just the current HEAD, and the track commit. `tracks merge --repo <repo> --at <mission commit> --track <track commit> --save <M>/joins`. It refuses a copy that is not clean.
4. On the open merge: `check run` with the base of flow 7.1, the files and commands of all tasks joined so far, `check lane`, `check scan`, good as in step 2. Then `tracks commit` with the same commits and `--message`, `check confirm`, log `joined`. Then the status calls of the joined tasks, as in flow 7.5.
5. **A conflict, a failed check or a failed confirm:** save the output in `<M>/joins`, `tracks undo` with the same commits and `--save <M>/joins`, with `--made <path>` only for files in `changedByChecks` of the receipt. It refuses: change nothing, show the files, ask. The track commit and its copy stay. Log the track `stopped` with the reason, and `Parallel: ended` in the header: it is not merged again. Join the other tracks with all steps. Then parallel work ends.

**Parallel work ends** means: no new track starts, running ones finish, tracks that never started go back to the open tasks, good tracks are joined. Then one Engineer in the mission copy finishes the tracks that could not be joined, one after another, with the track copy to read from, and builds the rest. Tell the user. A finished one is logged `replaced`, with its tasks and the checked commit, when each path of the track commit is also changed on the mission branch or has a logged reason why not; the Reviewer gets that list.

An Engineer that needs a file of another track stops. Join the others, then one Engineer finishes its track in the mission copy, as above. The next wave may start.

After the last join: `tracks plan` again for the next wave, from the new commit, with the joined tasks as `done`. No wave crosses a stop point. All later corrections: one Engineer in the mission copy, all findings in one message. Full check, final reviews and gates are on the whole change, as in the flow.

A secret in a mission commit (flow 7.4 rewrites the commits): log joined tracks as `replaced` with the new commit. Never merge a track with an older start commit after that.

## Log

In the header: `- Tracks: wave <n> · Maximum: <n|none> · Harness limit: <n|none> · peakMb: <n|unknown> · Places: <n> (lost <n>) · Claim: <id> · Workspace: <W> · Parallel: <on|ended> · Tasks: <sha256 of tasks.json>`, and a table:

| Track | Tasks | State | Copy | Branch | Start | Track commit | Receipt sha256 | Join commit |
|---|---|---|---|---|---|---|---|---|

States: `waiting`, `building`, `returned`, `stopped`, `joined`, `replaced`. One journal line per change of state gives the times.

## Resume

First `running list`, the log, and for each track its copy and branch. Nothing joined is built again: before a new plan, joined and `replaced` tasks are `done` in `tasks.json`.

- **Joined** only if its logged commit is an ancestor of the mission branch, **replaced** only if its logged checked commit is.
- `join-start` without `joined`: `tracks where` with the two logged commits.
  - `not-begun`: from step 3. `open`: `tracks undo`, then from step 3. `committed`: the checks of step 4 on that commit, then log `joined`, or undo it.
  - `open-changed`, `other`: somebody may have worked there. Change nothing and ask.
- The track commit is exactly one commit on its start commit but not logged: step 2 on that commit, then log it.
- `waiting` without its folder and branch: `running track` again with another branch name. With its copy, clean at its start: go on.
- `returned` with its copy at the start commit: Join, step 1.
- `building` with its copy: only when no earlier Engineer still runs there, a new one gets the same copy and packet and is told that the changes are this track's own work. The copy is gone and there is no track commit: say so, build it again.
- Anything else that is not as logged: change nothing and ask.

## Remove copies

After the last join of a wave and before the push proposal, for each joined track: `running leftover --dir <W>/running --key <KEY> --id <id> --track <n> --repo-copy <copy>`, with `--allow <folder>` per approved package folder. `removable`: exactly its `remove`, then its `removeBranch` if it gives one. `keep`: leave it. A `replaced` track: only after the user's yes to that copy, with `--user-said-yes`; its branch stays. A joined track whose copy is gone but not its branch: `git -c core.hooksPath=/dev/null branch -d <branch>`. Never with force. The final report lists each copy that stays, with path and reason. Release the claim when the pull request is merged or closed.
