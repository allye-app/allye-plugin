# As many Engineers as the tasks allow

ALY-328 [D-05] and ALY-330 [D-01], decided by the user on 2026-12-28.

## Context

One Engineer built all tasks of a spec one after another, also when they had nothing to do with each other. A first plan allowed two at once and left the default open. The user decided: independent tasks are always built at the same time, 2, 4, 6 or more, as the tasks allow. That is the default, and the user can set a maximum.

## Decision

- **A script decides what may run together, not a model.** `install/tracks.mjs` reads the dependencies and files of the tasks and gives the same answer each time. Tasks that wait for each other, share a file, touch something sensitive or have an unclear file list are never built side by side. A spec takes part only when its plan has the line `Plan: tracks`.
- **No fixed number.** The user's maximum, the limit of the harness and the available memory set the upper bound.
- **The Commander decides what is worth it, right before each group starts (ALY-330).** After the first measurement the user decided that the number is judged at the time of the build, from the real tasks. Parallel stays the default. The Commander can only put tracks together, for one, some or all of the possible Engineers; the script applies that and refuses anything else. It says the reason in one line, asks nothing and logs it. The user's words win. The signs for small and large work are provisional, without a number as a limit, until larger specs are measured.
- **One code copy per track.** Each Engineer works in its own git worktree on its own local branch. Only the Commander commits and joins, one track at a time, and each joined state is checked before it is committed.
- **Two narrow exceptions in the core of the Bridge**, valid only while `skills/bridge/references/tracks.md` applies: the Commander may create the track copies of its own mission, and may merge a checked local track commit into its own mission branch. Pushes, other merges, other worktrees and force stay as before.
- **Doubt means one after another.** A join that fails is undone, the track is kept, and one Engineer goes on.

## Consequences

- Build time falls when tasks are large and independent. With tasks of less than a minute it does not, and usage grows with each Engineer: see [what was measured](../spikes/parallel-tasks.md).
- A plan has to name every real dependency and every file; the plan check reports one that does not.
- Reviews, full tests, stop points and approvals are the same as with one Engineer, and look at the whole change.
- More folders exist for a while. They are removed only when their commit is in the mission branch and nothing else is in them, never with force.

## Other choices

- Several Engineers in one folder: nothing to join, but the unfinished work of one breaks the tests of the other.
- One Engineer per task: more hand-offs, and each one learns the code again.
- Joining each track as soon as it returns: a little faster, but the plan and the start commits would change while others build.
