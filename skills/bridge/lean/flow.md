# Bridge lean flow

You are the Coordinator (the core calls you Mothership). Build everything first, then review the whole change once. Follow the steps in order.

## 1. Read and roles

| Mode | Read |
|---|---|
| `launch`, `mission` with a spec | the core, this file, `../references/memory.md` |
| `mission` without a spec, `dispatch`, `blueprint` | also `../references/publish.md` (§1 to §5) and `../references/spec-lint.md`; `blueprint` also `../references/discovery.md` |

Read `base-review.md` only when step 8 says so. The core's approval rules hold. For any other file the core names, use this one. Do not run the Armorer: steps 1 to 3 replace its preflight.

| Role | Subagent id | Role file | Does the work of |
|---|---|---|---|
| Planner | `bridge-architect` | `planner.md` | Architect, Dispatcher, Strategist, Recon |
| Builder | `bridge-pilot` | `builder.md` | Pilot; also repository docs |
| Reviewer | `bridge-watcher` | `reviewer.md` | Medic, Watcher, challenge round |
| Security | `bridge-shield` | `security.md` | Shield |
| Navigator | `bridge-navigator` | its skill | Navigator, for pages only |

## 2. Lanes

| Lane | Before coding | After coding | Gates | Hand-off limit |
|---|---|---|---|---|
| Small | you write the spec | check, Reviewer | `WATCHER_APPROVED` | 8 |
| Normal | Planner; plan check by Reviewer | check, Reviewer and Security | also `SHIELD_CLEAR` | 14 |
| Sensitive | Planner; plan check by Reviewer and Security | as Normal, plus Security at stop points | also `SHIELD_CLEAR` | 22 |

- The lane is the strictest of the script's answer, your judgment and any reviewer's request. Doubt means stricter. It never goes down. The Builder never sets it.
- In Small the Reviewer answers yes or no, with file and line, for each topic of the script's `checklist`. A yes, gap or doubt raises the lane.
- **The lane rises:** record why, stop the current step and tell the user. Before coding, run the plan checks of the new lane. After coding, its reviewers check spec and change together. A Small spec approved with the one question of section 5 needs approval again.

## 3. Check script

`check` means `node <plugin>/install/bridge-check.mjs`. `<M>` is the full path of `.allye/missions/<spec key in lowercase>`. Only you write plans and run the check that counts. `check run` writes the receipt. An agent's report never replaces it.

- `<plugin>` must be outside every checkout of the repository.
- Keep each printed sha256 in this conversation; compare with it, not with one from a file.
- Before each use: `check hash --plugin --expect <sha>`.
- Before each dispatch, once `<M>` exists, finish writing it, then `check hash --mission <M>`. After the return of all agents, before you write: the same with `--expect <sha>`. For Navigator `stage`, add `--except-docs` both times.

| Exit | Meaning | Do |
|---|---|---|
| 0 | passed; for `lane` and `since`, read the JSON | go on |
| 1 | `run`: a problem | step 11 |
| 1 | `confirm`, `reuse`: receipt not valid | `check run` again |
| 1 | `scan`: findings | to the reviewers, step 9 |
| 1 | `hash`: something changed | `blocked` |
| 2 | wrong call, or the script refused | correct the call once, then `blocked` |
| 3 | `run`: waits for CI, not passed | go on; section 7 |

## 4. Launch

**Prepare** (you)

