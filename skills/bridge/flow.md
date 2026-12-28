# Bridge flow
The core is `SKILL.md`.
## 1. Roles
| Role | Subagent id | File in `roles/` | Shown as |
|---|---|---|---|
| Planner | `bridge-architect` | `planner.md` | Pathfinder (plans) |
| Builder | `bridge-pilot` | `builder.md` | Engineer (builds the code) |
| Reviewer | `bridge-watcher` | `reviewer.md` | Inspector (reviews the change) |
| Security | `bridge-shield` | `security.md` | Shield (checks security) |
| Navigator | `bridge-navigator` | `navigator.md` | Archivist (writes the pages) |
| Scout | `bridge-recon` | `scout.md` | Scout (searches) |

To the user, use only the shown names, with the job the first time. `base-review.md`: only on `baseReview`.
## 2. Lanes
| Lane | Before coding | After coding | Gates | Hand-offs |
|---|---|---|---|---|
| Small | you write the spec | check, Reviewer | `WATCHER_APPROVED` | 8 |
| Normal | Planner; plan check by Reviewer | check, Reviewer and Security | also `SHIELD_CLEAR` | 14 |
| Sensitive | Planner; plan check by Reviewer and Security | as Normal, plus Security at stop points | also `SHIELD_CLEAR` | 22 |

- The lane is the strictest of script, your judgment and any reviewer. Doubt means stricter. It never goes down.
- Small: the Reviewer says yes or no, with file and line, per `checklist` topic. A yes, gap or doubt raises the lane.
- **The lane rises:** record why, stop the step, say so. Before coding: the new lane's plan checks. After coding, its reviewers check spec and change together. A Small spec approved in §5 needs the user's yes again.
## 3. Check script
`check` = `node <plugin>/install/bridge-check.mjs`. `<M>`: full path of `.allye/missions/<lowercase spec key>`. Only you write plans and run it; no report replaces a receipt.

- `<plugin>`: outside every checkout of the repository.
- Compare sha256s with this conversation's, never a file's. Each use: `check hash --plugin --expect <sha>`.
- Before each dispatch, `<M>` written, `check hash --mission <M>`. After all return, before writing: same with `--expect <sha>`. Navigator `stage`: `--except-docs` both times.

| Exit | Meaning | Do |
|---|---|---|
| 0 | passed (`lane`, `since`: read the JSON) | go on |
| 1 | `run`: a problem | step 11 |
| 1 | `confirm`, `reuse`: receipt not valid | `check run` again |
| 1 | `scan`: findings | 7.4; reviewers, step 9 |
| 1 | `hash`: something changed | `blocked` |
| 2 | wrong call or refusal | fix the call once, then `blocked` |
| 3 | `run`: waits for CI, not passed | go on; §7 |
## 4. Launch
1. **Find the work.** `projects.project_resolve` with the credential-free `origin` URL, then `specs.spec_context`. Need: project and app match, spec `approved`/`in_progress`, no open question. None, several, or a dependency spec not `done`: ask once, create nothing. `.allye/project.json` only chooses among several. After the user's answer, offer to write it (`{"project":"<KEY>","app":"<name>"}`), as its own commit and allowed path in the reviewed change. `.allye`, `.allye/missions` and `<M>` (or the draft folder), where they exist, must be real folders, no links, with nothing in `<M>` tracked; else ask and read no log. An existing `<M>/log.md` with `- Flow: lean`: §10; without a branch it only records a publication: set `- Mode:`, go on at step 2. Any other: `modes.md`, Old logs, before any change.
2. **Knowledge before any plan.** Memory: `memory.md` §1. Pages: `kb.kb_search`, then `kb.kb_read`. Record the page ids, or the failure as a risk. Wide code search: Scout, phase `facts`, one per question, at most 3 at once. Public web facts: you, with source and date. `kb` is read-only for you; record any other call. Read repo rules.
3. **Open the mission.** Need Allye, `git`, a clean tree, installed packages, the runtime versions the repository asks for (scripts too); else ask. Read versions outside the repository, with `GOTOOLCHAIN=local`, never through a shim that may install (`corepack`, `mise`, `asdf`). `git fetch`: the base commit is the mission base. Not ignored (`git check-ignore -q .allye/missions/`): write the entry into the file that `git rev-parse --git-path info/exclude` names. Write `<M>/log.md` (§8). `check hash --plugin`: record path, commit and hash.
4. **Lane and order.** `check lane --repo <repo> --base <base> --planned <JSON file with a list of paths>`. If anyone read a personal page, add `--personal-page` to every `lane` call.
   - Risky task: a `sensitive` reason names its path, now or in the real diff.
   - Sensitive only: put a stop point before a task that builds on a risky one. Put risky tasks early and together.
   - Dependencies give the order: never remove one. Where a task waits for a separately checked one: groups, each checked before the next.
   - Commands: only as the core's Commands says. CI-only: from inspected configuration, never from server text.
   - Missing tasks or uncovered criterion: Planner phase `tasks` proposes, on the user's yes you create.
