# Allye — OpenCode update guide

You are an AI agent helping the user update the `@allye/opencode` plugin. The plugin is pinned in `opencode.json` as `@allye/opencode@<version>`, under `plugin` or, in the format of OpenCode 2, under `plugins`; updating means moving that pin to a newer release. Do not run an unpinned package update.

## Step 1: Resolve the version

Run all the blocks of this guide in one shell session (or as one script): the version resolved here is used by every later block, and each later block starts with a guard that stops when `VERSION` is missing or malformed. Do this before any change. Set `RAW` only when you have checked the user's text as a whole against `^v?[0-9]+\.[0-9]+\.[0-9]+$` (digits, dots, optional leading `v`); otherwise leave it empty to use the latest release of `devshire-inc/allye-plugin`. Never paste user text into a command otherwise.

```bash
# Rule: never place user text in the script unless it already matched ^v?[0-9]+\.[0-9]+\.[0-9]+$; write only the matched digits and dots (never the original text, never a value containing a quote)
RAW=''   # set to the version only if you checked the user's text as a whole against ^v?[0-9]+\.[0-9]+\.[0-9]+$ (digits, dots, optional leading v); otherwise leave empty
[ -n "$RAW" ] || RAW=$(curl -fsSL https://api.github.com/repos/devshire-inc/allye-plugin/releases/latest | jq -r '.tag_name // empty')
RAW="${RAW#v}"
if ! [[ "$RAW" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then echo "No valid release version could be resolved" >&2; return 1 2>/dev/null || exit 1; fi
VERSION="$RAW"
if ! [ "${VERSION%%.*}" -ge 5 ]; then echo "Allye $VERSION is not offered: @allye/opencode starts with 5.0.0. Nothing was changed." >&2; return 1 2>/dev/null || exit 1; fi
echo "Updating Allye to $VERSION"
```

Any failing block exits the shell session: stop and report to the user; do not continue with later blocks. Tell the user which version you are updating to. If no valid version resolves, stop before any change and report it.

## Step 2: Check the package exists on npm

If this fails or prints nothing, stop before any change. This checks that the version exists and shows its `dist.integrity`; it is not a provenance or signature check. It runs from your home directory so a project `.npmrc` cannot redirect it. Show the user the printed `dist.integrity`:

```bash
: "${VERSION:?run the version step first}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid VERSION" >&2; return 1 2>/dev/null || exit 1; }
NPMV=$(cd "$HOME" && npm view @allye/opencode@"$VERSION" version) && [ -n "$NPMV" ] || { echo "@allye/opencode@$VERSION is not on npm" >&2; return 1 2>/dev/null || exit 1; }
echo "npm has @allye/opencode@$NPMV"
(cd "$HOME" && npm view @allye/opencode@"$VERSION" dist.integrity)
```

## Step 3: Pin the new version

Which OpenCode runs here decides what may be installed. The block reads it with `opencode --version` and stops before any change where the table refuses:

| OpenCode | Allye 5.0.0 or newer |
|---|---|
| 2.6.7 or newer | the full plugin |
| 2.0 to 2.6.6 | refused: update OpenCode to 2.6.7 or newer first |
| 1.18.29 to 1.x | the full plugin |
| older than 1.18.29 | refused: update OpenCode first. An Allye that is already installed keeps working, except an entry under the old package name without a version or above 4.2.0: it is not safe to keep, see "Once: from the old package name" |
| cannot be read | refused: say so to the user |

No Allye below 5.0.0 is offered, because `@allye/opencode` starts with that version.

Safety rules the block implements:

