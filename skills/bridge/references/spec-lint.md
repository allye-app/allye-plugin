# Spec anchor lint

The single checklist for every spec and its tasks. The Planner runs it before returning a draft; the Coordinator runs it on a spec it wrote itself, and always again right before the first Allye write, where it must pass for **all** specs of the confirmed list (`publish.md` §4). The checklist is offline: it reads only the drafted content.

An **anchor definition** is a list item or heading whose text starts with `[KIND-NN]` (e.g. `- [D-01] …`, `### [AC-02] …`). Any other occurrence is an **inline reference** ("see [D-01]") and always allowed. The server rejects a second definition of one id (`SPEC_DUPLICATE_ANCHOR`).

## Checklist

Run every item per spec; report each failure with the spec, the anchor or task and the line.

1. **Unique definitions** — each anchor id is defined exactly once in the spec. A shared contract `[D-NN]` defined under Contracts is never defined again under Decisions; elsewhere it appears only inline.
2. **Well-formed ids** — every definition matches `[BR-NN]`, `[AC-NN]`, `[D-NN]`, `[NFR-NN]` or `[Q-NN]` with two or more digits (`[AC-01]`, not `[AC-1]`, `[ac-01]` or `[AC 01]`).
3. **Open items listed** — list every open `[Q-NN]` (no `(resolved)` marker) and every `[NEEDS CLARIFICATION]` in the output; each one blocks `specs.spec_submit`, so the spec stays `draft`.
4. **Task refs resolve** — every entry in a task's `refs` names an anchor defined in that task's own spec.
5. **AC coverage** — every `[AC-NN]` is referenced by at least one task's `refs`.
6. **Task notes size** — every task's `notes` is at most 2000 characters.
7. **Shared contracts match** — a `[D-NN]` shared across specs (several apps) has the same number and identical text in every spec that shares it.
8. **Docs impact declared** — the spec has a `## Docs impact` section listing one or more of readme, agents, architecture, decision, runbook, api-reference, changelog, glossary, domain-page, or `none` with a one-line reason; a spec without it fails. When the impact is not `none`, the last task is a thin "Update documentation" task depending on every other task; a non-none impact without it fails, and so does a docs task under a `none` impact.
9. **ADR marker** — `adr: yes` appears only at the end of a `[D-NN]` definition line, on architecture-significant decisions; a marker anywhere else fails, and so does a marker in a spec whose Docs impact does not list `decision`.
10. **Order and tracks** — every real order between tasks is a `dependsOn`, never only a note or prose. `files` lists each path one by one. A task that uses what another makes depends on it, and a task that must run alone (`../roles/planner.md`, step 4) starts its `notes` with `Runs alone: <reason>` and is in `risky`. The line `Plan: tracks` right under the title stands only when all of this holds. A Small spec needs no such line: it always has one Engineer. A spec without the line is valid and is built by one Engineer. The Planner corrects a failure before it returns; in phase `tasks` it reports a missing line in `risks`. The Reviewer reports a failure as a finding of phase `plan`.

## Server check

`specs.spec_validate` also runs per spec (`project`, content, `apps`, `epic` only when it already exists, tasks). It sees one spec at a time, so item 7 stays offline. Rejected as an unknown or unsupported action (by the server or the harness): this checklist alone decides, and the fallback is recorded (`publish.md` §4).

## Outcome

- An item fails or a report has `valid: false`: correct it before returning; before publishing, write nothing. Never publish a subset of the specs to work around a failing one.
- Warnings and `submit_ready: false` never block: show them in the closing confirmation; that spec stays `draft`.
- Any other `spec_validate` error (403, 404, transport, other validation) is a failed read, not a fallback: the server check does not count as passed. In a draft, report it; before publishing, write nothing and stop.
