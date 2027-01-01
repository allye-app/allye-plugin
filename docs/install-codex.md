# Allye — Codex CLI installation guide

You are an AI agent helping the user install Allye for OpenAI Codex CLI: the Allye MCP server, the Bridge skill and the Allye bootstrap in `AGENTS.md`. Preserve unrelated MCP servers, credentials, skills and instructions.

## Step 0: Resolve the version

Allye installs one release: the version the user named, else the latest release of `devshire-inc/allye-plugin`. Run this before any change. Steps 0, 2 and 3 run in one shell session: they share `VERSION`, `ALLYE_TMP` and `TS`, and each later block stops at once when `VERSION` is unset or malformed. Set `RAW` only after checking the user's text as a whole (every line, not the first) against `^v?[0-9]+\.[0-9]+\.[0-9]+$`; otherwise leave it empty.

```bash
# never place user text in the script unless it already matched ^v?[0-9]+\.[0-9]+\.[0-9]+$; write only the matched digits and dots (never the original text, never a value containing a quote)
RAW=''   # set to the version only if you checked the user's text as a whole against ^v?[0-9]+\.[0-9]+\.[0-9]+$ (digits, dots, optional leading v); otherwise leave empty
[ -n "$RAW" ] || RAW=$(curl --proto '=https' --proto-redir '=https' --tlsv1.2 -fsSL https://api.github.com/repos/devshire-inc/allye-plugin/releases/latest | jq -r '.tag_name // empty')
RAW="${RAW#v}"
if ! [[ "$RAW" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then echo "No valid release version: $RAW" >&2; return 1 2>/dev/null || exit 1; fi
VERSION="$RAW"
echo "Installing Allye $VERSION"
```

Tell the user the version. If no valid version resolves, stop here: nothing has changed.

## Step 1: Configure the MCP server

First look whether an entry named `allye` is there. `codex mcp add` replaces an entry of that name without asking, and the plain output of `codex mcp get` can hold keys, so run this block, which shows only the host and the names of settings:

```bash
if ENTRY=$(codex mcp get allye --json 2>/dev/null); then
  { printf '%s' "$ENTRY" | jq -r '(.transport.url? // "") as $u
    | (if $u == "https://mcp.allye.app/mcp" then "address: right" elif $u == "" then "address: none, it starts a program or cannot be read"
       elif ($u | test("\\Ahttps?://[A-Za-z0-9.-]+(:[0-9]+)?([/?#]|\\z)")) and ($u | test("[@\\\\[:cntrl:]]") | not) then "address: another one, host " + ($u | capture("\\Ahttps?://(?<h>[A-Za-z0-9.-]+)").h)
       else "address: another one, in an unusual form" end),
      (.transport | to_entries[] | select(.value != null and (.key | test("\\A(http_headers|env_http_headers|bearer_token_env_var)\\z"))) | "setting: " + .key)' 2>/dev/null || echo "address: cannot be read"
    awk 'function show(k) { print "setting: " (k ~ /^(http_headers|env_http_headers|bearer_token_env_var|oauth|oauth_resource|scopes|enabled|enabled_tools|disabled_tools|startup_timeout_sec|tool_timeout_sec|tools)$/ ? k : "one more") }
      /^[ \t]*\[[^][]+\][ \t\r]*(#.*)?$/ { t = $0; gsub(/[] \t\r"\047[]/, "", t); sub(/#.*/, "", t); on = t == "mcp_servers.allye"; if (on) seen = 1; if (sub(/^mcp_servers\.allye\./, "", t)) { sub(/\..*/, "", t); show(t) }; next }
      on && match($0, /^[ \t]*["\047]?[A-Za-z_]+["\047]?[ \t]*[.=]/) { k = substr($0, RSTART, RLENGTH); gsub(/[ \t.="\047]/, "", k); if (k != "url") show(k) }
      END { if (!seen) print "settings: not in the usual form, cannot be read" }' "${CODEX_HOME:-$HOME/.codex}/config.toml" 2>/dev/null || echo "settings: cannot be read"
  } | sort -u
elif codex mcp get allye --json 2>&1 | grep -Fxq "Error: No MCP server named 'allye' found."; then echo "none"
else echo "cannot tell"; fi
unset ENTRY
```

- `none`: add it with `codex mcp add allye --url https://mcp.allye.app/mcp`.
- `address: right`, and no setting named `http_headers`, `env_http_headers`, `bearer_token_env_var` or one that starts with `oauth`: keep it as it is.
- `cannot tell`: stop; nothing has changed. Tell the user.
- Everything else, also something that cannot be read: it may be the user's own. Say the host and the names of the settings, never a value, and that a replacement signs this entry out and drops all its settings. Ask whether to replace exactly this entry. **Only after a yes to exactly that** run the block below. A no: stop; nothing has changed.

