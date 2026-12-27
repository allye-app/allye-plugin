#!/bin/bash
# ALY-326 NFR-01 / NFR-02: reading budgets of the one Bridge flow, in characters (code points).
#   - A launch reads skills/bridge/SKILL.md, flow.md, references/memory.md and
#     references/base-review.md: together at most 36,000.
#   - Each file of skills/bridge/roles/ has at most 8,500.
#   - skills/ holds only the folder `bridge` (no skill per role, no other skill).
#   - The legacy `docs` tool name (mcp__plugin_allye_allye__docs) does not come back.
# The limits are fixed: shorten a text instead of raising one. A missing file fails, so a rename
# cannot empty the check. Offline; the self-tests at the end run on made-up trees in a temp dir.
# Runnable alone; exits 0 or 1.
set -euo pipefail
# shellcheck source=install/docs-gate/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

LAUNCH_MAX=36000
ROLE_MAX=8500
LAUNCH_FILES=(SKILL.md flow.md references/memory.md references/base-review.md)
ROLE_FILES=(planner builder reviewer security navigator scout)
LEGACY_DOCS_TOOL="mcp__plugin_allye_allye__docs"

# chars <file>: its code points, whatever the locale is.
chars() { node -e 'console.log([...require("fs").readFileSync(process.argv[1], "utf8")].length)' "$1"; }

# budgets <root>: prints the launch total and one "budgets: FAIL ..." line per violation;
# returns 1 on any violation.
budgets() {
  local b="$1/skills/bridge" bad=0 total=0 f n
  for f in "${LAUNCH_FILES[@]}"; do
    [ -f "$b/$f" ] || { echo "budgets: FAIL missing skills/bridge/$f"; bad=1; continue; }
    n=$(chars "$b/$f")
    total=$((total + n))
  done
  echo "budgets: a launch reads $total characters (max $LAUNCH_MAX)"
  [ "$total" -le "$LAUNCH_MAX" ] || { echo "budgets: FAIL a launch reads $total characters (max $LAUNCH_MAX)"; bad=1; }
  for f in "${ROLE_FILES[@]}"; do
    [ -f "$b/roles/$f.md" ] || { echo "budgets: FAIL missing skills/bridge/roles/$f.md"; bad=1; }
  done
  for f in "$b"/roles/*; do
    [ -f "$f" ] || continue
    n=$(chars "$f")
    [ "$n" -le "$ROLE_MAX" ] || { echo "budgets: FAIL skills/bridge/roles/$(basename "$f") has $n characters (max $ROLE_MAX)"; bad=1; }
  done
  while IFS= read -r f; do
    [ "$f" = bridge ] || { echo "budgets: FAIL skills/ holds more than bridge: $f"; bad=1; }
  done < <(ls -A "$1/skills")
  if grep -rFq -- "$LEGACY_DOCS_TOOL" "$1/skills"; then echo "budgets: FAIL legacy tool name $LEGACY_DOCS_TOOL"; bad=1; fi
  return "$bad"
}

# 1. The real tree.
out=$(budgets "$ROOT") || fail "budgets failed on the tree:
$out"
echo "$out" | head -1

# 2. Self-tests.
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
# text <file> <n>: a file of n characters, each of more than one byte.
text() { mkdir -p "$(dirname "$1")"; node -e 'require("fs").writeFileSync(process.argv[1], "é".repeat(Number(process.argv[2])))' "$1" "$2"; }
# tree <root>: exactly at every limit.
tree() {
  local f
  for f in "${LAUNCH_FILES[@]}"; do text "$1/skills/bridge/$f" $((LAUNCH_MAX / 4)); done
  for f in "${ROLE_FILES[@]}"; do text "$1/skills/bridge/roles/$f.md" "$ROLE_MAX"; done
}
tree "$TMP/ok"
out=$(budgets "$TMP/ok") || fail "self-test (at the limits): expected success, got: $out"
# broken <label> <want line> <command...>: a copy of the good tree, damaged by the command (run
# inside it), fails with exactly that line.
broken() {
  local label="$1" want="$2" got
  shift 2
  rm -rf "$TMP/bad" && cp -R "$TMP/ok" "$TMP/bad"
  (cd "$TMP/bad/skills" && "$@")
  if got=$(budgets "$TMP/bad"); then fail "self-test ($label): expected a failure"; fi
  [ "$(grep '^budgets: FAIL' <<<"$got")" = "budgets: FAIL $want" ] || fail "self-test ($label): got: $got"
}
broken "launch +1" "a launch reads 36001 characters (max 36000)" text bridge/flow.md $((LAUNCH_MAX / 4 + 1))
broken "role +1" "skills/bridge/roles/scout.md has 8501 characters (max 8500)" text bridge/roles/scout.md $((ROLE_MAX + 1))
broken "new role file" "skills/bridge/roles/extra.md has 8501 characters (max 8500)" text bridge/roles/extra.md $((ROLE_MAX + 1))
broken "no launch file" "missing skills/bridge/references/memory.md" rm bridge/references/memory.md
broken "no role file" "missing skills/bridge/roles/scout.md" rm bridge/roles/scout.md
broken "a skill per role" "skills/ holds more than bridge: bridge-extra" mkdir bridge-extra
broken "another skill" "skills/ holds more than bridge: other" mkdir other
broken "legacy tool" "legacy tool name $LEGACY_DOCS_TOOL" bash -c "echo $LEGACY_DOCS_TOOL >bridge/notes.md"

finish
