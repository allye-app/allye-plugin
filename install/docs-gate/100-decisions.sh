#!/bin/bash
# ALY-46.10: Decisions pages and the Changelog entry on spec completion (BR-04, AC-12, D-94):
# proposed in the docs summary, created only after the user's yes, no duplicates on a rerun
# (kb_tree, spec key + anchor), memory holding only a hint. Asserts exact lines in their section,
# so an inverted or qualified rule fails, plus a deny-list for added contradictions.
# Runnable alone; exits 0 or 1.
set -euo pipefail
# shellcheck source=install/docs-gate/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
G="skills/bridge/references/pages.md"
N="skills/bridge/roles/navigator.md"

# pages.md: what, no duplicates, title match, folders, memory, Docs impact.
in_section "$G" '## Decisions and Changelog' <<'EOF'
- **What:** one Decisions page per `adr: yes` decision of the spec, with the sections context, decision, consequences and the source spec key, titled `<spec key> [D-NN] <decision title>`, below the project's Decisions folder; and one Changelog entry for the spec. The Navigator stages them in the docs task; the yes to the docs summary covers them.
- **No duplicates:** before proposing, list the Decisions folder with `kb_tree` and leave out every decision whose page title already starts with `<spec key> [D-NN]`. Leave out the Changelog entry when the Changelog page, read by short_id, already has the section for that spec key. `kb_search` never decides this: its index lags.
- **Title match:** read that page by short_id and check its source spec key. Another key: tell the user, never pass over it silently.
- **Folders:** a missing Decisions folder or Changelog page is proposed in the same summary, directly below the project's root in the page tree, never below any other parent. The folder is published first.
- **Memory** holds at most a short hint to the page (`kb-page:<short_id>`); the text of the decision stays on the page.
- **Docs impact:** a spec with an `adr: yes` decision whose Docs impact is `none` contradicts itself. Before the plan check, ask the user to add the `decision` impact and the final docs task (a spec change, so new approval where the flow asks for it). Without that, propose no Decisions page and report the gap at the end.
EOF
# The core sends a launch with an `adr: yes` decision to pages.md, also when no page is named.
grep -Eq '^\| `launch <spec>` \|.*`pages\.md` if the spec names pages or an `adr: yes` decision' "$ROOT/skills/bridge/SKILL.md" || fail "skills/bridge/SKILL.md: launch must read pages.md also for an adr: yes decision"

# Navigator (D-102): how Decisions and Changelog are staged and written; folder first, one section.
in_section "$N" '## Phase `stage`' <<'EOF'
| the missing folder or Changelog itself, such as Decisions | `new-<project root short_id>-<kebab title>.md` |
4. Decision pages and the Changelog only as the packet lists them; their form is in `../references/pages.md`. The file of an existing Changelog is the page you read plus exactly one new section at its end, the spec's entry. A new Changelog starts with that entry.
EOF
in_section "$N" '## Phase `publish`' <<'EOF'
   - Create with `kb_create`; every one names a `parent`. A new folder comes first: its id is the parent of its `new-new-` pages. A new folder or Changelog goes under the project root.
   - Existing Changelog: append its one new section with `kb_section`, never `kb_update`. If the file differs from the page in anything else, stop: it must be staged again.
   - Every write carries the spec key as `mission_ref`.
EOF

# Deny-list: inversions and weakenings (case-insensitive).
for f in "$G" "$N" skills/bridge/SKILL.md skills/bridge/flow.md; do
  deny "$f" '(decisions|changelog)[^.;]*(created|appended|published|written)[^.;]*before'
  deny "$f" '(decisions|changelog)[^.;]*without[^.;]*(confirm|yes|approval)'
  deny "$f" '(dedupe|deduplicat|skip)[^.;]*`kb_search`|`kb_search`[^.;]*(to|for) (dedupe|deduplicat|match)'
  deny "$f" 'memory[^.;]*(decision text|context, decision|consequences)'
  deny "$f" 'changelog[^.;]*(without|no) (a )?(dedupe|check)|(always|each rerun)[^.;]*(append|add)[^.;]*changelog'
  deny "$f" '(may|can) (use|pick|choose|invent)[^.;]*(other|another|new) parent'
  deny "$f" 'source spec key[^.;]*(optional|may be omitted)'
  deny "$f" 'adr: yes[^.]*(is|are) consistent|(propose|create)[^.;]*decisions pages?[^.;]*without (the|a) docs task'
  deny "$f" 'mismatch[^.;]*(is|are) (silently )?skipped|mismatch[^.;]*skip (it|the)'
  deny "$f" '(use|with|through|call) `kb_update`[^.;]*changelog|changelog[^.;]*(may|can) (use|be written with) `kb_update`'
  deny "$f" 'changelog[^.;]*(more than one|several|any number of) (appended )?sections?'
  deny "$f" 'folder[^.;]*(published|created) (last|after the pages)'
  deny "$f" '(save|store|keep|write)[^.]*decision text[^.]*memory|memory[^.]*(stores?|holds?|keeps?) the (decision text|text of the decision)'
done

finish