```bash
codex mcp logout allye
codex mcp remove allye
codex mcp add allye --url https://mcp.allye.app/mcp
```

Do not edit the credential store or remove unrelated MCP servers.

## Step 2: Install the Bridge skill

Copy the Bridge skill (every `bridge*` folder of the release) into Codex's user skills directory, then the git docs templates into `~/.codex/templates/git-docs` and the scripts docs-check, bridge-check, crew-models, tracks and running into `~/.codex/install/`, with the model tables into `~/.codex/crew/` (two levels above `~/.codex/skills/bridge`, where the Bridge resolves them). Everything comes from the release archive of the version resolved in Step 0 (`v$VERSION` tag), a single download over HTTPS into a private temporary directory (`ALLYE_TMP`). Release tags are trusted as published; the archive is not checksum-verified.

Replace an existing `~/.codex/skills/bridge*` skill, `~/.codex/templates/git-docs`, `~/.codex/crew`, `~/.codex/install/docs-check.mjs`, `~/.codex/install/bridge-check.mjs`, `~/.codex/install/crew-models.mjs`, `~/.codex/install/tracks.mjs` and `~/.codex/install/running.mjs` only when they are Allye's copies; otherwise ask the user. The script below checks them (an Allye skill is a directory whose `SKILL.md` has the line `name: <directory name>`; Allye's templates directory holds the `.allye-templates` marker this step writes and its `CLAUDE.md` starts with `@AGENTS.md`; each of Allye's scripts carries its own header line; Allye's `crew/models.json` holds `"plugin": "allye"`, and the tables and their resolver are replaced together or not at all, and so are `tracks.mjs` and `running.mjs`; a symbolic link is never Allye's copy) and skips a foreign copy with a message.