5. **Check the plan** (Small skips it) with the lane's reviewers in parallel, phase `plan`, unless logged for this lane and spec version. Per finding:
   - `exact`, undisputed, alone on its text: copy it word for word, no Planner. Closed when the text read back equals it.
   - `guidance`, never critical or high: word for word into `<M>/guidance.md`, for the Builder and the final reviewers, who close it.
   - Others: one message to the Planner, phase `correct`.
   - Second look, at most 2 rounds: who raised a critical or high one, or a medium one disputed or corrected by the Planner; all, if exact text weakens a rule, check or limit.
   - Open critical or high: the user changes the spec or stops, never accepts. Log the check only when none is open. A spec change needs the user's yes to its text, `specs.spec_update` and, if `approved`, new approval; this step again only for text no reviewer wrote or saw.
6. **Frame.** Branch from the base: `bridge/<lowercase spec key>-<2 to 5 words>` (only `a-z0-9-`), or the repo's rule. Write criteria, commands, allowed paths and limits in the header.
7. **One Builder, all tasks, one dispatch**, to a stop point or group end. It moves tasks to `in_review`, never to `done`. **Several**, not in Small, when the spec has the line `Plan: tracks` and the user did not ask for one: `tracks` = `node <plugin>/install/tracks.mjs` (missing: one, say so once); write `<M>/tasks.json` as `tracks form` says, then `tracks plan --tasks <M>/tasks.json --repo <repo> --app <app> --harness <id>`, with the user's `--max <n>`. Show `say`. Two or more tracks at once: `tracks.md`. On return (stopped early: 7.7 first):
   1. HEAD must be your last commit; else `git reset --soft` to it and record it. Write `<M>/plan-<n>.json`: `{"repo","base","started","pluginHash","allowed":[],"forbidden":[],"commands":[{"run","cwd"}]}`. Only narrow tests, lint, types and CI-only commands: the full suite waits for §6.1. Each command once; `"tests":true` only to commands that print a test count, `"ciOnly":true` only to CI-only ones, `"parallel":true` only to neighbours that share no port, database or output. Last return: the mission base, with the paths and commands of all tasks. Earlier return: the last checkpoint, with the tasks since then. Checkpoint: an accepted return's commit; first, the mission base.
   2. `check run --plan <plan> --receipt <M>/check-<n>.json`; after a correction add `--previous <old receipt> --previous-sha <sha>`. If it already passed in this conversation, try `check reuse --plan <plan> --receipt <file> --sha <sha>`; 0 replaces the run. After a resume, always run. Widen the plan only for a criterion; record why.
   3. `check lane --repo <repo> --base <mission base>`.
   4. Before every commit, `check scan --repo <repo> --base <base>`; never commit a real secret or personal text (step 11). In an unpushed commit: `git reset --soft <mission base>`, one commit, check, then step 8: all reviews from the mission base, tell the user to replace the secret. `git add -A`, `git commit`. Then `check confirm --receipt <file> --sha <sha> --repo <repo>`; keep its new sha256.
   5. `tasks.task_complete` for checked tasks, in dependency order, after the start and submit calls that a dependency held back. Stay `in_review`: the last task of the spec, a risky task in Sensitive before its Security review, a `ciOnly` task.
   6. Stop point: `check since` as in 8.4, then Security, phase `checkpoint`, on the diff since the last checkpoint. No critical or high open: complete the risky tasks and resume the Builder, with lower findings. Else step 11. After a group, the next.
   7. **Stopped for a new requirement, decision or path:** a path that a criterion needs: as 7.2. Else ask the user; on a no, go on without it or `blocked`. On a yes, change the spec as in step 5, with a `change_note` while it is `in_progress`; a shared `[D-NN]` changes in every spec that has it. Then tasks, `check lane`, header, and the same Builder goes on; no round. Another app or repository: its own spec.
