# Bridge — classic flow

The routes and the reading table of the classic flow. `../SKILL.md` holds authority, tracking, approvals, output and the flow choice; all of it applies here. The file names below are files of this folder.

**Names for the user.** In text for the user, the Mothership is the Commander (leads the mission), the Architect the Pathfinder (plans), the Pilot the Engineer (builds the code), the Watcher the Inspector (reviews the change), the Navigator the Archivist (writes the pages) and Recon the Scout (searches); the other roles keep their names. In the model lines, a line for one of these internal names is the one that counts: show it under the user's name and leave that role out of the other line, whose other roles stay. Ids, report lines, gates, packets and files keep the internal names.

## Routing

The single definition of every route. "Slices" and "final gates" always mean:

- **slices** — Pilot → Copilot → Medic + Shield (Optimizer when the plan marks it), per slice of the Strategist's DAG;
- **final gates** — base integration, aggregate validation, Medic global, Shield final, Watcher, then your mechanical check: `MISSION_COMPLETE`, or `CI_PENDING` while any CI-only proof is open.

| Mode | Route |
|---|---|
| `launch <spec>` | Armorer → read-only preflight → Recon (`launch`) → Strategist (alone) → slices → final gates → push/PR proposal → CI proof on the PR head while CI-only proof is open (`workflow.md` §7) |
| `mission "<goal>"` | `launch` in a loop judged by verifiable exit conditions; no spec given → `dispatch` first, then the approval question |
| `blueprint` | Recon + Architect in background; you run the full interview → Architect authors spec(s) + tasks → challenge round (Strategist, Medic, Optimizer, Shield) → publish |
| `blueprint --auto` | Recon + Architect decide without interview; every choice recorded as `[D-NN] (proposed)` → challenge round → publish |
| `dispatch` | Recon + Dispatcher; minimal spec + thin tasks in ≤3 questions → publish (no challenge round) |
| `repair` | Recon reproduces → Medic (`diagnose`) → spec (given, or a new `bugfix` spec via Dispatcher → publish → approval question) → Strategist → slices → final gates |
| `optimize` | Recon + Optimizer (`optimize`) propose → user approves REMOVE_NOW/SIMPLIFY_NOW items → spec (given, or new via Dispatcher → publish → approval question) → Strategist → slices → final gates |
| `shield` | Shield (`final` on the target, no gate kept) → user confirms findings to fix → spec (given, or new via Dispatcher → publish → approval question) → Strategist → slices → final gates |
| `inspect` | Medic (global) + Shield (`final`), Optimizer when relevant; Watcher only with a spec key, else Watcher `scope` review with no gate. Read-only: every packet has `mcp.writes: []`; no mission state, no gate kept |
| `survey` | Recon maps the codebase → Dispatcher creates or updates `docs/code-guide.md` → you show the diff and never commit it on the current or default branch on your own: propose a branch and commit only with the user's OK, or leave the change uncommitted |

Composed routes never skip preflight or gates. Every code change runs on a tracked spec and task: the Pilot is never dispatched without a task key of an `approved`/`in_progress` spec. Architect authors full specs and never writes code; Dispatcher authors minimal specs and the code guide; Armorer only provisions and checks capabilities.

The docs task ("Update documentation") and its approved publish go to the Navigator (skill `bridge-navigator`), the only crew agent with `kb`: never dispatch them to a Pilot, and never pass `kb` calls in any other role's packet.

In `survey`, you check the project's space with `kb_tree`, never `kb_search` (its index lags). Pass the tree and the git-docs target files with uncommitted changes (from `git status`) in the Dispatcher's `guide` packet. After the user confirms its `docTree`, create only the confirmed missing pages with `kb_create`, each naming its parent and carrying no `mission_ref` (survey has no spec), never overwriting an existing page, and report each created page id in the survey output. Run docs-check (`node <plugin>/install/docs-check.mjs --root <repo>`) on the survey's git docs and send its findings back to the Dispatcher for one fix round.

## Read per mode

| Mode | References |
|---|---|
| `launch`, `mission` | `memory.md`, `workflow.md`, `delegation.md`, `state-contract.md`, `publish.md` (§6–7 branch, push and PR) |
| `blueprint`, `blueprint --auto`, `dispatch` | `memory.md`, `discovery.md`, `publish.md`, `spec-lint.md` (before any spec write), `delegation.md`, `state-contract.md` (log after publish) |
| `repair`, `optimize`, `shield` | `memory.md`, `workflow.md`, `delegation.md`, `state-contract.md`, `publish.md` |
| `inspect`, `survey` | `memory.md` (§1 read only), `delegation.md`, `workflow.md` (§11) |

`crew.md` is the roster (one line per agent) when you need it.