The script works in two passes. It first checks the archive (its entries are relative, contain no `..` and no links except the known ones of the plugin's own tests, and the expected files exist), unpacks only the five folders it needs and copies everything it is going to replace to `~/.allye/backups/codex/<name>.allye.backup.<UTC timestamp>` (private directory); if any check or backup fails it stops with `~/.codex` unchanged. Only then does it replace. Report each backup path to the user (printed to stderr).

Releases up to 2.18.0 installed twelve crew skills beside `bridge`; now each role is one text inside the Bridge skill. The script knows them by a fixed list of names, never by a pattern. It moves one to `~/.allye/backups/codex/` only when the release you install does not hold it and it is Allye's copy: a real folder, no link, whose `SKILL.md` has in its frontmatter the line `name: <folder>` and the description that Allye's crew skills start with. An edited copy is moved too, so its edits are in the backup. Every other folder with such a name stays, all of them when your `bridge` skill itself was skipped, and the script prints one `Kept` line for it: tell the user.

```bash
: "${VERSION:?run Step 0 first}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid VERSION" >&2; return 1 2>/dev/null || exit 1; }
allye_clean() {
  local td="${TMPDIR:-/tmp}"; td="${td%/}"
  case "${ALLYE_TMP:-}" in *..*|"$td"/tmp.*/*) ;; "$td"/tmp.*) if [ -d "$ALLYE_TMP" ] && [ ! -L "$ALLYE_TMP" ] && [ -O "$ALLYE_TMP" ] && [ -f "$ALLYE_TMP/.allye-tmp" ]; then rm -rf "$ALLYE_TMP"; fi ;; esac
  unset ALLYE_TMP
}
allye_backup() {
  local b="$HOME/.allye/backups/codex/$2.allye.backup.$TS"
  if [ -e "$b" ]; then b="$b-$$"; fi
  ( umask 077; cp -a "$1" "$b" ) || return 1
  if [ -L "$b" ]; then :; elif [ -d "$b" ]; then chmod -R go-rwx "$b"; else chmod 600 "$b"; fi
  echo "Backup: $b" >&2
}
allye_old_crew() {
  [ -d "$1" ] && [ ! -L "$1" ] && [ -f "$1/SKILL.md" ] && [ ! -L "$1/SKILL.md" ] || return 1
  N="name: $2" D="description: Only when dispatched by the Bridge Mothership — ${2#bridge-} of the Bridge crew." awk '
    NR == 1 { if ($0 != "---") exit; next }
    $0 == "---" { end = 1; exit }
    $0 == ENVIRON["N"] { n++ }
    index($0, ENVIRON["D"]) == 1 { d++ }
    END { exit !(end && n == 1 && d == 1) }' "$1/SKILL.md"
}
allye_step2() {
  local td="${TMPDIR:-/tmp}" SRC T C K M R W U P links dir dst name replace_b=no replace_t=yes replace_c=yes replace_k=yes replace_m=yes replace_w=yes
  local -a todo=() gone=() parts=()
  td="${td%/}"
  if [ -n "${ALLYE_TMP:-}" ]; then allye_clean; fi
  ALLYE_TMP=$(mktemp -d "$td/tmp.XXXXXX") || return 1
  case "$ALLYE_TMP" in "$td"/tmp.*) ;; *) echo "Unexpected temp dir; nothing changed." >&2; unset ALLYE_TMP; return 1 ;; esac
  : >"$ALLYE_TMP/.allye-tmp" || { echo "Cannot write in the temp dir; nothing changed." >&2; rm -rf "$ALLYE_TMP"; unset ALLYE_TMP; return 1; }
  SRC="$ALLYE_TMP/allye-plugin-$VERSION"
  if ! curl --proto '=https' --proto-redir '=https' --tlsv1.2 -fsSL https://github.com/devshire-inc/allye-plugin/archive/refs/tags/v"$VERSION".tar.gz -o "$ALLYE_TMP/release.tar.gz"; then
    echo "Download of v$VERSION failed; nothing changed." >&2; allye_clean; return 1
  fi
  if ! tar -tzf "$ALLYE_TMP/release.tar.gz" >"$ALLYE_TMP/names" || ! tar -tvzf "$ALLYE_TMP/release.tar.gz" >"$ALLYE_TMP/types"; then
    echo "The archive of v$VERSION cannot be listed; nothing changed." >&2; allye_clean; return 1
  fi
  P="allye-plugin-$VERSION"
  links=$(LC_ALL=C grep -a '^[lh]' "$ALLYE_TMP/types" | LC_ALL=C grep -a -Ev "^l[^/>]*(/[^/>]*)? $P/hooks/test/shims/[A-Za-z0-9_]+ -> _wrap\.sh$" || :)
  if LC_ALL=C grep -a -Eq '^/|(^|/)\.\.(/|$)' "$ALLYE_TMP/names" || [ -n "$links" ]; then
    echo "The archive holds absolute or parent paths, or link entries; nothing changed." >&2; allye_clean; return 1
  fi
  for name in skills templates install crew manifests; do
    if grep -q "^$P/$name/" "$ALLYE_TMP/names"; then parts+=("$P/$name"); fi
  done
  if [ "${#parts[@]}" = 0 ] || ! tar -xzf "$ALLYE_TMP/release.tar.gz" --no-same-owner -C "$ALLYE_TMP" "${parts[@]}"; then
    echo "Extraction of v$VERSION failed; nothing changed." >&2; allye_clean; return 1
  fi
  if [ -n "$(find "$ALLYE_TMP" \( -type l -o -type f -links +1 \) -print -quit)" ]; then
    echo "The archive contains links; nothing changed." >&2; allye_clean; return 1
  fi
  if [ ! -d "$SRC/templates/git-docs" ] || [ -L "$SRC/templates/git-docs" ] || [ ! -f "$SRC/skills/bridge/SKILL.md" ] || [ ! -f "$SRC/install/docs-check.mjs" ] || [ ! -f "$SRC/manifests/codex/AGENTS.md" ] || [ ! -f "$SRC/templates/git-docs/CLAUDE.md" ]; then
    echo "The archive lacks an expected file; nothing changed." >&2; allye_clean; return 1
  fi
  TS=$(date -u +%Y%m%dT%H%M%SZ)
  { ( umask 077; mkdir -p "$HOME/.allye/backups/codex" ) && chmod 700 "$HOME/.allye/backups/codex"; } || { echo "Backup directory failed; nothing changed." >&2; allye_clean; return 1; }
  for dir in "$SRC"/skills/bridge*; do
    name=$(basename "$dir")
    [[ "$name" =~ ^bridge[A-Za-z0-9_-]*$ ]] || { echo "Unexpected skill directory name in the archive; nothing changed." >&2; allye_clean; return 1; }
    { [ -d "$dir" ] && [ ! -L "$dir" ]; } || { echo "A skill entry of the archive is not a directory; nothing changed." >&2; allye_clean; return 1; }
  done
  for dir in "$SRC"/skills/bridge*; do
    name=$(basename "$dir")
    dst="$HOME/.codex/skills/$name"
    if [ -L "$dst" ] || { [ -e "$dst" ] && { [ ! -d "$dst" ] || ! grep -Fxq "name: $name" "$dst/SKILL.md" 2>/dev/null; }; }; then
      echo "Skipped $dst: not Allye's $name skill. Ask the user before replacing it."
      continue
    fi
    if [ -e "$dst" ]; then
      allye_backup "$dst" "$name" || { echo "Backup of $name failed; ~/.codex is unchanged (backups already made stay under ~/.allye/backups/codex)." >&2; allye_clean; return 1; }
    fi
    todo+=("$name")
    if [ "$name" = bridge ]; then replace_b=yes; fi
  done
  for name in bridge-architect bridge-armorer bridge-copilot bridge-dispatcher bridge-medic bridge-navigator bridge-optimizer bridge-pilot bridge-recon bridge-shield bridge-strategist bridge-watcher; do
    dst="$HOME/.codex/skills/$name"
    if [ -e "$SRC/skills/$name" ] || { [ ! -e "$dst" ] && [ ! -L "$dst" ]; }; then continue; fi
    if [ "$replace_b" = no ]; then
      echo "Kept $dst: the bridge skill beside it was not replaced and may need it."
      continue
    fi
    if ! allye_old_crew "$dst" "$name"; then
      echo "Kept $dst: not Allye's $name skill."
      continue
    fi
    allye_backup "$dst" "$name" || { echo "Backup of $name failed; ~/.codex is unchanged (backups already made stay under ~/.allye/backups/codex)." >&2; allye_clean; return 1; }
    gone+=("$name")
  done
  T="$HOME/.codex/templates/git-docs"
  if [ -L "$T" ] || { [ -e "$T" ] && { [ ! -f "$T/.allye-templates" ] || [ "$(head -n 1 "$T/CLAUDE.md" 2>/dev/null)" != "@AGENTS.md" ]; }; }; then
    echo "Skipped $T: not Allye's git docs templates. Ask the user before replacing it."
    replace_t=no
  elif [ -e "$T" ]; then
    allye_backup "$T" git-docs || { echo "Backup of git-docs failed; ~/.codex is unchanged (backups already made stay under ~/.allye/backups/codex)." >&2; allye_clean; return 1; }
  fi
  C="$HOME/.codex/install/docs-check.mjs"
  if [ -L "$C" ] || { [ -e "$C" ] && ! grep -Fxq "// docs-check: deterministic checks for a repository's git docs (no dependencies)." "$C"; }; then
    echo "Skipped $C: not Allye's docs-check script. Ask the user before replacing it."
    replace_c=no
  elif [ -e "$C" ]; then
    allye_backup "$C" docs-check.mjs || { echo "Backup of docs-check.mjs failed; ~/.codex is unchanged (backups already made stay under ~/.allye/backups/codex)." >&2; allye_clean; return 1; }
  fi
  K="$HOME/.codex/install/bridge-check.mjs"
  if [ ! -f "$SRC/install/bridge-check.mjs" ]; then
    echo "v$VERSION has no bridge-check script: this release has only the old Bridge flow."
    replace_k=no
  elif [ -L "$K" ] || { [ -e "$K" ] && ! grep -Fxq "// bridge-check: the check script of the lean Bridge flow. It proves scope and execution without an AI." "$K"; }; then
    echo "Skipped $K: not Allye's bridge-check script. Ask the user before replacing it."
    replace_k=no
  elif [ -e "$K" ]; then
    allye_backup "$K" bridge-check.mjs || { echo "Backup of bridge-check.mjs failed; ~/.codex is unchanged (backups already made stay under ~/.allye/backups/codex)." >&2; allye_clean; return 1; }
  fi
  M="$HOME/.codex/crew"
  R="$HOME/.codex/install/crew-models.mjs"
  if [ ! -f "$SRC/install/crew-models.mjs" ] || [ ! -f "$SRC/crew/models.json" ]; then
    echo "v$VERSION has no model tables: Bridge keeps the current model for every role."
    replace_m=no
  elif [ -L "$M" ] || [ -L "$R" ] || { [ -e "$M" ] && ! grep -Fq '"plugin": "allye"' "$M/models.json" 2>/dev/null; } || { [ -e "$R" ] && ! grep -Fxq "// crew-models: one model and effort per Bridge role, from the models the user already has." "$R"; }; then
    echo "Skipped $M and $R: not Allye's model tables and resolver. Ask the user before replacing them."
    replace_m=no
  else
    if [ -e "$M" ]; then
      allye_backup "$M" crew || { echo "Backup of crew failed; ~/.codex is unchanged (backups already made stay under ~/.allye/backups/codex)." >&2; allye_clean; return 1; }
    fi
    if [ -e "$R" ]; then
      allye_backup "$R" crew-models.mjs || { echo "Backup of crew-models.mjs failed; ~/.codex is unchanged (backups already made stay under ~/.allye/backups/codex)." >&2; allye_clean; return 1; }
    fi
  fi
  W="$HOME/.codex/install/tracks.mjs"
  U="$HOME/.codex/install/running.mjs"
  if [ ! -f "$SRC/install/tracks.mjs" ] || [ ! -f "$SRC/install/running.mjs" ]; then
    echo "v$VERSION has no parallel build scripts: one Engineer builds all tasks."
    replace_w=no
  elif [ -L "$W" ] || [ -L "$U" ] || { [ -e "$W" ] && ! grep -Fxq "// tracks: which tasks of one spec are built at the same time, and the merge of one finished track." "$W"; } || { [ -e "$U" ] && ! grep -Fxq "// running: places of the specs that run at the same time in one workspace, the track copies of each of them, and the" "$U"; }; then
    echo "Skipped $W and $U: not Allye's tracks and running scripts. Ask the user before replacing them."
    replace_w=no
  else
    if [ -e "$W" ]; then
      allye_backup "$W" tracks.mjs || { echo "Backup of tracks.mjs failed; ~/.codex is unchanged (backups already made stay under ~/.allye/backups/codex)." >&2; allye_clean; return 1; }
    fi
    if [ -e "$U" ]; then
      allye_backup "$U" running.mjs || { echo "Backup of running.mjs failed; ~/.codex is unchanged (backups already made stay under ~/.allye/backups/codex)." >&2; allye_clean; return 1; }
    fi
  fi
  mkdir -p "$HOME/.codex/skills" "$HOME/.codex/templates" "$HOME/.codex/install" || { echo "Cannot create the Codex directories; nothing changed." >&2; allye_clean; return 1; }
  for name in ${todo[@]+"${todo[@]}"}; do
    dir="$SRC/skills/$name"
    rm -rf "$HOME/.codex/skills/$name"
    cp -R "$dir" "$HOME/.codex/skills/" || { echo "Copy of $name failed after the backups above; restore from them." >&2; allye_clean; return 1; }
  done
  if [ "$replace_t" = yes ]; then
    rm -rf "$T"
    { cp -R "$SRC/templates/git-docs" "$HOME/.codex/templates/" && touch "$T/.allye-templates"; } || { echo "Copy of git-docs failed after the backups above; restore from them." >&2; allye_clean; return 1; }
  fi
  if [ "$replace_c" = yes ]; then
    cp "$SRC/install/docs-check.mjs" "$C" || { echo "Copy of docs-check.mjs failed after the backups above; restore from it." >&2; allye_clean; return 1; }
  fi
  if [ "$replace_k" = yes ]; then
    cp "$SRC/install/bridge-check.mjs" "$K" || { echo "Copy of bridge-check.mjs failed after the backups above; restore from it." >&2; allye_clean; return 1; }
  fi
  if [ "$replace_m" = yes ]; then
    rm -rf "$M"
    { cp -R "$SRC/crew" "$HOME/.codex/" && cp "$SRC/install/crew-models.mjs" "$R"; } || { echo "Copy of the model tables failed after the backups above; restore from them." >&2; allye_clean; return 1; }
  fi
  if [ "$replace_w" = yes ]; then
    { cp "$SRC/install/tracks.mjs" "$W" && cp "$SRC/install/running.mjs" "$U"; } || { echo "Copy of tracks.mjs and running.mjs failed after the backups above; restore from them." >&2; allye_clean; return 1; }
  fi
  for name in ${gone[@]+"${gone[@]}"}; do
    rm -rf "$HOME/.codex/skills/$name" || { echo "Removing the old $name skill failed; its backup is listed above." >&2; allye_clean; return 1; }
    echo "Moved the old $name skill to the backup listed above." >&2
  done
}
allye_step2 || { unset -f allye_step2 allye_old_crew allye_backup allye_clean; return 1 2>/dev/null || exit 1; }
unset -f allye_step2 allye_old_crew allye_backup allye_clean
```

Without `~/.codex/templates/git-docs` and `~/.codex/install/docs-check.mjs`, Bridge reports docs-check as `unresolved` and never improvises a substitute.
Without Node.js or `~/.codex/install/bridge-check.mjs`, Bridge refuses and changes nothing: there is no other flow.
Without `~/.codex/crew` and `~/.codex/install/crew-models.mjs`, Bridge keeps the current model for every role.
Without `~/.codex/install/tracks.mjs` and `~/.codex/install/running.mjs`, one Engineer builds all tasks.

## Step 3: Install the bootstrap in AGENTS.md

The bootstrap is `manifests/codex/AGENTS.md` from the same archive (still extracted at `ALLYE_TMP`). It is written to `~/.codex/AGENTS.md` between `<!-- allye:begin -->` and `<!-- allye:end -->`; a rerun replaces only the text between those markers, so the file holds exactly one Allye section and the user's own text stays unchanged. If `~/.codex/AGENTS.md` is a symbolic link, the file it points to is the one updated. The existing file is copied (mode 600) to `~/.allye/backups/codex/AGENTS.md.allye.backup.<UTC timestamp>` first and the copy is checked before anything changes (report the path); the new file is written next to it and moved into place only when complete. The script removes `ALLYE_TMP` when it ends or stops, except when it refuses an `ALLYE_TMP` it does not recognise (not the directory Step 2 made for this user, nested, or containing `..`): then it leaves it alone.

If the file has an older Allye section without markers, the script changes nothing and prints the matching lines. Show them to the user; only after the user confirms, remove that old section from `~/.codex/AGENTS.md` (the backup is already made), then run Steps 2 and 3 of this guide again.

```bash
: "${VERSION:?run Step 0 first}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid VERSION" >&2; return 1 2>/dev/null || exit 1; }
: "${TS:?run Step 2 first}" "${ALLYE_TMP:?run Step 2 first}"
allye_clean() {
  local td="${TMPDIR:-/tmp}"; td="${td%/}"
  case "${ALLYE_TMP:-}" in *..*|"$td"/tmp.*/*) ;; "$td"/tmp.*) if [ -d "$ALLYE_TMP" ] && [ ! -L "$ALLYE_TMP" ] && [ -O "$ALLYE_TMP" ] && [ -f "$ALLYE_TMP/.allye-tmp" ]; then rm -rf "$ALLYE_TMP"; fi ;; esac
  unset ALLYE_TMP
}
allye_abort() { rm -f "$NEW" "$OUT"; allye_clean; echo "$1" >&2; return 1; }
allye_step3() {
  local td="${TMPDIR:-/tmp}" SRC DEST DIR NEW="" OUT="" B BEG END
  td="${td%/}"
  case "$ALLYE_TMP" in *..*|"$td"/tmp.*/*) echo "ALLYE_TMP is nested or contains '..'; AGENTS.md is unchanged." >&2; return 1 ;; "$td"/tmp.*) ;; *) echo "ALLYE_TMP is not the temporary directory of Step 2; AGENTS.md is unchanged." >&2; return 1 ;; esac
  [ -d "$ALLYE_TMP" ] && [ ! -L "$ALLYE_TMP" ] && [ -O "$ALLYE_TMP" ] && [ -f "$ALLYE_TMP/.allye-tmp" ] || { echo "ALLYE_TMP is not the directory Step 2 made for you; AGENTS.md is unchanged." >&2; return 1; }
  SRC="$ALLYE_TMP/allye-plugin-$VERSION/manifests/codex/AGENTS.md"
  [ -f "$SRC" ] || { echo "ALLYE_TMP holds no v$VERSION archive; AGENTS.md is unchanged." >&2; return 1; }
  DEST="$HOME/.codex/AGENTS.md"
  if [ -L "$DEST" ]; then DEST=$(readlink -f "$DEST") || allye_abort "Cannot resolve the ~/.codex/AGENTS.md link; AGENTS.md is unchanged." || return 1; fi
  [ -n "$DEST" ] || allye_abort "Cannot resolve ~/.codex/AGENTS.md; AGENTS.md is unchanged." || return 1
  DIR=$(dirname "$DEST")
  mkdir -p "$DIR" || allye_abort "Cannot create $DIR; AGENTS.md is unchanged." || return 1
  NEW=$(mktemp "$DIR/AGENTS.md.XXXXXX") || allye_abort "Cannot write in $DIR; AGENTS.md is unchanged." || return 1
  { echo '<!-- allye:begin -->'; cat "$SRC"; echo '<!-- allye:end -->'; } >"$NEW"
  if [ ! -e "$DEST" ]; then
    mv "$NEW" "$DEST" || allye_abort "Cannot write $DEST; AGENTS.md is unchanged." || return 1
  else
    { ( umask 077; mkdir -p "$HOME/.allye/backups/codex" ) && chmod 700 "$HOME/.allye/backups/codex"; } || allye_abort "Backup directory failed; AGENTS.md is unchanged." || return 1
    B="$HOME/.allye/backups/codex/AGENTS.md.allye.backup.$TS"
    if [ -e "$B" ]; then B="$B-$$"; fi
    ( umask 077; cp -p "$DEST" "$B" ) || allye_abort "Backup of AGENTS.md failed; AGENTS.md is unchanged." || return 1
    chmod 600 "$B"
    echo "Backup: $B" >&2
    BEG=$(grep -Fxc '<!-- allye:begin -->' "$DEST" || true)
    END=$(grep -Fxc '<!-- allye:end -->' "$DEST" || true)
    OUT=$(mktemp "$DIR/AGENTS.md.XXXXXX") || allye_abort "Cannot write in $DIR; AGENTS.md is unchanged." || return 1
    cp -p "$DEST" "$OUT" || allye_abort "Cannot prepare the new AGENTS.md; AGENTS.md is unchanged." || return 1
    if [ "$BEG" = 1 ] && [ "$END" = 1 ] && [ "$(grep -Fnx '<!-- allye:begin -->' "$DEST" | cut -d: -f1)" -lt "$(grep -Fnx '<!-- allye:end -->' "$DEST" | cut -d: -f1)" ]; then
      NEWFILE="$NEW" awk '$0 == "<!-- allye:begin -->" { while ((getline l < ENVIRON["NEWFILE"]) > 0) print l; skip = 1; next } skip && $0 == "<!-- allye:end -->" { skip = 0; next } !skip { print }' "$DEST" >"$OUT" || allye_abort "Replacing the Allye section failed; AGENTS.md is unchanged." || return 1
    elif [ "$BEG" = 0 ] && [ "$END" = 0 ]; then
      if grep -qiE '^#+ .*allye' "$DEST"; then
        echo "Unmarked Allye section in $DEST; AGENTS.md is unchanged. Show these lines to the user and replace only after the user confirms:"
        grep -niE '^#+ .*allye' "$DEST"
        allye_abort "After the user confirms, remove that section and run Steps 2 and 3 of this guide again." || return 1
      fi
      { cat "$DEST"; printf '\n'; cat "$NEW"; } >"$OUT" || allye_abort "Appending the Allye section failed; AGENTS.md is unchanged." || return 1
    else
      allye_abort "Malformed Allye markers in $DEST; AGENTS.md is unchanged. Ask the user." || return 1
    fi
    if [ "$(grep -Fxc '<!-- allye:begin -->' "$OUT")" != 1 ] || [ "$(grep -Fxc '<!-- allye:end -->' "$OUT")" != 1 ]; then
      allye_abort "The new AGENTS.md does not hold exactly one Allye section; AGENTS.md is unchanged." || return 1
    fi
    mv "$OUT" "$DEST" || allye_abort "Cannot write $DEST; AGENTS.md is unchanged." || return 1
    rm -f "$NEW"
  fi
  allye_clean
  unset TS
}
allye_step3 || { unset -f allye_step3 allye_abort allye_clean; return 1 2>/dev/null || exit 1; }
unset -f allye_step3 allye_abort allye_clean
```

## Step 4: Authenticate

```bash
codex mcp login allye
```

The browser opens for consent. Codex owns client registration, token storage and refresh; no bearer header or client ID belongs in `config.toml`.

## Step 5: Confirm

Tell the user:

> Allye is configured for Codex: the `allye` MCP server, the Bridge skill and the Allye bootstrap in `~/.codex/AGENTS.md`.
>
> Start a new Codex session and run `/bridge survey` (or another mode) to begin. The agent identifies the repository's project with `project_resolve`; it asks for a team only when it needs to create a project and you have no default team.

## Live (optional)

Live shows the user in Allye what their Codex sessions are doing, and loads their pinned preferences in each new, cleared or compacted session. It is a small Codex plugin of its own, `allye-live`; Steps 0 to 5 work without it. Offer it only when the user asks for it or when the [guided setup](setup-tools.md) sends you here. **Nothing is sent before the user has trusted its hooks and paired.** What is sent and what never is: [Live session reporting](live-reporting.md#codex).

This part follows the source of Codex 0.180.0. **Pairing and the Live screen were seen in a real run in the terminal; the desktop app and macOS were not observed**: see [what was seen](spikes/live-codex.md).

**Do not install it** in these cases; say why:

- Codex is older than 0.180.0 (`codex --version`), this is Windows without WSL, or Codex runs inside OpenBot. In the IDE extension and in cloud tasks Codex runs no plugin hooks.
- `curl`, `jq`, or both `sha256sum` and `shasum` are missing: name the missing one.
- **The plugin `allye` of this marketplace is installed in Codex.** It is made for Claude Code, and its hooks would run beside these. The user removes it first: `codex plugin remove allye@allye-marketplace`.

### Install

After the user's yes, with the `VERSION` of Step 0:

```bash
if [[ "${VERSION:-}" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  codex plugin marketplace add devshire-inc/allye-plugin --ref "v$VERSION" && codex plugin add allye-live@allye-marketplace || echo "Live was not installed." >&2
else echo "Run Step 0 first; nothing changed." >&2; fi
```

Codex says that `allye-marketplace` is already added from a different source: change nothing and show it to the user; if it is the address that Allye had before, see "Once: the marketplace of the old address" in [update-codex.md](update-codex.md). Another release of `devshire-inc/allye-plugin` is there: use "Live, if it is installed" of [update-codex.md](update-codex.md). A release without `allye-live`: say that Live needs a newer one.

### Trust and pair

The user does both, in a **new** Codex conversation. Never do one of them for the user.

1. **Trust:** Codex says at the start that hooks need review; `/hooks` opens the same list at any time. The user reads the hooks and trusts them. Hooks run outside the sandbox. Without trust nothing runs and nothing is sent. Never use a Codex option that skips this review, and never write the trust into `config.toml`.
2. **Pair:** the user calls the skill: `$allye-live:allye-hooks pair`. It shows the device, the e-mail and the organization, and pairs only after the user's yes to them. An account can have 10 active devices, counted over all tools: with 10 already, pairing signs out the one that was unused for longest.
3. **The sandbox refuses the pairing script:** the user approves that one command, or runs the printed line in their own terminal. Never ask for a wider sandbox.
4. **Look:** the user opens https://allye.app/hq/live. `$allye-live:allye-hooks live status` shows the state without a network call.

The credential is only for this Codex: `hook-credential.json`, mode 0600, in `~/.codex/plugins/data/allye-live-allye-marketplace` (under `CODEX_HOME`, if that is set). Claude Code on the same computer keeps its own. Never read or print this file.

### Know before you use it

- Nothing can be answered from Allye in Codex. Live only shows that Codex waits for you.
- Web search is not reported. A question that Codex asks without a permission shows as working. The review gates and the Bridge mode are not read, because Codex edits files through patches.
- Codex ends a session that is idle for 30 minutes and open nowhere: Live shows it as ended, and a later message opens it again.
- The pairing ends after 90 days, or after 30 days without use. The next new session then says in one line to pair again.

### Turn it off or remove it

`$allye-live:allye-hooks live off` ends the open sessions in Allye once and then reports nothing. **The pinned preferences still load until `unpair`.** `live on` goes on. To remove it, in this order:

1. `$allye-live:allye-hooks live off`
2. `$allye-live:allye-hooks unpair`
3. Revoke the device in Settings → Devices, because `unpair` deletes only the local files.
4. `codex plugin remove allye-live@allye-marketplace`, then `codex plugin marketplace remove allye-marketplace` if no other plugin comes from it.

## Models per role

Bridge recommends a model per role and passes it in each spawn request. The list of models comes from `codex debug models` (experimental in Codex); without a list, every role keeps the current model. To change one, say so in the conversation ("use X for Shield", the role that checks security), or write it in `${XDG_CONFIG_HOME:-~/.config}/allye/bridge.json`. A choice under `harnesses.codex` applies only in Codex. Write the model as `openai/<id>`:

```json
{"version": 1, "models": {"harnesses": {"codex": {"roles": {"shield": "openai/<id>"}}}}}
```

Words such as `current` and `strong`, one choice for all roles and saving from the chat are in the [Choose the model of each Bridge role](bridge-models.md).

## Organization skills and CODEX_HOME

`./install.sh install codex <skill>` (see the [README](../README.md#your-organizations-skills)) installs into `$CODEX_HOME/skills` when `CODEX_HOME` is set, otherwise `~/.codex/skills`. `CODEX_HOME` must be an absolute path; only the empty string means unset, a trailing `/` is stripped (`/` itself stays `/`, so skills go to `/skills`), and a relative value stops the Codex install before any request. Detection also checks `$CODEX_HOME`.

Setting or changing `CODEX_HOME` re-keys the install target, because the target includes the skills directory. Skills installed earlier under `~/.codex/skills` are not migrated or touched; a copy found under the new directory is treated as missing or "other-target".

- Edited copies: `./install.sh install codex <skill> --reinstall` replaces your edited copy and keeps it at `~/.allye/backups/codex/<skill>.allye.backup.<UTC ts>`. A copy of the same release on the same target is already installed (a no-op); older-release copies are updated, and copies recorded for another target (after a hostname or skills-path change) are reinstalled when unchanged, while an edited one needs `--reinstall`. Foreign or unmanaged folders are never touched.
- Leftovers: if the installer reports a `.allye-backup.<skill>.*` entry in the skills directory, an earlier run kept your edited folder there. Move it into `~/.allye/backups/codex/` or delete it, then rerun.
- Any member with view access to a skill can install it. If the installer is too old for the API, upgrade the installer; there is nothing to ask an admin to reset. Until the allye-api PROD release the installer works only against HML. See the [README](../README.md#your-organizations-skills).
