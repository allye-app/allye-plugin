# Minimal spec template

For a known, bounded change in one app. Same anchors as the full template (`[BR]`, `[AC]`, `[D]`, `[NFR]`, `[Q]`, numbered from `01`), so the server can track coverage and block submission on open questions. Every anchor id is **defined exactly once per spec**; everywhere else it is referenced inline ("see [D-01]"), never at the start of a list item or heading (`SPEC_DUPLICATE_ANCHOR`). A contract decision lives in Decisions only. Drop an optional section only when it truly does not apply.

```markdown
# <Outcome-oriented title>

## Goal
<Problem, actor and end state in two or three sentences.>

## Current context
- <confirmed current behavior — source: path:line>
- <observed limitation>

## Contract
- Trigger / input: <what starts it>
- Behavior / output: <what the caller observes>
- Errors and recovery: <failure cases and what happens>
- Compatibility: <what existing callers keep seeing>

## Rules
- [BR-01] <rule>

## Acceptance criteria
- [AC-01] WHEN <trigger> THE SYSTEM SHALL <observable response>
- [AC-02] Given <state> When <action> Then <outcome>

## Flow                      (optional)
<compact steps or a small Mermaid diagram when it helps>

## Observability             (optional)
<signals tied to the failure modes>

## UX                        (optional, UI only)
<flow, states, accessibility, existing components to reuse>

## Out of scope
- <real exclusion>

## Decisions
- [D-01] (user) <decided by the user> — <rationale>
- [D-02] (source: <path>) <confirmed by evidence>
- [D-03] (proposed) <recommendation, not yet confirmed> — <rationale>
- [D-04] (user) <architecture-significant decision> — <rationale> adr: yes

## Non-functional requirements   (optional)
- [NFR-01] <measurable constraint>

## Questions
- [Q-01] (resolved) <question> → <answer>
- [Q-02] <open blocker — owner and impact>     ← blocks spec_submit

## Docs impact
<one or more of readme, agents, architecture, decision, runbook, api-reference, changelog, glossary, domain-page, each with what changes> | none — <one-line reason>
```

## Rules

- The anchor lint (`spec-lint.md`) passes before the spec is returned and again before it is published.
- English throughout; every `[BR-NN]` covered by an `[AC-NN]`; no secrets or unnecessary personal data.
- Data migration, a cross-app contract or a security model needs the full template (`spec-template.md`) and the Planner.
- Docs impact: every spec has a `## Docs impact` section listing the affected categories (readme, agents, architecture, decision, runbook, api-reference, changelog, glossary, domain-page) or `none — <one-line reason>`; the section is mandatory.
- Docs task: when the impact is not `none`, the last task is a thin "Update documentation" task whose `dependsOn` lists every other task of the spec; when the impact is `none`, there is no docs task.
- ADR marker: an architecture-significant decision ends its line with `adr: yes`, and the Docs impact then lists `decision`.
