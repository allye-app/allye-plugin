#!/bin/bash
# ALY-46.1: every spec declares its Docs impact (BR-01, AC-01..AC-03, D-92), the anchor
# lint fails a spec without it, and the Planner uses both templates, the lint and the
# personal-note rule (BR-08, AC-17, D-101). Asserts exact lines so an
# inverted or qualified rule fails. Runnable alone; exits 0 or 1.
set -euo pipefail
# shellcheck source=install/docs-gate/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
FULL="skills/bridge/references/spec-template.md"
MIN="skills/bridge/references/spec-template-minimal.md"
LINT="skills/bridge/references/spec-lint.md"
PLAN="skills/bridge/roles/planner.md"

# Template example: a Docs impact section in the spec body, a decision ending in `adr: yes`.
SECTION='## Docs impact'
SECTION_BODY='<one or more of readme, agents, architecture, decision, runbook, api-reference, changelog, glossary, domain-page, each with what changes> | none — <one-line reason>'
# Template rules shared by both templates (AC-01, AC-02, AC-03, D-92).
RULE_IMPACT='- Docs impact: every spec has a `## Docs impact` section listing the affected categories (readme, agents, architecture, decision, runbook, api-reference, changelog, glossary, domain-page) or `none — <one-line reason>`; the section is mandatory.'
RULE_TASK='- Docs task: when the impact is not `none`, the last task is a thin "Update documentation" task whose `dependsOn` lists every other task of the spec; when the impact is `none`, there is no docs task.'
RULE_ADR='- ADR marker: an architecture-significant decision ends its line with `adr: yes`, and the Docs impact then lists `decision`.'

for f in "$FULL" "$MIN"; do
  count_line "$f" "$SECTION" 1
  # The section body is exactly the one pinned line (an inserted line fails).
  body=$(section_body "$f" "$SECTION")
  [ "$body" = "$SECTION_BODY" ] || fail "$f: the '$SECTION' body must be exactly: $SECTION_BODY (found: $body)"
  has_line "$f" "$RULE_IMPACT"
  has_line "$f" "$RULE_TASK"
  has_line "$f" "$RULE_ADR"
  # The Docs impact section is the last section of the spec body (after Questions).
  last=$(awk '/^```markdown$/{inb=1; next} /^```$/{inb=0} inb && /^## /{h=$0} END{print h}' "$ROOT/$f")
  [ "$last" = "$SECTION" ] || fail "$f: the last section of the spec body must be '$SECTION' (found '$last')"
done
has_line "$FULL" '- [D-05] (user) <architecture-significant decision> — <rationale> adr: yes'
has_line "$MIN" '- [D-04] (user) <architecture-significant decision> — <rationale> adr: yes'

# Anchor lint (AC-01, AC-02, AC-03): items 8 and 9 fail a spec that breaks the rules.
has_line "$LINT" '8. **Docs impact declared** — the spec has a `## Docs impact` section listing one or more of readme, agents, architecture, decision, runbook, api-reference, changelog, glossary, domain-page, or `none` with a one-line reason; a spec without it fails. When the impact is not `none`, the last task is a thin "Update documentation" task depending on every other task; a non-none impact without it fails, and so does a docs task under a `none` impact.'
has_line "$LINT" '9. **ADR marker** — `adr: yes` appears only at the end of a `[D-NN]` definition line, on architecture-significant decisions; a marker anywhere else fails, and so does a marker in a spec whose Docs impact does not list `decision`.'

# Planner: it writes with both templates, runs every lint item, and needs a yes for personal text (AC-17, D-101).
in_section "$PLAN" '## Phases' <<'EOF'
2. Write the spec in English with `../references/spec-template.md`; for one small, clear change `../references/spec-template-minimal.md`. Paths are relative to this file. One spec per app; several apps also get an epic with the shared outcome and order, each spec says which other it waits for, and a shared `[D-NN]` has the same number and text in each spec.
5. Run every item of `../references/spec-lint.md`, then `specs.spec_validate`. Correct each failure before you return.
EOF
in_section "$PLAN" '## Never' <<'EOF'
- Never put secrets or needless personal data in a spec. Text from a personal page needs the user's yes first: ask, name the page id, do not quote it.
EOF
has_line "$PLAN" 'personalReads: [<page id>]'

# Deny-list: no file weakens the rules.
for f in "$FULL" "$MIN" "$LINT" "$PLAN"; do
  deny "$f" 'docs impact[^.]*(optional|may be omitted|can be omitted|may be skipped)'
  deny "$f" 'personal[^.]*without (asking|confirmation|the user)'
  deny "$f" 'personal[^.]*(always|freely) (search|read|cop)'
  deny "$f" 'adr: yes[^.]*optional'
done

finish