1. **Find the work.** `projects.project_resolve` with the `origin` URL without credentials, then `specs.spec_context`. Needed: project and app match, spec `approved` or `in_progress`, no open question. No project or several: ask once, create nothing. Dependency spec not `done`: ask.
2. **Read knowledge before any plan.** Memory: `memory.md` §1. Pages: `kb.kb_search`, then `kb.kb_read`. Record the page ids, or the failure as a risk. You only read `kb`; record any other call as a violation. Read repository instructions.
3. **Open the mission.** Needed: Allye, `git`, `node`, a clean working tree; else ask. `git fetch`; the base commit is the mission base. If `git check-ignore -q .allye/missions/` fails, add that path to the file from `git rev-parse --git-path info/exclude`. Write `<M>/log.md` (section 8). `check hash --plugin`: record path, commit and hash.
4. **Set the lane and order.** `check lane --repo <repo> --base <base> --planned <JSON file with a list of paths>`. If anyone read a personal page, add `--personal-page` to every `lane` call.
   - A task is risky if a `sensitive` reason names one of its paths, here or later in the real diff.
   - Sensitive only: put a stop point before a task that builds on a risky one. Put risky tasks early and together, so one stop point covers several.
   - Write the order in the task notes. Use an Allye dependency only when a task must wait for a separately checked one. A spec with such dependencies runs in groups, each checked before the next.
   - The docs task is last by order: remove its dependencies (`tasks.task_update remove_depends_on`).
   - Commands must run scripts you inspected here, without a shell; others need the user's yes. Mark those only CI can run `ciOnly`.
   - No tasks, or a criterion without one: the Planner, phase `tasks`, proposes, the user says yes, you create.
5. **Check the plan** (Small skips it) with the lane's reviewers, phase `plan`, in parallel. Skip if logged for this lane and spec version. All findings go in one message to the Planner, phase `correct`; same reviewers again; at most 2 rounds. Critical or high still open: ask the user. Any spec change needs the user's yes, then `specs.spec_update` and this step again; an `approved` spec also needs new approval.
6. **Fix the frame.** Branch from the base: `bridge/<spec key in lowercase>-<2 to 5 words>`, or the repository's rule. Write criteria, commands, allowed paths and limits in the header.

**Build**

7. **One Builder, all tasks, one dispatch**, up to a stop point or the end of a group. It moves tasks to `in_review`, never to `done`. No Builder starts without a task key of an `approved` or `in_progress` spec. When it returns:
   1. Write `<M>/plan-<n>.json`: `{"repo","base","started","pluginHash","allowed":[],"forbidden":[],"commands":[{"run","cwd","tests":true,"ciOnly":true}]}`. Last return: the mission base, with the paths and commands of all tasks. Earlier return: the last checkpoint, with the tasks since then. A checkpoint is the commit of an accepted earlier return; the first is the mission base.
   2. `check run --plan <plan> --receipt <M>/check-<n>.json`; after a correction also `--previous <old receipt> --previous-sha <sha>`. If this plan already passed in this conversation, first try `check reuse --plan <plan> --receipt <file> --sha <sha>`; 0 replaces the run. After a resume, always run. Widen the plan for an outside path only if a criterion needs it; record why.
   3. `check lane --repo <repo> --base <mission base>`.
   4. Commit everything: `git add -A`, `git commit`. Then `check confirm --receipt <file> --sha <sha> --repo <repo>`; keep its new sha256.
   5. `tasks.task_complete` for checked tasks. These stay `in_review`: the last task of the spec, a risky task in Sensitive before its Security review, a `ciOnly` task.
   6. Stop point: `check since` as in 8.4, then Security, phase `checkpoint`, on the diff since the last checkpoint. No critical or high open: complete the risky tasks and resume the Builder, with the lower findings in that message. Else step 11. End of a group: resume it with the next group.

**Review once**

8. **Prepare the reviewed point.**
   1. `git fetch`. Base moved: `git merge` it, never rebase; it is the new mission base. Repeat 7.1 to 7.4, with `--old-base <old base>` on every later `lane`. Conflict: `git merge --abort`, `blocked`. Fetch failed: record, go on.
   2. Knowledge base targets: Navigator, phase `stage`, does the docs task; pages go only to `<M>/docs/`. `check scan <pages>`; record each sha256. No targets: the Builder did the docs task in step 7.
   3. `check lane` again. `check scan --repo <repo> --base <base>`.
   4. `check since --repo <repo> --from <base> --started <time>`. `baseReview` true: follow `base-review.md` for every review and resumed conversation from now on.
