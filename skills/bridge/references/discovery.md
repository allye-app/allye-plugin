# Discovery interview

How `blueprint` learns the intent of the user. `blueprint --auto` asks nothing and keeps the same records. The other modes that write a spec follow the three-question rule in `../flow.md` §5.

## No mode named

Plain words choose the mode, in every harness:

- A new feature starts `blueprint`: the full interview.
- A small and clear change takes `dispatch`: at most three questions, and say that you chose the short way. Small and clear means the Small lane of `../flow.md` §2, judged on what the user said. Doubt means the full interview.
- The user can ask for the other one in plain words. A mode that the user names keeps its own questions.
- `blueprint` ends at `in_review`; go on to approval and build only as the core says.

## Who does what

- **You, the Coordinator, ask**, in the main conversation. Subagents cannot talk to the user.
- **Memories and pages first** (`memory.md` §1, flow step 2): `memory_search` before any dispatch, the relevant Memory hints in the packets.
- **Scouts answer facts in the background** during the interview, phase `facts`: one per independent question, at most 3 in parallel, one after the other without subagents. They use code, docs, logs and related specs and tasks. Several apps: pass the local path of each sibling clone, so that the Scout checks the contract; an app without a clone is reported as a gap.
- **A related spec** has the status that `specs.spec_get` gives now. `done` says nothing about the code: look for it in the base branch. Not there: say so and plan as if it did not exist.
- **Facts are researched, never asked.** Code, server, docs, logs or telemetry can answer it: find it. A fact still open is a prerequisite: ask the independent questions now, hold the dependent ones.
- **Decisions belong to the user.** Give alternatives, effects and a recommendation, and wait: never assume a choice.

## The decision tree

Each decision unlocks the ones that depend on it. The **frontier** is every decision whose prerequisites are resolved: what can be asked now without guessing.

1. Compute the frontier.
2. Ask the **whole frontier** in one round, numbered, each with your recommendation; where there is a real choice, **A — minimal** and **B — complete** with trade-offs, grounded in evidence.
3. Wait for the answers.
4. Fold them in. A question that depends on one still open in this round belongs to a later round.
5. Repeat until the frontier is empty, no relevant decision is silently assumed, and the user confirms that you share the same understanding.

## Asking format

Use the harness's own question tool first. Claude Code `AskUserQuestion`:
- at most 4 questions per call: split a larger round into batches with continuous numbers;
- 2–4 options per question; the recommended one first, its label ends with `(Recommended)`;
- trade-offs in the descriptions, short labels; "Other" is built in: do not add it.

No such tool: numbered markdown, one block per question:

```markdown
❓ **Q1 — <short title>**

<context, options and their effects>

💡 **My recommendation:** <answer and why>

---
```

## Several apps

Settle in the same interview: which apps, the contract between them (API shape, events, shared types) and which side goes first. One spec per app under one epic. The contract is one decision with the same `[D-NN]` number and text in every spec that shares it; no app-specific decision takes a shared number.

## Recording the outcome

Keep a running ledger that becomes the spec's anchors:

- a decision with its origin → `[D-NN] (user) <decision> — <rationale>` (decided or accepted by the user), `(source: <path or doc>)` (shown by evidence), `(proposed)` (recommended, not confirmed);
- an answered question → `[Q-NN] (resolved) <question> → <answer>`; an open one → `[Q-NN] <question>`, which blocks `spec_submit`;
- rules → `[BR-NN]`; criteria → `[AC-NN]` (EARS or Given/When/Then); quality limits → `[NFR-NN]`.

`blueprint --auto`: take the recommended option at each branch and record it as `[D-NN] (proposed) … — <rationale>`. A decision with high impact that is genuinely the user's (product, cost, data that cannot be restored) stays an open `[Q-NN]`, never a guess.

## Draft, check, close

1. Frontier empty: the Planner, phase `draft`, writes the proposal from the ledger: full template, one spec per app, thin tasks. Gaps it still finds come back as one numbered round.
2. The lane's reviewers check the draft (flow step 5; `blueprint` is always at least Normal). A critical or high finding still open after its rounds becomes an open `[Q-NN]`, so the spec stays `draft`; medium and low ones are worked in or listed, never dropped silently.
3. `publish.md` §1 to §5: one summary (problem, chosen design, ledger, epic, specs in order with their full text or an attached file, tasks, check result, exactly what will be created) and one confirmation. Without a yes, create nothing.