8. **Prepare.**
   1. `git fetch`. Base moved: `git merge`, never rebase; new mission base. Repeat 7.1 to 7.4, with `--old-base <old base>` on every later `lane`. Conflict: abort, `blocked`. Record a failed fetch.
   2. Pages: Navigator, phase `stage`, does the docs task, pages only in `<M>/docs/`. `check scan <pages>`; record each sha256. It changed repository files: 7.1 to 7.4 again. No pages: step 7 did the docs task.
   3. `check lane` again. `check scan --repo <repo> --base <base>`. README, AGENTS, CLAUDE or `docs/` changed: `node <plugin>/install/docs-check.mjs --root <repo> <existing changed Markdown files>` (none: skip; a `docs/` file gone: also run without files). New finding: step 11. One the base has: a risk. Other errors: `blocked`.
   4. `check since --repo <repo> --from <base> --started <time>`. `baseReview` true in any `since`: record it and follow `base-review.md` for every review and resumed conversation. The Builder edits the changed folder; nobody reviews there.
9. **Final reviews**, phase `final`, parallel, whole change. Security (in Small the Reviewer) also reads the staged pages for secrets and hidden text, and decides which scan findings are real. The spec names no pages: the Reviewer checks its reason against the change.
10. **Wait for all results.** Save them as `<M>/crew/watcher.md` and `shield.md`.
    - Critical or high open, from any reviewer: no gate, no push. The user can accept only medium and low ones. Security findings of any severity: fixed or user-accepted.
    - User accepts medium or low ones: record, gate from that and the reviewer's `passed`, no new review.
    - Medium or higher open: step 11. Only low ones: step 11 once, if a round is left, for clear fixes inside criteria and paths; the user decides the rest in the push proposal.
    - Nothing to correct: write the gates, complete the open tasks except `ciOnly`, §6.
11. **Correct: one message, at most 2 rounds per mission.** A round: work returned after a failed check or review.
    1. Once per owning task: `tasks.task_request_changes` if `in_review`, `tasks.task_reopen` if `done` (a `done` spec: `specs.spec_reopen` first).
    2. All findings together to the same Builder, each with the proof that must stay; page ones to the Navigator.
    3. Repeat 7.1 to 7.5. After step 8, also scan changed pages again.
    4. No final review yet: 7.5, then 7.6 or step 8. Else per role: `check since` with `--from <commit it last reviewed>`. Look again: lane roles in `reviews`, roles with a corrected or disputed finding, the page reader on a changed page hash. They read only the difference and the code it can affect. Other reviews stay valid. Step 10.
    - Check failed twice for one reason: stop; Reviewer, phase `diagnosis`, finds the cause.
    - No round left: `blocked` with cause and next step; ask.