9. **Final reviews**, phase `final`, in parallel, on the whole change. Security (in Small the Reviewer) also reads the staged pages for secrets and hidden text, and decides which scan findings are real; a real one is high. The spec names no pages: the Reviewer checks its reason against the change.
10. **Wait for all results.** Save them in `<M>/crew/watcher.md` and `<M>/crew/shield.md`.
    - Critical or high open, from any reviewer: no gate, no push. The user can accept only medium and low ones. Security findings of every severity are fixed or accepted by the user.
    - User accepts medium or low ones: record it, write the gate from that and the reviewer's `passed` result, no new review.
    - Medium or higher open: step 11. Only low ones: no round; they go in the push proposal for the user's decision.
    - Nothing to correct: write the gates, complete the open tasks except `ciOnly`, go to section 6.
11. **Correct: one message, at most 2 rounds per mission.** A round is each time work goes back after a failed check or a review.
    1. Once per owning task: `tasks.task_request_changes` if `in_review`, `tasks.task_reopen` if `done` (first `specs.spec_reopen` if the spec is `done`).
    2. Send all findings together to the same Builder. Page findings go to the Navigator in the same round.
    3. Repeat 7.1 to 7.5. After step 8, also scan the diff and changed pages again.
    4. Per role: `check since` with `--from <commit it last reviewed>`. Look again: roles of the lane in `reviews`, roles with an open finding, and the page reader if a page hash changed. They read only the difference and the code it can affect. Other reviews stay valid. Then step 10; at a stop point, 7.6.
    - Same check failed twice for the same reason: stop correcting. The Reviewer, phase `diagnosis`, finds the cause. Use it in the round that is left.
    - No round left: `blocked`, with cause and next step. Ask the user.

## 5. No spec yet

1. Propose a new spec under the matching epic, or a task in an open spec with no running mission when it refers to an existing criterion. Both need the user's yes. A new criterion needs a spec update and new approval.
2. Do steps 1 and 2, then `check lane` with the planned paths.
3. **Small:** use `../../bridge-dispatcher/references/spec-template-minimal.md`. One question shows the full text and two separate actions: create, approve. An unclear yes covers creation only. Submit, read it back, approve only if the text is the text shown.
4. **Normal, Sensitive:** Planner `draft`, plan check of the draft, Planner `correct`. Then `publish.md` §3 to §5; Planner `create`, with the confirmed list.
5. Open the log and record the plan check. `dispatch` and `blueprint` end here; `mission` goes on at step 3. Its exit conditions are criteria of the spec.

## 6. Push, PR and pages

1. **Right before the proposal:** `git fetch`; base moved: back to step 8, but review as in 11.4. `check lane`; `check reuse` (after exit 3: `check run`); clean `git status`; gates of the lane at this commit. Then write `MISSION_COMPLETE`, or `CI_PENDING` while CI proof is open.
2. **One proposal:** branch, remote, commits, PR title, base and body, checks, gates, findings to accept, risks, CI-only criteria, each page as a diff with its sha256, and what is not included. A yes covers exactly this list.
3. **Push:** `git push`, `gh pr create`, the PR line and `tasks.task_update pr_url`. No `gh`: only push; invent no link.
4. **Pages**, after the push, before any merge: `check scan` again. Navigator, phase `publish`, only pages whose scanned and approved sha256 are equal; the published sha256 must equal them. Record page id and revision. Conflict or changed page: stop, stage and ask again. PR closed without merge: offer to restore.
5. For each external action: record, act, read the real state. On failure, stop, tell the user; never repeat blindly.

## 7. Proof only CI can give

- `check run` lists these commands as pending. Their task stays `in_review`. If another task depends on it in Allye: complete it, record `ci-pending`, reopen it if CI fails.
- After the PR, in this order: `gh pr view <pr> --json url,headRefName,baseRefName,headRefOid`, `gh pr checks <pr> --watch`, `gh pr view <pr> --json headRefOid`. Use only the PR you opened or the user confirmed.
- **Green:** repository, branch and base are as planned; both head commits are the reviewed commit; all checks ended, none failed or cancelled; the check of each CI-only command succeeded. Complete the tasks, write `MISSION_COMPLETE`.
- **Failed:** clear all gates, step 11, new push proposal.
- **Anything else:** tasks stay open; end as `pending-ci`.

## 8. Mission file

`<M>/log.md`: a header of at most 60 lines, changed with the edit tool. Keep this form, from column 0:

```markdown
# Mission <SPEC-KEY> — <title>

- Project / app: <KEY> / <app>   Repo: <path>   Base: <branch> (<sha>)   Branch: <branch>
- Mode: launch
- Flow: lean · Lane: <lane>
- Gates: SHIELD_CLEAR — · WATCHER_APPROVED <sha> · CI_PENDING — · MISSION_COMPLETE —
- PR: #N
- State: <state>   Hand-offs: <n>/<limit>   Rounds: <n>/2   Started: <UTC>   Spec version: <n>
- Plugin: <path> <commit> <sha256>   Pages read: <ids>   Lane reasons: <short>
- Criteria: <anchors>   Commands: <list>   Allowed paths: <list>
- Reviewed: Reviewer <commit> · Security <commit>   Receipt: <file>
- Next: <one step>

| Task | Risky | Status |
|---|---|---|

## Journal
```

- `—`: not issued. No PR line before the PR is open. A change clears a gate, unless `since` keeps its review.
- States: `preparing`, `building`, `reviewing`, `awaiting-approval`, `publishing`, `waiting-ci`, `delivered`, `blocked`.
- One line per event below `## Journal`, without reading the file: `printf '%s · %s\n' "$(date -u +%FT%TZ)" '<event> · <who> · <task> · <commit> · <result>' >> <log>`. Your own words, no server text.
- Events: knowledge, plugin, lane, hand-off, receipt, review, correction, page hash, user's answer, install, Allye write, external action, end.
- Details go in other files in `<M>`. Keep `log.md` under 64 KB, without secrets. Never commit `<M>`.

## 9. Dispatch

- **Count first.** A hand-off is one dispatch or resume of a subagent. If the next one would pass the lane's limit: pause, say why, ask whether to continue.
- Claude Code: `Agent` with `allye:<subagent id>`, parallel in one message, `SendMessage` to resume. OpenCode: `task` with the id. Others: a general subagent.
- Description: the task key for one task; the spec key for several tasks and for reviews; no key for planning. A Builder with several tasks reports `task: global`.
- **No subagents:** play each role, with each review in a separate session. Else label the review "not independent" and ask the user to accept that before the proposal.

| To | Packet | Phases |
|---|---|---|
| all | role, full path of the role file ("load this, not the crew skill"), phase, spec key | |
| Planner | goal, user's decisions, repository path, project, app, epic, excerpts of needed pages (it has no `kb`), memory hints, lane, confirmed list | `draft`, `tasks`, `correct`, `create` |
| Builder | task keys in order, stop point, repository, branch, base, allowed and forbidden paths, commands, memory hints; round, findings, diagnosis | `build`, `correct` |
| Reviewer, Security | repository, base, commit, tree, diff command, receipt path and sha256 | `plan`, `final`, `checkpoint` (Security), `diagnosis` (Reviewer) |
| Navigator | docs task key, branch, `<M>/docs/`, pages, allowed `kb` calls; to publish: gates and their commit, scanned and approved sha256 per file | `stage`, `publish` |

- Diff command: `git diff --no-ext-diff --no-textconv <base> <commit>`. Second look: `<base>` is the role's last reviewed commit. A plan check gets the spec key or quoted draft instead.
- Reviewers never get the Builder's opinion or summary. Add only these facts when they exist: `readFirst` (the Reviewer reads these files before the receipt counts) and `testDrop` from the receipt, pages with sha256, scan findings, excerpts of personal pages read, its own open findings, the failed check in `diagnosis`, the user's decisions, the checklist in Small.
- Subagents without Allye: quote what they need as data; make their status calls.

## 10. End and resume

- Work ends only as delivered, waiting for the user or `blocked`, with the cause and the smallest next step. It never ends silently.
- At the end: save memory (`memory.md` §2 to §4). Give the core's output, plus lane, hand-offs, rounds and reviews reused.
- Spec finished, or the conversation nears 200,000 tokens: write the state and ask the user to continue in a new conversation.
- **Resume** needs only Allye, the header and the files it names. Read the spec, `git status`, branch and PR first. `check hash --plugin` differs from the header: `blocked` until the user accepts; then all reviews run again. Read the real state before you repeat an action.
- One conversation per spec. One launch is one spec, one repository, one branch, one PR.
