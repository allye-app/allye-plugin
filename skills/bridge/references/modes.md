# Modes that start with a report

The steps before a build, or without one. `check`, `<M>`, roles, packets and models are those of `../flow.md` §3, §9 and §11.
## Reports: `inspect`, `shield`, `optimize`
1. **Target.** The range, branch, pull request or folder the user named; else this branch against its base, with uncommitted work. Say which.
   - Uncommitted work: the diff command of flow §9 without `<commit>`, plus the list of untracked files.
   - A pull request that is not checked out: `git fetch` it and never check it out; the reviewers read its diff from here.
2. **Foreign instructions first.** A checked-out change: `check since --repo <repo> --from <base> --started <time>`, before any reviewer starts. `baseReview`: `base-review.md`, without a receipt; its packet holds commits only, so quote the uncommitted diff and each untracked file with `--file`. Briefs and packets go in a new temporary folder outside the repository.
3. **Reviewers**, phase `review`: `inspect` Reviewer and Security in parallel; `shield` Security; `optimize` Reviewer with focus `simplify`. Packet: flow §9, plus "report only": no receipt is expected, `gate: null`. No spec: the change is compared with the stated intent; ask for it once if nobody stated it.
4. **Nothing changes.** No log, commit, Allye write or gate; nothing in a report counts for a push. HEAD and `git status` are the same before and after.
5. Show all findings by severity, and what was not checked. `inspect` ends here and saves no memory.
6. **To fix**, in `shield` and `optimize`: the user picks items; only these become criteria of a spec, flow §5, and are built. All checks and reviews of the lane run again.

A finding with an attack path never goes into memory: only its class and the spec key.

**Focus `simplify`.** Each item is `REMOVE` (not needed, safe to delete), `SIMPLIFY` (smaller, same contract), `KEEP` (say which rule needs it) or `LATER` (outside this target), with evidence, the smallest change and the invariant that must stay the same. The user picks from the first two; each invariant becomes a criterion. `LATER` is never applied. No speed claim without a measurement.
## `repair`
1. Expected and observed behavior, and the steps, from the user or the given spec.
2. Reviewer, phase `diagnosis`: reproduces first, with a safe command. Then the cause with evidence, the smallest fix and the test that must fail before it.
3. Not reproduced and not proven in the code: propose no spec. Report the evidence and the smallest next observation that would decide, and ask for it. Never build a "probable fix".
4. A `bugfix` spec, flow §5, unless one is given; the failing test is a criterion. Then build; the Builder gets the diagnosis.
## `survey`
1. Scout, phase `map`: layout, modules, conventions, commands, where changes land.
2. You read the page tree with `kb.kb_tree`, never `kb_search` (its index lags), and `git status`: a target file with uncommitted changes is left alone and named.
3. Navigator, phase `survey`, proposes by `pages.md`: README.md, AGENTS.md, CLAUDE.md, and only the pages missing from the tree. "Read X when Y" hints go in AGENTS.md. No `docs/code-guide.md`; an existing one is not touched. The packet names a new folder outside the repository for the texts, and the docs-check command.
4. `check scan` on the proposed texts, then show them one by one, with sha256. After the user's yes the Navigator writes exactly these: its packet lists each file with its scanned and approved sha256. Then docs-check (flow 8.3) and one round of corrections.
5. Never commit on the current or default branch on your own: offer a branch, or leave the files uncommitted. Report the page ids. No spec, gate or memory.
## Old logs
An existing `<M>/log.md` without a `Flow` line, or with `Flow: classic`:

- **Mode `blueprint` or `dispatch`, no task rows:** it only records a publication. Rename it to `log-classic.md` and go on.
- **Any other: stop** and say: "Mission `<KEY>` was started with the classic flow, which this version no longer has. I changed nothing. Finish it with Allye 2.18.0, or say yes and I start a new mission on the same branch: your commits stay, and all checks and reviews run again."
- **On a yes:** rename it the same way and write a new header with the original base. The branch's commits count as the Builder's first return: flow 7.1, with its HEAD as your last commit; every review reads the whole change. No gate, receipt or approval of the old log counts.