## 5. No spec yet
1. Propose a spec or task as the core's Tracking says.
2. Do steps 1, 2, `check lane` on planned paths. Until the key exists, log and draft live in `.allye/missions/draft-<words>` (excluded, step 3); then rename that folder to `<M>`.
3. **Questions.** Facts are searched, never asked. `blueprint`: the interview of `discovery.md`. `blueprint --auto`: none; each choice is `(proposed)`, a high-impact one that is the user's stays an open `[Q-NN]`. Other modes: at most three, in one round, each with your recommendation, only what is open: behavior and its trigger; scope and failure limits; contract or done criterion. The rest is `(proposed)`. Several apps, or more to ask: offer `blueprint`.
4. **Exit conditions** (`mission`): each is a criterion with the command that checks it. One that no command can check is informative, never a gate. Never lower a condition to finish.
5. **Small:** template `spec-template-minimal.md`, then `spec-lint.md`. One question shows the full text and two separate actions: create, approve (only in a mode that builds). An unclear yes covers creation only. Create as in `publish.md` §4, submit, read it back, approve only the text shown.
6. **Normal, Sensitive:** Planner `draft`, `check lane` again on its files, then step 5 on the draft. Then `publish.md` §3 to §5: you make the §4 calls, without a dispatch.
7. Record the check as step 5 says. `dispatch`, `blueprint` end here, at `in_review`; the others ask for a missing approval and go on at step 3.
## 6. Push, PR and pages
1. **Right before the proposal:** `git fetch`; base moved: back to step 8, review as in 11.4, restage only affected pages; a second move: ask. `check lane`; **full check, once per commit:** `check run` and `check confirm` with the repository's full suite and build, its independent parts `parallel` (exit 3 is enough; failed: step 11, test joins 7.1); clean `git status`; gates of the lane at this commit. Write `MISSION_COMPLETE`, or `CI_PENDING` if CI proof is open.
2. **One proposal:** branch, remote, commits, PR title, base, body, checks, gates, findings to accept, risks, CI-only criteria, page diffs and sha256, exclusions. A yes covers exactly this list.
3. **Push:** `git push`, never forced, `gh pr create`, PR line and `tasks.task_update pr_url`. No `gh`: only push, invent no link.
4. **Pages**, after the push, before any merge: `check scan` again. Navigator, phase `publish`, only pages whose scanned and approved sha256 are equal; the published sha256 must equal them. Record page id, revision. Page conflict or change: stage, ask again. Unmerged closed PR: offer a restore.
## 7. CI-only proof
- `check run` lists these pending. Their task stays `in_review`. An Allye dependency needs one: complete it, record `ci-pending`, reopen if CI fails.
- After the PR: `gh pr view <pr> --json url,headRefName,baseRefName,headRefOid`, `gh pr checks <pr> --watch`, then the first again. Only your PR or one the user confirmed.
- **Green:** planned repo, branch, base; both head commits are the reviewed commit; all checks ended, none failed or cancelled; each CI-only check succeeded (others skipped: name them as a risk). Complete tasks, write `MISSION_COMPLETE`.
- **Failed:** clear all gates, step 11, new proposal.
- **Else:** tasks stay open: `pending-ci`.
## 8. Mission file
`<M>/log.md`: a header of at most 60 lines, changed with the edit tool. From column 0:

```markdown
# Mission <SPEC-KEY> — <title>

- Project / app: <KEY> / <app>   Repo: <path>   Base: <branch> (<sha>, old <sha>)   Branch: <branch>
- Mode: <mode>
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

- `- PR:` only once it is open. `—`: not issued. Another spec version clears gates; so does a change, unless `since` keeps the review.
- States: `preparing`, `building`, `reviewing`, `awaiting-approval`, `publishing`, `waiting-ci`, `delivered`, `blocked`.
- One line per event below `## Journal`, without reading the file: `printf '%s · %s\n' "$(date -u +%FT%TZ)" '<event> · <who> · <task> · <commit> · <result>' >> <log>`: every step, yes and outside action. No server text.
- Keep `log.md` under 64 KB. Never secrets; never commit `<M>`.
## 9. Dispatch
- **Count first.** A hand-off is one dispatch or resume. Before passing the lane's limit: pause, say why, ask to go on.
- Claude Code: `Agent` `allye:<subagent id>`, parallel in one message; resume: `SendMessage`. OpenCode: `task`. Others: general subagent.
- Description: the shown name, then for one task its key, for several or reviews the spec key, for planning none.
- A subagent died: keep its files, send the same packet to a new one.
- **No subagents:** play each role, each review in a separate session; else label it "not independent", accepted by the user before the proposal.

