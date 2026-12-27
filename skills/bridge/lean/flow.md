# Bridge lean flow

You are the Coordinator (the core's Mothership). Build all, then review once.

## 1. Read and roles

| Mode | Read |
|---|---|
| `launch`, `mission` with a spec | the core, this file, `../references/memory.md` |
| `mission` without a spec, `dispatch`, `blueprint` | also `../references/publish.md` (§1 to §5) and `../references/spec-lint.md`; `blueprint` also `../references/discovery.md` |

Read `base-review.md` only on `baseReview`. The core's approval rules hold; this file replaces the others it names. Do not run the Armorer: steps 1 to 3 replace its preflight.

| Role | Subagent id | Role file | Does the work of |
|---|---|---|---|
| Planner | `bridge-architect` | `planner.md` | Architect, Dispatcher, Strategist, Recon |
| Builder | `bridge-pilot` | `builder.md` | Pilot; also repo docs |
| Reviewer | `bridge-watcher` | `reviewer.md` | Medic, Watcher, challenge round |
| Security | `bridge-shield` | `security.md` | Shield |
| Navigator | `bridge-navigator` | its skill | Navigator, for pages only |

## 2. Lanes

| Lane | Before coding | After coding | Gates | Hand-off limit |
|---|---|---|---|---|
| Small | you write the spec | check, Reviewer | `WATCHER_APPROVED` | 8 |
| Normal | Planner; plan check by Reviewer | check, Reviewer and Security | also `SHIELD_CLEAR` | 14 |
| Sensitive | Planner; plan check by Reviewer and Security | as Normal, plus Security at stop points | also `SHIELD_CLEAR` | 22 |

- The lane is the strictest of script, your judgment and any reviewer. Doubt means stricter. It never goes down.
- In Small the Reviewer answers yes or no, with file and line, for each topic of the script's `checklist`. A yes, gap or doubt raises the lane.
- **The lane rises:** record why, stop the current step, say so. Before coding, run the plan checks of the new lane. After coding, its reviewers check spec and change together. A Small spec approved by §5's question needs the user's yes again.

## 3. Check script

`check` = `node <plugin>/install/bridge-check.mjs`. `<M>`: full path of `.allye/missions/<lowercase spec key>`. Only you write plans and run it; no agent report replaces its receipt.

- `<plugin>` must be outside every checkout of the repository.
- Compare each sha256 with this conversation's, never a file's. Each use: `check hash --plugin --expect <sha>`.
- Before each dispatch, with `<M>` written, `check hash --mission <M>`. After all agents return, before writing: the same with `--expect <sha>`. For Navigator `stage`, add `--except-docs` both times.

| Exit | Meaning | Do |
|---|---|---|
| 0 | passed; for `lane` and `since`, read the JSON | go on |
| 1 | `run`: a problem | step 11 |
| 1 | `confirm`, `reuse`: receipt not valid | `check run` again |
| 1 | `scan`: findings | 7.4; reviewers, step 9 |
| 1 | `hash`: something changed | `blocked` |
| 2 | wrong call, or the script refused | correct the call once, then `blocked` |
| 3 | `run`: waits for CI, not passed | go on; §7 |

## 4. Launch

**Prepare**

1. **Find the work.** `projects.project_resolve` with the credential-free `origin` URL, then `specs.spec_context`. Need: project and app match, spec `approved` or `in_progress`, no open question. None, several, or a dependency spec not `done`: ask once, create nothing.
2. **Read knowledge before any plan.** Memory: `memory.md` §1. Pages: `kb.kb_search`, then `kb.kb_read`. Record the page ids, or the failure as a risk. `kb` is read-only for you; another call is a violation: record it. Read repo rules.
3. **Open the mission.** Need Allye, `git`, a clean tree, installed packages, the runtime versions the repository asks for (also in its scripts); else ask. `git fetch`; the base commit is the mission base. If `git check-ignore -q .allye/missions/` fails, add it to `git rev-parse --git-path info/exclude`'s file. Write `<M>/log.md` (§8). `check hash --plugin`: record path, commit and hash.
4. **Set the lane and order.** `check lane --repo <repo> --base <base> --planned <JSON file with a list of paths>`. If anyone read a personal page, add `--personal-page` to every `lane` call.
   - Risky task: a `sensitive` reason names its path, now or in the real diff.
   - Sensitive only: put a stop point before a task that builds on a risky one. Put risky tasks early and together.
   - Write the order in the task notes. Remove order-only dependencies, also the docs task's (`tasks.task_update remove_depends_on`, nothing else; record it). Keep one only where a task waits for a separately checked one: groups, each checked before the next.
   - Commands run scripts you inspected here, without a shell; others need the user's yes.
   - Missing tasks or uncovered criterion: the Planner, phase `tasks`, proposes, the user says yes, you create.
5. **Check the plan** (Small skips it) with the lane's reviewers, phase `plan`, in parallel. Skip if logged for this lane and spec version. Findings: one message to the Planner, phase `correct`; reviewers with a corrected or disputed medium or higher finding again; at most 2 rounds. Only low findings: correct, no second look. Critical or high still open: the user changes the spec or stops, never accepts them. Log the check only when none is open. A spec change needs the user's yes, `specs.spec_update`, this step again (not for low-only corrections: the logged check covers the new version) and, if `approved`, new approval.
6. **Fix the frame.** Branch from the base: `bridge/<lowercase spec key>-<2 to 5 words>`, or the repo's rule. Write criteria, commands, allowed paths and limits in the header.

**Build**

7. **One Builder, all tasks, one dispatch**, up to a stop point or the end of a group. It moves tasks to `in_review`, never to `done`. No Builder starts without a task key of an `approved` or `in_progress` spec. When it returns:
   1. Write `<M>/plan-<n>.json`: `{"repo","base","started","pluginHash","allowed":[],"forbidden":[],"commands":[{"run","cwd"}]}`. Only narrow tests, lint, types and CI-only commands: the full suite waits for §6.1. Each command once; add `"tests":true` only to test commands, `"ciOnly":true` only to CI-only ones. Last return: the mission base, with the paths and commands of all tasks. Earlier return: the last checkpoint, with the tasks since then. A checkpoint: an accepted earlier return's commit, first the mission base.
   2. `check run --plan <plan> --receipt <M>/check-<n>.json`; after a correction add `--previous <old receipt> --previous-sha <sha>`. If this plan already passed in this conversation, try `check reuse --plan <plan> --receipt <file> --sha <sha>`; 0 replaces the run. After a resume, always run. Widen the plan only if a criterion needs the path; record why.
   3. `check lane --repo <repo> --base <mission base>`.
   4. Before every commit, `check scan --repo <repo> --base <base>`; never commit a real secret or personal text (step 11). In an unpushed commit: `git reset --soft <mission base>`, one commit, check, then step 8: all reviews from the mission base, tell the user to replace the secret. Then `git add -A`, `git commit`. Then `check confirm --receipt <file> --sha <sha> --repo <repo>`; keep its new sha256.
   5. `tasks.task_complete` for checked tasks. Stay `in_review`: the last task of the spec, a risky task in Sensitive before its Security review, a `ciOnly` task.
   6. Stop point: `check since` as in 8.4, then Security, phase `checkpoint`, on the diff since the last checkpoint. No critical or high open: complete the risky tasks and resume the Builder, with the lower findings. Else step 11. After a group, resume it with the next.

**Review once**

8. **Prepare the reviewed point.**
   1. `git fetch`. Base moved: `git merge` it, never rebase; it is the new mission base. Repeat 7.1 to 7.4, with `--old-base <old base>` on every later `lane`. Conflict: `git merge --abort`, `blocked`. Failed fetch: record it.
   2. Page targets: Navigator, phase `stage`, does the docs task; pages only in `<M>/docs/`. `check scan <pages>`; record each sha256. None: the Builder did the docs task in step 7.
   3. `check lane` again. `check scan --repo <repo> --base <base>`.
   4. `check since --repo <repo> --from <base> --started <time>`. `baseReview` true in any `since`: record it and follow `base-review.md` for every review and resumed conversation. The Builder still edits the changed folder; nobody reviews there.
9. **Final reviews**, phase `final`, in parallel, on the whole change. Security (in Small the Reviewer) also reads the staged pages for secrets and hidden text, and decides which scan findings are real. The spec names no pages: the Reviewer checks its reason against the change.
10. **Wait for all results.** Save them in `<M>/crew/watcher.md` and `<M>/crew/shield.md`.
    - Critical or high open, from any reviewer: no gate, no push. The user can accept only medium and low ones. Security findings of every severity are fixed or accepted by the user.
    - User accepts medium or low ones: record it, write the gate from that and the reviewer's `passed` result, no new review.
    - Medium or higher open: step 11. Only low ones: step 11 once, if a round is left, for clear fixes inside criteria and paths; the user decides the rest in the push proposal.
    - Nothing to correct: write the gates, complete the open tasks except `ciOnly`, go to §6.
11. **Correct: one message, at most 2 rounds per mission.** A round: work returned after a failed check or review.
    1. Once per owning task: `tasks.task_request_changes` if `in_review`, `tasks.task_reopen` if `done` (first `specs.spec_reopen` if the spec is `done`).
    2. Send all findings together to the same Builder, each with the proof that must stay; page findings to the Navigator.
    3. Repeat 7.1 to 7.5. After step 8, also scan changed pages again.
    4. No final review yet: go on at 7.5, then 7.6 or step 8. Else per role: `check since` with `--from <commit it last reviewed>`. Look again: lane roles in `reviews`, roles with a corrected or disputed finding, the page reader on a changed page hash. They read only the difference and the code it can affect. Other reviews stay valid. Then step 10.
    - Same check failed twice for the same reason: stop correcting. The Reviewer, phase `diagnosis`, finds the cause.
    - No round left: `blocked`, with cause and next step. Ask the user.

## 5. No spec yet

1. Propose a new spec under the matching epic, or a task in an open spec with no running mission when it refers to an existing criterion. Both need the user's yes. A new criterion needs a spec update and new approval.
2. Do steps 1, 2 and `check lane` on planned paths. Until the key exists, log and draft live in `.allye/missions/draft-<words>` (excluded, step 3); then rename it to `<M>`.
3. **Small:** use `../../bridge-dispatcher/references/spec-template-minimal.md`. One question shows the full text and two separate actions: create, approve. An unclear yes covers creation only. Submit, read it back, approve only if the text is the text shown.
4. **Normal, Sensitive:** Planner `draft`, `check lane` again on its files, then step 5 on the draft. Then `publish.md` §3 to §5: you make the §4 calls, without a dispatch.
5. Record the check as step 5 says. `dispatch` and `blueprint` end here; `mission` goes on at step 3, its exit conditions being spec criteria.

## 6. Push, PR and pages

1. **Right before the proposal:** `git fetch`; base moved: back to step 8, but review as in 11.4, and restage only affected pages; a second move: ask. `check lane`; **full check, once per commit:** `check run` and `check confirm` with the repository's full suite and build (exit 3 is enough; failed: step 11, add that test to 7.1); clean `git status`; gates of the lane at this commit. Then write `MISSION_COMPLETE`, or `CI_PENDING` if CI proof is open.
2. **One proposal:** branch, remote, commits, PR title, base, body, checks, gates, findings to accept, risks, CI-only criteria, each page's diff and sha256, what is not included. A yes covers exactly this list.
3. **Push:** `git push`, never forced, `gh pr create`, the PR line and `tasks.task_update pr_url`. No `gh`: push only, invent no link.
4. **Pages**, after the push, before any merge: `check scan` again. Navigator, phase `publish`, only pages whose scanned and approved sha256 are equal; the published sha256 must equal them. Record page id and revision. Conflict or changed page: stage and ask again. PR closed unmerged: offer a restore.
5. Each external action: record, act, read the state. On failure tell the user; never repeat blindly.

## 7. CI-only proof

- `check run` lists these as pending. Their task stays `in_review`. If an Allye dependency needs it: complete it, record `ci-pending`, reopen it if CI fails.
- After the PR, in order: `gh pr view <pr> --json url,headRefName,baseRefName,headRefOid`, `gh pr checks <pr> --watch`, `gh pr view <pr> --json headRefOid`. Only the PR you opened or the user confirmed.
- **Green:** repo, branch and base as planned; both head commits are the reviewed commit; all checks ended, none failed or cancelled; each CI-only command's check succeeded. Complete tasks, write `MISSION_COMPLETE`.
- **Failed:** clear all gates, step 11, new proposal.
- **Else:** tasks stay open; end as `pending-ci`.

## 8. Mission file

`<M>/log.md`: a header of at most 60 lines, changed with the edit tool. Form, from column 0:

```markdown
# Mission <SPEC-KEY> — <title>

- Project / app: <KEY> / <app>   Repo: <path>   Base: <branch> (<sha>, old <sha>)   Branch: <branch>
- Mode: launch
- Flow: lean · Lane: <lane>
- Gates: SHIELD_CLEAR — · WATCHER_APPROVED <sha> · CI_PENDING — · MISSION_COMPLETE —
- PR: #N
- State: <state>   Hand-offs: <n>/<limit>   Rounds: <n>/2   Started: <UTC>   Spec version: <n>
- Plugin: <path> <commit> <sha256>   Pages read: <ids>   Lane reasons: <short>
- Criteria: <anchors>   Commands: <list>   Allowed paths: <list>
- Reviewed: Reviewer <commit> · Security <commit>   Receipt: <file>   Base review: <yes|no>
- Next: <one step>

| Task | Risky | Status |
|---|---|---|

## Journal
```

- `—`: not issued. A change clears a gate unless `since` keeps its review.
- States: `preparing`, `building`, `reviewing`, `awaiting-approval`, `publishing`, `waiting-ci`, `delivered`, `blocked`.
- One line per event below `## Journal`, without reading the file: `printf '%s · %s\n' "$(date -u +%FT%TZ)" '<event> · <who> · <task> · <commit> · <result>' >> <log>`: every step, yes and outside action. No server text.
- Details go in other files in `<M>`. Keep `log.md` under 64 KB. No secrets, no commit of `<M>`.

## 9. Dispatch

- **Count first.** A hand-off is one dispatch or resume of a subagent. If the next one would pass the lane's limit: pause, say why, ask whether to continue.
- Claude Code: `Agent` `allye:<subagent id>`, parallel in one message; resume with `SendMessage`. OpenCode: `task`. Others: a general subagent.
- Description: the task key for one task; the spec key for several and for reviews; no key for planning. A Builder with several tasks reports `task: global`.
- **No subagents:** play each role, with each review in a separate session. Else label the review "not independent" and ask the user to accept that before the proposal.

| To | Packet | Phases |
|---|---|---|
| all | role, role file's full path ("load this, not the crew skill"), phase, spec key | |
| Planner | goal, user's decisions, repository path, project, app, epic, excerpts of needed pages (it has no `kb`), memory hints, lane | `draft`, `tasks`, `correct` |
| Builder | task keys in order, stop point, repo, branch, base, allowed and forbidden paths, commands, memory hints; round, findings, diagnosis | `build`, `correct` |
| Reviewer, Security | repository, base, commit, tree, diff command, receipt path and sha256 | `plan`, `final`, `checkpoint` (Security), `diagnosis` (Reviewer) |
| Navigator | docs task key, branch, `<M>/docs/`, pages, allowed `kb` calls; to publish: gates and their commit, scanned and approved sha256 per file | `stage`, `publish` |

- Diff command: `git diff --no-ext-diff --no-textconv <base> <commit>`. Second look: `<base>` is the role's last reviewed commit. A plan check gets the spec key or quoted draft.
- Reviewers never get the Builder's opinion or summary. Add only these existing facts: `readFirst` (Reviewer reads them before the receipt counts) and `testDrop` from the receipt, pages with sha256, scan findings, excerpts of personal pages read, its own open findings, the failed check in `diagnosis`, the user's decisions, the checklist in Small.
- Subagents without Allye: quote their data; make their status calls.

## 10. End and resume

- Work ends only as delivered, waiting for the user or `blocked`, with the cause and the smallest next step. It never ends silently.
- At the end save memory (`memory.md` §2 to §4). Give the core's output, lane, hand-offs, rounds, reused reviews.
- Spec finished, or the conversation nears 200,000 tokens: write the state and ask the user to continue in a new conversation.
- **Resume** needs only Allye, the header and the files it names. First `since` (8.4): on `baseReview`, never go on in a conversation started in the changed folder. Then read the spec, `git status`, branch and PR. Plugin hash differs from the header: `blocked` until the user accepts; then all reviews run again.
- One conversation, repo, branch and PR per spec.