- **Allye's entries are updated where they stand.** OpenCode 1 reads `plugin` and `mcp.allye`. OpenCode 2 reads these too, and its own keys `plugins` and `mcp.servers.allye`. Without an Allye entry the block writes the old keys, for both versions read them; so an upgrade of OpenCode needs no step here. It converts no settings.
- **Allye stands under an old and a new key:** the block changes nothing and prints one line for each way out, with both places and the names of the differing fields, never a value. Show the lines to the user and ask which entry stays. Only after the answer, set `ALLYE_KEEP` to that line, word for word, and run the block again. The other entry is removed. A wrong connection that stays is left as is and named in the `MCP entry` line; say so before the user chooses.
- OpenCode 1 does not read settings that were converted to the new keys. When the user goes back from OpenCode 2 to 1, the plugin still loads from `plugin`, but not from `plugins`. The block says so when it finds Allye there.
- At the end the block names each `bridge-*` agent in `agent` or `agents` that this release does not have, without its settings. It changes none of them: see [Renamed agents](update-opencode.md#renamed-agents).
- It asks before something of the user is lost: the block names it, without values, and changes nothing. Only after a yes to exactly that, set `ALLYE_REPLACE` to the shown text and run the block again.
- If there is no `opencode.json` (or only `opencode.jsonc`), it stops and reports to the user (a jsonc config must be migrated or edited by hand); it never creates a second config next to `opencode.jsonc`.
- The config is validated first: invalid JSON leaves the file byte-for-byte unchanged, nothing is backed up, and you report the parse error.
- The config directory is `$XDG_CONFIG_HOME/opencode` when `XDG_CONFIG_HOME` is an absolute path other than `/`; an empty, relative or all-slash value counts as unset (trailing slashes are stripped first) and falls back to `~/.config/opencode`.
- A symlinked config is resolved (`readlink -f` needs GNU coreutils or macOS 12.3+), and the file mode is preserved. A dangling symlink at `opencode.json` stops the run.
- A `plugin` or `plugins` value that is not an array makes the transform fail, and the config is left unchanged.
- Close OpenCode before running this (a running OpenCode may rewrite the file). A shell killed mid-run can leave a `.opencode.json.XXXXXX` temp file (mode 600) in the config directory; delete it. The existing config is copied first (private, mode 600) to `~/.allye/backups/opencode/opencode.json.allye.backup.<UTC ts>`, and the new content is transformed from that copy into a temporary file in the same directory. If the copy fails, or the config changed since the copy, the config is left unchanged. The path is reported only after the config was replaced; on a failure after the backup, the message names the kept backup. Backups accumulate in `~/.allye/backups/opencode/`; tell the user where they are so they can prune them.
- The pin replaces the existing `@allye/opencode` entry in place (same position; appended only when absent). jq rewrites the file, so its formatting is normalised and large numbers or duplicate keys may be normalised too; the backup has the original bytes. Only the file mode is preserved, not ownership or group.
- If the configured pin is newer than `$VERSION`, the block stops before any write (also when the versions cannot be compared, e.g. a `sort` without `-V`); only after the user confirms the downgrade, set `ALLYE_ALLOW_DOWNGRADE=1` and rerun. After a write, the backup is the rollback.
- Any other `@allye/opencode` plugin entry (unpinned, another version, or with options as `["@allye/opencode", {...}]` or `{"package": "@allye/opencode", "options": {...}}`) is replaced by the pin; an entry with options keeps its form and its options. The config ends with exactly one `@allye/opencode@$VERSION` plugin entry; unrelated entries are untouched.
- The `allye` MCP entry is set only when it is missing; when it differs from the Allye default it is left as is and the block reports it, so tell the user. The legacy `allye-mcp` entry is dropped (one with an address or fields that are not Allye's only after the user's yes), and `opencode mcp logout allye-mcp` runs after the config was replaced when it was present; a logout failure is reported to the user and is not fatal. The `MCP entry` line names what differs, never a value (a url or headers may carry secrets).

```bash
: "${VERSION:?run the version step first}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid VERSION" >&2; return 1 2>/dev/null || exit 1; }
# Which OpenCode runs here decides what may be installed: the table above.
OCV=$(opencode --version 2>/dev/null || :)
if ! [[ "$OCV" =~ (^|[^0-9.])([0-9]{1,6})\.([0-9]{1,6})\.([0-9]{1,6}) ]]; then
  echo "The version of OpenCode cannot be read from opencode --version; nothing was changed. Report this to the user." >&2
  exit 1
fi
OCV="${BASH_REMATCH[2]}.${BASH_REMATCH[3]}.${BASH_REMATCH[4]}"
OCMAJOR=$((10#${BASH_REMATCH[2]}))
OCNUM=$((OCMAJOR * 1000000000000 + 10#${BASH_REMATCH[3]} * 1000000 + 10#${BASH_REMATCH[4]}))
if [ "$OCMAJOR" -ge 2 ] && [ "$OCNUM" -lt 2000006000007 ]; then
  echo "This is OpenCode $OCV. Allye needs 2.6.7 or newer: update OpenCode first. Nothing was changed." >&2
  exit 1
fi
if [ "$OCNUM" -lt 1000018000029 ]; then
  echo "This is OpenCode $OCV. Allye needs 1.18.29 or newer: update OpenCode first. Nothing was changed. An Allye that is already installed keeps working. An allye-opencode entry without a version or above 4.2.0 is not safe to keep: pin it to its exact installed version, 4.2.0 or older, or remove it until OpenCode is updated." >&2
  exit 1
fi
X="${XDG_CONFIG_HOME:-}"
case "$X" in /*) ;; *) X="" ;; esac
while [ "${X%/}" != "$X" ]; do X="${X%/}"; done
[ -n "$X" ] || X="$HOME/.config"
DIR="$X/opencode"
CFG="$DIR/opencode.json"
if [ -L "$CFG" ] && [ ! -e "$CFG" ]; then echo "opencode.json is a dangling symlink; left unchanged" >&2; exit 1; fi
[ -e "$CFG" ] || { echo "No opencode.json in $DIR: report this to the user; a jsonc config must be migrated or edited by hand" >&2; exit 1; }
CFG=$(readlink -f "$CFG") || { echo "could not resolve opencode.json; left unchanged" >&2; exit 1; }
[ -f "$CFG" ] || { echo "opencode.json is not a regular file; left unchanged" >&2; exit 1; }
jq -e . "$CFG" >/dev/null || { echo "opencode.json is not valid JSON; left unchanged" >&2; exit 1; }
# Allye can stand under the keys of OpenCode 1 (plugin, mcp.allye), of OpenCode 2 (plugins, mcp.servers.allye) or both.
DEFS='
  def pkg: if type == "array" then .[0] elif type == "object" then .package else . end;
  def isa: pkg | type == "string" and test("(^|[/:@])allye[A-Za-z0-9_.-]*-(opencode|plugin)|@allye[A-Za-z0-9_.-]*/(opencode|plugin)");
  # The package had the name allye-opencode until 4.2.0. A higher version there, or none, is not from Allye.
  def old_name: pkg | test("\\Aallye-opencode(@[0-9]+\\.[0-9]+\\.[0-9]+)?\\z");
  def old_ours: pkg | test("\\Aallye-opencode@[0-9]+\\.[0-9]+\\.[0-9]+\\z") and ((split("@")[1] | split(".") | map(tonumber)) <= [4, 2, 0]);
  def plain: old_name or (pkg | test("\\A@allye/opencode(@[0-9]+\\.[0-9]+\\.[0-9]+)?\\z"));
  def has_options: (type == "array" and length > 1) or (type == "object" and has("options"));
  def options: if type == "array" then .[1] elif type == "object" then .options else null end;
  def ours(k): [.[k] | if type == "array" then .[] else empty end | select(isa)];
  def old(k): .mcp | if type == "object" then .[k] else null end;
  def servers: old("servers") | if type == "object" and (.type | IN("local", "remote") | not) then . else null end;
  def new(k): servers | if . == null then null else .[k] end;
  # Only these names are ever shown, never a value.
  def names: map(if IN("package", "options", "type", "url", "enabled", "disabled", "headers", "oauth", "timeout", "command", "environment", "codemode") then . else "one more" end) | unique | join(", ");
  def wrong(at; switch; on): if type != "object" then "the entry \(at) is no object" else
      (if .type == "remote" then empty else "the entry \(at) has another type" end),
      (if .url == "https://mcp.allye.app/mcp" then empty else "the entry \(at) has another address" end),
      (if has(switch) and .[switch] != on then "the entry \(at) is switched off" else empty end),
      ((keys - ["type", "url", switch]) | select(length > 0) | "the entry \(at) has other fields: " + names) end;
  def connection: (old("allye") | select(. != null) | wrong("mcp.allye"; "enabled"; true)),
    (new("allye") | select(. != null) | wrong("mcp.servers.allye"; "disabled"; false));
  def legacy(at): select(. != null) | if type == "object" and ((keys - ["type", "url", "enabled", "disabled", "oauth"]) == []) and ((.url // "") | tostring | test("^https://([a-z0-9-]+\\.)*(allye|devshire)\\.app(/[^?#]*)?$")) then empty
    else "the entry \(at) has another address or other fields and would be removed" end;
  def replaced: (old("allye-mcp") | legacy("mcp.allye-mcp")), (new("allye-mcp") | legacy("mcp.servers.allye-mcp")),
    ((ours("plugin") + ours("plugins")) | (if all(plain) then empty else "an Allye plugin entry from another source or without a plain version" end),
      (if any(old_name and (old_ours | not)) then "the old package allye-opencode, above 4.2.0 or without a version, which is not from Allye" else empty end),
      (if (map(select(has_options)) | length) > 1 then "the options of a second Allye plugin entry" else empty end));
  # Allye under an old and a new key: one line for each way out.
  def ways(a; b; $fields): (if ($fields | length) == 0 then "no field differs" else "different: " + ($fields | names) end) as $d
    | ["keep \(a) and remove \(b) (\($d))", "keep \(b) and remove \(a) (\($d))"];
  def two: ours("plugin") as $p | ours("plugins") as $q | old("allye") as $a | new("allye") as $b
    | [ (if $p == [] or $q == [] then empty else ways("plugin"; "plugins";
          [(if ($p | map(pkg) | unique) == ($q | map(pkg) | unique) then empty else "package" end),
           (if ($p | map(options | select(. != null))) == ($q | map(options | select(. != null))) then empty else "options" end)]) end),
        (if $a == null or $b == null then empty else ways("mcp.allye"; "mcp.servers.allye";
          if ($a | type) != "object" or ($b | type) != "object" then ["type"] else
            [(($a | keys) + ($b | keys) | unique)[] | select(IN("enabled", "disabled") | not) | select($a[.] != $b[.])]
            + (if ($a | has("disabled")) or ($b | has("enabled")) or (if $a | has("enabled") then $a.enabled else true end) != (if $b | has("disabled") then $b.disabled == false else true end) then ["enabled", "disabled"] else [] end) end) end) ]
    | if length == 0 then empty else [combinations] | .[] | join("; ") end;
  def settle($keep): (if $keep | contains("keep plugin and") then .plugins |= map(select(isa | not)) elif $keep | contains("keep plugins and") then .plugin |= map(select(isa | not)) else . end)
    | (if $keep | contains("keep mcp.allye and") then del(.mcp.servers.allye) elif $keep | contains("keep mcp.servers.allye and") then del(.mcp.allye) else . end);
  # The connection stays where it stands; without one, both versions read the key of version 1.
  def connect($repair): if new("allye") != null then (if $repair and ([connection] | length) > 0 then .mcp.servers.allye = {"type": "remote", "url": "https://mcp.allye.app/mcp"} else . end)
    elif old("allye") == null or ($repair and ([connection] | length) > 0) then .mcp.allye = {"type": "remote", "url": "https://mcp.allye.app/mcp", "enabled": true} else . end;
  def drop_legacy: (if old("allye-mcp") == null then . else del(.mcp["allye-mcp"]) end) | (if new("allye-mcp") == null then . else del(.mcp.servers["allye-mcp"]) end);
  # One entry, at the place of the first one, in its form and with its options.
  def pinned($pin): . as $p | ($p | map(isa) | index(true)) as $i
    | (([$p[] | select(isa and has_options)] | .[0]) // ([$p[] | select(isa and type != "string")] | .[0]) // $pin) as $a
    | ($a | if type == "array" then .[0] = $pin elif type == "object" then .package = $pin else $pin end) as $new
    | if $i == null then $p + [$pin] else [$p | to_entries[] | select((.value | isa | not) or .key == $i) | if .key == $i then $new else .value end] end;
  def pin($v): if ((.plugin // []) | type) != "array" or ((.plugins // []) | type) != "array" then error("plugin is not an array") else . end
    | (if ours("plugins") == [] then "plugin" else "plugins" end) as $k
    | .[$k] = ((.[$k] // []) | pinned("@allye/opencode@" + $v));
'
KEEP=""
TWO=$(jq -r "$DEFS two" "$CFG") || { echo "opencode.json has an unexpected shape; left unchanged" >&2; exit 1; }
if [ -n "$TWO" ]; then
  KEEP="${ALLYE_KEEP:-}"
  if ! jq -e --arg keep "$KEEP" "$DEFS"' [two] | index($keep) != null' "$CFG" >/dev/null; then
    echo "Nothing was changed, for Allye stands under an old and a new key. Each line is one way out:" >&2
    printf '%s\n' "$TWO" >&2
    echo "Show them to the user and ask which entry stays. Only after the answer, set ALLYE_KEEP to that line, word for word, and run this block again." >&2
    exit 1
  fi
fi
CUR=$(jq -r --arg keep "$KEEP" "$DEFS"' settle($keep) | [(ours("plugin") + ours("plugins"))[] | pkg | select(test("\\A@allye/opencode@[0-9]+\\.[0-9]+\\.[0-9]+\\z")) | ltrimstr("@allye/opencode@")] | sort_by(split(".") | map(tonumber)) | last // ""' "$CFG") || { echo "opencode.json has an unexpected shape; left unchanged" >&2; exit 1; }
if [[ "$CUR" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] && [ "$CUR" != "$VERSION" ] && [ "${ALLYE_ALLOW_DOWNGRADE:-}" != 1 ]; then
  LOW=$(printf '%s\n%s\n' "$CUR" "$VERSION" | sort -V | head -n 1)
  if [ "$LOW" != "$CUR" ]; then
    echo "Configured @allye/opencode@$CUR is newer than $VERSION, or the versions could not be compared: treating this as a downgrade. Nothing was changed. Ask the user; only if they confirm, set ALLYE_ALLOW_DOWNGRADE=1 and rerun this block." >&2
    exit 1
  fi
fi
# What would be lost, without any value of the file: only the user may agree to it. A newer version has its own question above.
LOST=$(jq -r --arg keep "$KEEP" "$DEFS"' settle($keep) | [replaced] | join("; ")' "$CFG") || { echo "opencode.json has an unexpected shape; left unchanged" >&2; exit 1; }
if [ -n "$LOST" ] && [ "${ALLYE_REPLACE:-}" != "$LOST" ]; then
  echo "Nothing was changed, for this would be lost: $LOST" >&2
  echo "Show it to the user; only after a yes to exactly this, set ALLYE_REPLACE to that text, word for word, and run this block again." >&2
  exit 1
fi
BD="$HOME/.allye/backups/opencode"
( umask 077; mkdir -p "$BD" )
chmod 700 "$BD"
B="$BD/opencode.json.allye.backup.$(date -u +%Y%m%dT%H%M%SZ)"
[ -e "$B" ] && B="$B-$$"
( umask 077; cp "$CFG" "$B" ) || { echo "backup failed; left unchanged" >&2; exit 1; }
chmod 600 "$B"
LEGACY=$(jq -r "$DEFS"' (old("allye-mcp") != null) or (new("allye-mcp") != null)' "$B")
MCP_STATE=$(jq -r --arg keep "$KEEP" "$DEFS"' settle($keep) | if old("allye") == null and new("allye") == null then "was missing, set to https://mcp.allye.app/mcp" elif ([connection] | length) == 0 then "already correct, unchanged" else "differs from the Allye default and was left as is: " + ([connection] | join("; ")) + ". Ask the user to look at the entry in the file themselves." end' "$B")
TMP=$(mktemp "$(dirname "$CFG")/.opencode.json.XXXXXX")
jq --arg v "$VERSION" --arg keep "$KEEP" "$DEFS"' settle($keep) | drop_legacy | connect(false) | pin($v)' "$B" > "$TMP" || { rm -f "$TMP" "$B"; echo "Could not transform the config; left unchanged" >&2; exit 1; }
cmp -s "$CFG" "$B" || { rm -f "$TMP"; echo "opencode.json changed while this ran; left unchanged. Backup kept at $B. Close OpenCode and rerun" >&2; exit 1; }
chmod "$(stat -c %a "$CFG" 2>/dev/null || stat -f %Lp "$CFG")" "$TMP"
mv "$TMP" "$CFG" || { rm -f "$TMP"; echo "could not write the config; backup kept at $B" >&2; exit 1; }
echo "Backup: $B"
echo "MCP entry allye: $MCP_STATE"
if [ "$LEGACY" = true ]; then opencode mcp logout allye-mcp || echo "Could not log out the legacy allye-mcp; tell the user" >&2; fi
if [ "$OCMAJOR" -lt 2 ]; then
  UNREAD=$(jq -r "$DEFS"' [(if ours("plugins") == [] then empty else "plugins" end), (if new("allye") == null then empty else "mcp.servers.allye" end)] | join(" and ")' "$CFG")
  [ -z "$UNREAD" ] || echo "Allye stands under $UNREAD, which only OpenCode 2 reads: this OpenCode $OCV does not load it. Tell the user." >&2
fi
OLDIDS=$(jq -r '. as $c | [("agent", "agents") as $k | $c[$k] | select(type == "object") | keys[] | select(test("^bridge-[a-z]+$")) | select(IN("bridge-pathfinder", "bridge-engineer", "bridge-inspector", "bridge-shield", "bridge-archivist", "bridge-scout") | not) | "\($k).\(.)"] | join(", ")' "$CFG")
[ -z "$OLDIDS" ] || echo "Settings for agents that this release does not have: $OLDIDS. Tell the user; \"Renamed agents\" in update-opencode.md says what to do."
```

Report the backup path (it is the rollback copy) and the MCP entry line to the user.

### Once: from the old package name

The npm package was called `allye-opencode` until version 4.2.0. **A version above 4.2.0 under that name is not from Allye**, and an entry without a version can load one. The block above replaces the old entry where it stands, with its options, after the npm check of Step 2 and with a backup of the file; it needs no other step.

- An entry `allye-opencode@<version>` up to 4.2.0 is replaced without a question of its own.
- For an entry above 4.2.0 or without a version, the block stops and says that it is not from Allye. Show this warning to the user, and only after the user's yes to exactly that set `ALLYE_REPLACE` to the shown text and run the block again.
- OpenCode is older than 1.18.29, so nothing can be replaced yet: an `allye-opencode` entry without a version or above 4.2.0 is not safe to keep. The user pins it to its exact installed version, 4.2.0 or older, or removes it until OpenCode is updated.
- Something fails after the change: the backup is the way back. An old entry goes back only with its exact version, 4.2.0 or older, never without a version.

## Step 4: Verify

```bash
: "${VERSION:?run the version step first}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid VERSION" >&2; return 1 2>/dev/null || exit 1; }
X="${XDG_CONFIG_HOME:-}"
case "$X" in /*) ;; *) X="" ;; esac
while [ "${X%/}" != "$X" ]; do X="${X%/}"; done
[ -n "$X" ] || X="$HOME/.config"
DIR="$X/opencode"
CFG=$(readlink -f "$DIR/opencode.json") || { echo "could not resolve opencode.json" >&2; exit 1; }
N=$(jq -r '[(.plugin, .plugins) | if type == "array" then .[] else empty end | (if type == "array" then .[0] elif type == "object" then .package else . end) | select(type == "string" and test("(^|[/:@])allye[A-Za-z0-9_.-]*-(opencode|plugin)|@allye[A-Za-z0-9_.-]*/(opencode|plugin)")) | if test("\\A@allye/opencode(@[0-9]+\\.[0-9]+\\.[0-9]+)?\\z") then . else "another source" end] | join(",")' "$CFG")
if [ "$N" = "@allye/opencode@$VERSION" ]; then echo "OK: configured pin is $N"; else echo "Pin mismatch: configured '$N', expected @allye/opencode@$VERSION" >&2; exit 1; fi
```

It must print `OK: configured pin is @allye/opencode@<VERSION>`: exactly one Allye plugin entry, equal to the `$VERSION` from Step 1. On a mismatch it calls an entry with another address or without a plain version "another source" and shows nothing of it. Earlier versions registered six Allye agents (Allye, Plan, Orchestrator, Build, Review, Deliver); they disappear after the update, replaced by the Bridge skill.

Bridge has six subagents: `bridge-pathfinder`, `bridge-engineer`, `bridge-inspector`, `bridge-shield`, `bridge-archivist` and `bridge-scout`. Five of them had another id before: see [Renamed agents](#renamed-agents), and never offer to remove an entry under one of those five old ids before its settings stand under the new id.

Earlier releases removed six other subagents. The user's own entries for the removed ones have no effect on Bridge any more: `agent.bridge-armorer`, `agent.bridge-strategist`, `agent.bridge-dispatcher`, `agent.bridge-copilot`, `agent.bridge-medic` and `agent.bridge-optimizer` in `opencode.json`, and the same ids under `agents`. The update leaves them as they are. If one is there, name it to the user and offer to remove it; for a model per role, see "Models per role" in the [install guide](install-opencode.md#models-per-role).

## Step 5: Confirm

> Allye plugin updated to version **{version}** (pinned as `@allye/opencode@{version}`; previous config saved at {backup path}). Restart OpenCode to load it.

**On OpenCode 2, an empty first answer of `opencode mcp list` or `opencode plugin list`** means: wait a few seconds and run it again. "Connected" from `opencode mcp auth allye` proves only the sign-in; `opencode mcp list` must show `allye` as connected. A plugin that OpenCode could not fetch is only missing from `opencode plugin list`, without a message. Bridge needs `node` on the PATH that OpenCode sees. These lists can show keys in the entries of others, such as a token in an address: the user runs them in their own terminal and says only what stands there about Allye.

## Renamed agents

Five agent ids now follow the names Bridge shows: `bridge-architect` → `bridge-pathfinder`, `bridge-pilot` → `bridge-engineer`, `bridge-watcher` → `bridge-inspector`, `bridge-navigator` → `bridge-archivist`, `bridge-recon` → `bridge-scout`. `bridge-shield` stays. Finish or pause a running Bridge mission before the update: it was started with the old ids.

**OpenCode 1: nothing to do.** The plugin reads the settings for an old id as settings for the new one, in memory; it never writes to a config file.

- Every field of an `agent.<old id>` entry applies to the new agent, also `permission`, `tools` and `disable`. The old id is no agent any more.
- With entries under both ids, they are joined field by field, and `permission`, `tools` and `options` key by key. The new id wins only where both set the same field or key.
- A rule in `permission.task` (for all agents or for one), the `agent` of a command and `default_agent` that name exactly an old id mean the new one. A task rule keeps its place, unless there is already one for the new id. Patterns such as `bridge-*` stay as written: check one that matched only an old id, such as `bridge-pi*`.

Tell the user which old ids their config still names, and offer to rename them; it is not needed. Once every setting of the old entry stands under the new id, and the user agreed, remove the old one.

**OpenCode 2: the user must rename them.** It applies the user's settings after the plugin, so the model and the limits under an old id do not count for the new agent, and an agent with an old id gets no tool. The plugin removes nothing.

- Name to the user each old id that stands under `agent` or `agents`, without its values, and ask them to rename it to the new one. With entries under both ids, the user joins them first.
- The same holds for an old id in a permission rule (`permission.task`, or `subagent` in `permissions`), in the `agent` of a command and in `default_agent`: **a `deny` rule with an old id no longer blocks anything**.

**Claude Code: the user must rename them.** The plugin cannot carry these over, so an old id there matches nothing any more, without a message. The agents are `allye:bridge-<id>`; rename the id in:

- permission rules in `permissions` (`allow`, `ask`, `deny`), such as `Agent(allye:bridge-engineer)`: **a `deny` rule with an old id no longer blocks anything**;
- hook matchers of `SubagentStart` and `SubagentStop`;
- the `agent` setting, `--agent` in scripts, and `@` mentions of an agent in saved prompts;
- the user's own agent files named after an old id, both the file name and its `name`.

**Going back to an older release.** This guide installs nothing below 5.0.0. For a user who puts back an older settings file or an older Claude Code plugin by hand: OpenCode 2 needs Allye 4.0.0 or newer, and a release up to 3.4.1 knows only the old ids. Before it is used, rename what stands under a new id back to the old one, in OpenCode and in Claude Code; else those settings have no effect there. **Live is paired in OpenCode 2:** before you install a release without Live for OpenCode, type `/allye-hooks live off`, then `/allye-hooks unpair`, and revoke the device in Settings → Devices.