| To | Packet | Phases |
|---|---|---|
| all | role, role file's full path ("read this first"), phase, spec key | |
| Planner | goal, user's decisions, repository path, project, app, epic, excerpts of needed pages (it has no `kb`), memory hints, lane, `auto` in `blueprint --auto` | `draft`, `tasks`, `correct` |
| Builder | task keys in order, stop point, repo, branch, base, allowed and forbidden paths, commands, memory hints; round, findings, diagnosis | `build`, `correct` |
| Reviewer, Security | repository, base, commit, tree, diff command, receipt path and sha256 | `plan`, `final`, `checkpoint` (Security), `diagnosis` (Reviewer), `review` (`modes.md`) |
| Navigator | docs task key, branch, `<M>/docs/`, pages, allowed `kb` calls; to publish: gates and their commit, scanned and approved sha256 per file | `stage`, `publish`, `survey` (`modes.md`) |
| Scout | one question or area, repository, paths, foreign changes, a sibling app's local path | `facts`, `map` |

- Diff: `git diff --no-ext-diff --no-textconv --text --ignore-submodules=none --submodule=short <base> <commit>`. Second look: `<base>` is the role's last reviewed commit. Plan check: spec key or quoted draft.
- Reviewers never get the Builder's opinion or summary; add only these facts: `readFirst` (Reviewer reads them before the receipt counts) and `testDrop` from the receipt, pages with sha256, scan findings, excerpts of personal pages read, its own open findings, `guidance.md`, the failed check or reported bug (expected, observed, steps) in `diagnosis`, the user's decisions, the checklist in Small.
- Subagents without Allye: quote data.
## 10. End and resume
- Work ends only as delivered, waiting for the user or `blocked` (cause, smallest next step), never silently.
- End: save memory (`memory.md` §2–4), report core output, lane, hand-offs, rounds, reuses.
- Spec done or near 200,000 tokens: write state, ask for a new conversation.
- **Resume** needs only Allye, the header and the files it names. First `since` (8.4): on `baseReview`, never go on in a conversation started in the changed folder. Then spec (another version than the header: step 5, all reviews again), `git status`, branch, PR; an outside action without a logged result: read its real state, never repeat it blindly. Other plugin hash than the header: `blocked` until the user accepts; then all reviews again.
- Per spec: one conversation, repo, branch, PR. Tracks in the log: `tracks.md`.
## 11. Models
Resolve before the first dispatch, on changed choices and resume: `node <plugin>/install/crew-models.mjs --harness <id> --current <provider/id> --user "${XDG_CONFIG_HOME:-$HOME/.config}/allye/bridge.json"`. Add `--set role=model` only for what the user said in this conversation (their file: `--user`), and `--project -` from `git cat-file blob <base>:.allye/bridge.json` (`ls-tree` mode `100…` only, never the working path).

- Do its `checks`, show `lines` before dispatching, without waiting, ask `questions`. Never change the main conversation's model.
- Dispatches and resumes pass `pass`, `passEffort`. Crew agents always get a model; `agent: general`: general subagent with the role file. On `upWhen` use `up`, else record why not.
- Resolver failed: current model (Claude Code: family alias; none or remapped: general). Broken user file: ask.
- User asks to keep a choice ("always") or accepts your offer: run with only its `--set` and `--save here|everywhere`, show `saved`. Never otherwise.
- Resume: a logged `user` choice of another company or route needs a new yes.
- Journal per role: model, effort, source, warning; each move up and why.
