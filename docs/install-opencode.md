# Allye — OpenCode installation guide

You are an AI agent helping the user install Allye for OpenCode: the Allye MCP server and the `@allye/opencode` plugin, which adds the Allye bootstrap and the Bridge skill. Preserve unrelated MCP servers, plugins and credentials.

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
echo "Installing Allye $VERSION"
```

Any failing block exits the shell session: stop and report to the user; do not continue with later blocks. Tell the user which version you are installing. If no valid version resolves, stop before any change and report it.

## Step 2: Check the package exists on npm

If this fails or prints nothing, stop before any change. This checks that the version exists and shows its `dist.integrity`; it is not a provenance or signature check. It runs from your home directory so a project `.npmrc` cannot redirect it. Show the user the printed `dist.integrity`:

```bash
: "${VERSION:?run the version step first}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid VERSION" >&2; return 1 2>/dev/null || exit 1; }
NPMV=$(cd "$HOME" && npm view @allye/opencode@"$VERSION" version) && [ -n "$NPMV" ] || { echo "@allye/opencode@$VERSION is not on npm" >&2; return 1 2>/dev/null || exit 1; }
echo "npm has @allye/opencode@$NPMV"
(cd "$HOME" && npm view @allye/opencode@"$VERSION" dist.integrity)
```

## Step 3: Configure the MCP server and the plugin

Merge the Allye entries into the user's OpenCode config and pin the plugin to `@allye/opencode@$VERSION`. Unrelated MCP servers, plugins and settings are kept. Any other `@allye/opencode` plugin entry (unpinned, another version, or with options as `["@allye/opencode", {...}]` or `{"package": "@allye/opencode", "options": {...}}`) is replaced by the pin; an entry with options keeps its form and its options. A rerun changes nothing: one `allye` MCP entry and one `@allye/opencode@$VERSION` plugin entry.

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
- **Allye stands under an old and a new key:** the block changes nothing and prints one line for each way out, with both places and the names of the differing fields, never a value. Show the lines to the user and ask which entry stays. Only after the answer, set `ALLYE_KEEP` to that line, word for word, and run the block again. The other entry is removed. What is wrong with the entry that stays is asked on its own.
- OpenCode 1 does not read settings that were converted to the new keys. When the user goes back from OpenCode 2 to 1, the plugin still loads from `plugin`, but not from `plugins`. The block says so when it finds Allye there.
- At the end the block names each `bridge-*` agent in `agent` or `agents` that this release does not have, without its settings. It changes none of them: see [Renamed agents](update-opencode.md#renamed-agents).
- If `opencode.jsonc` exists, alone or beside `opencode.json`, it stops and reports; it never creates `opencode.json` next to it.
- The config is validated first: invalid JSON leaves the file byte-for-byte unchanged, nothing is backed up, and you report the parse error to the user.
- The config directory is `$XDG_CONFIG_HOME/opencode` when `XDG_CONFIG_HOME` is an absolute path other than `/`; an empty, relative or all-slash value counts as unset (trailing slashes are stripped first) and falls back to `~/.config/opencode`.
- A symlinked config is resolved (`readlink -f` needs GNU coreutils or macOS 12.3+), and the file mode is preserved. A dangling symlink at `opencode.json` stops the run.
- A `plugin` or `plugins` value that is not an array makes the transform fail, and the config is left unchanged.
- Close OpenCode before running this (a running OpenCode may rewrite the file). A shell killed mid-run can leave a `.opencode.json.XXXXXX` temp file (mode 600) in the config directory; delete it. An existing config is copied first (private, mode 600) to `~/.allye/backups/opencode/opencode.json.allye.backup.<UTC ts>`, and the new content is transformed from that copy into a temporary file in the same directory. If the copy fails, or the config changed since the copy, the config is left unchanged. The path is reported only after the config was replaced; on a failure after the backup, the message names the kept backup. A new config (none existed) is created private (mode 600). Backups accumulate in `~/.allye/backups/opencode/`; tell the user where they are so they can prune them.
- The pin replaces the existing `@allye/opencode` entry in place (same position; appended only when absent). jq rewrites the file, so its formatting is normalised and large numbers or duplicate keys may be normalised too; the backup has the original bytes. Only the file mode is preserved, not ownership or group.
- **It asks before something of the user is lost.** An `allye` entry with another address or type, switched off or with other fields (right are `type`, `url` and `enabled: true` or no `enabled`; under `mcp.servers` `disabled: false` or no `disabled`), an `allye-mcp` entry with an address or fields that are not Allye's, a newer `@allye/opencode@<version>` or one from another source: the block names what would be lost, without values, and changes nothing. Show this to the user. Only after a yes to exactly that, set `ALLYE_REPLACE` to the shown text and run the block again; it fits no other loss.
- The legacy `allye-mcp` MCP entry is dropped from the config; `opencode mcp logout allye-mcp` (which clears only that obsolete registration) runs only after the config was replaced, and a logout failure is reported to the user and is not fatal.
- A right `allye` MCP entry stays as it is; a missing one is written with `type`, `url` and `enabled`. A differing one is replaced only after that yes and is recoverable from the backup.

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
if [ ! -e "$CFG" ] && [ -e "$DIR/opencode.jsonc" ]; then
  echo "Found opencode.jsonc but no opencode.json: not creating a second config. Report this to the user and stop; a jsonc config must be migrated or edited by hand." >&2
  exit 1
fi
if [ -e "$CFG" ] && [ -e "$DIR/opencode.jsonc" ]; then
  echo "Found opencode.json and opencode.jsonc. OpenCode reads both and opencode.jsonc wins: nothing was changed. Report this to the user; one of the two must go first." >&2
  exit 1
fi
if [ -L "$CFG" ] && [ ! -e "$CFG" ]; then echo "opencode.json is a dangling symlink; left unchanged" >&2; exit 1; fi
mkdir -p "$DIR" || { echo "could not create $DIR" >&2; exit 1; }
if [ -e "$CFG" ]; then
  CFG=$(readlink -f "$CFG") || { echo "could not resolve opencode.json; left unchanged" >&2; exit 1; }
  [ -f "$CFG" ] || { echo "opencode.json is not a regular file; left unchanged" >&2; exit 1; }
fi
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
B=""
SEED=""
KEEP=""
if [ -f "$CFG" ]; then
  jq -e . "$CFG" >/dev/null || { echo "opencode.json is not valid JSON; left unchanged" >&2; exit 1; }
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
  # What would be lost, without any value of the file: only the user may agree to it.
  LOST=$(jq -r --arg v "$VERSION" --arg keep "$KEEP" "$DEFS"'
    def nums: split(".") | map(tonumber);
    settle($keep) | [ connection, replaced,
      ([(ours("plugin") + ours("plugins"))[] | pkg | select(test("\\A@allye/opencode@[0-9]+\\.[0-9]+\\.[0-9]+\\z")) | ltrimstr("@allye/opencode@") | select(nums > ($v | nums))] | .[0] // empty | "the plugin is newer: " + .)
    ] | join("; ")' "$CFG") || { echo "opencode.json has an unexpected shape; left unchanged" >&2; exit 1; }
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
  SRC="$B"
else
  SEED=$(mktemp); SRC="$SEED"
  echo '{"$schema": "https://opencode.ai/config.json"}' > "$SRC"
fi
LEGACY=$(jq -r "$DEFS"' (old("allye-mcp") != null) or (new("allye-mcp") != null)' "$SRC")
TMP=$(mktemp "$(dirname "$CFG")/.opencode.json.XXXXXX")
jq --arg v "$VERSION" --arg keep "$KEEP" "$DEFS"' settle($keep) | drop_legacy | connect(true) | pin($v)' "$SRC" > "$TMP" || { rm -f "$TMP" "$SEED"; [ -z "$B" ] || rm -f "$B"; echo "Could not transform the config; left unchanged" >&2; exit 1; }
rm -f "$SEED"
if [ -n "$B" ]; then
  cmp -s "$CFG" "$B" || { rm -f "$TMP"; echo "opencode.json changed while this ran; left unchanged. Backup kept at $B. Close OpenCode and rerun" >&2; exit 1; }
  chmod "$(stat -c %a "$CFG" 2>/dev/null || stat -f %Lp "$CFG")" "$TMP"
fi
mv "$TMP" "$CFG" || { rm -f "$TMP"; echo "could not write the config${B:+; backup kept at $B}" >&2; exit 1; }
[ -z "$B" ] || echo "Backup: $B"
if [ "$LEGACY" = true ]; then opencode mcp logout allye-mcp || echo "Could not log out the legacy allye-mcp; tell the user" >&2; fi
if [ "$OCMAJOR" -lt 2 ]; then
  UNREAD=$(jq -r "$DEFS"' [(if ours("plugins") == [] then empty else "plugins" end), (if new("allye") == null then empty else "mcp.servers.allye" end)] | join(" and ")' "$CFG")
  [ -z "$UNREAD" ] || echo "Allye stands under $UNREAD, which only OpenCode 2 reads: this OpenCode $OCV does not load it. Tell the user." >&2
fi
OLDIDS=$(jq -r '. as $c | [("agent", "agents") as $k | $c[$k] | select(type == "object") | keys[] | select(test("^bridge-[a-z]+$")) | select(IN("bridge-pathfinder", "bridge-engineer", "bridge-inspector", "bridge-shield", "bridge-archivist", "bridge-scout") | not) | "\($k).\(.)"] | join(", ")' "$CFG")
[ -z "$OLDIDS" ] || echo "Settings for agents that this release does not have: $OLDIDS. Tell the user; \"Renamed agents\" in update-opencode.md says what to do."
```

Report the backup path to the user when one was created.

Then name to the user each agent that the block listed as gone, and what "Renamed agents" says for their version of OpenCode.

The `allye` entry intentionally has no headers or fixed OAuth client metadata.

### Once: from the old package name

The npm package was called `allye-opencode` until version 4.2.0. **A version above 4.2.0 under that name is not from Allye**, and an entry without a version can load one. The block above replaces the old entry where it stands, with its options, after the npm check of Step 2 and with a backup of the file; it needs no other step.

- An entry `allye-opencode@<version>` up to 4.2.0 is replaced without a question of its own.
- For an entry above 4.2.0 or without a version, the block stops and says that it is not from Allye. Show this warning to the user, and only after the user's yes to exactly that set `ALLYE_REPLACE` to the shown text and run the block again.
- OpenCode is older than 1.18.29, so nothing can be replaced yet: an `allye-opencode` entry without a version or above 4.2.0 is not safe to keep. The user pins it to its exact installed version, 4.2.0 or older, or removes it until OpenCode is updated.
- Something fails after the change: the backup is the way back. An old entry goes back only with its exact version, 4.2.0 or older, never without a version.

## Step 4: Authenticate

Restart OpenCode. Then the user runs in their own terminal:

```bash
opencode mcp auth allye
opencode mcp list
```

**On OpenCode 2, an empty first answer of `opencode mcp list` or `opencode plugin list`** means: wait a few seconds and run it again. "Connected" from `opencode mcp auth allye` proves only the sign-in; `opencode mcp list` must show `allye` as connected. A plugin that OpenCode could not fetch is only missing from `opencode plugin list`, without a message. Bridge needs `node` on the PATH that OpenCode sees. These lists can show keys in the entries of others, such as a token in an address: the user runs them in their own terminal and says only what stands there about Allye.

OpenCode owns discovery, client registration, token storage and refresh.

## Step 5: Confirm

Tell the user:

> Allye is configured for OpenCode:
> - the `allye` MCP server at `https://mcp.allye.app/mcp`, using native OAuth;
> - the `@allye/opencode@{version}` plugin, pinned to that release, which adds the Allye bootstrap and the Bridge skill (`/bridge <mode>`).
>
> Restart OpenCode to load the plugin. The agent identifies the repository's project with `project_resolve`; it asks for a team only when it needs to create a project and you have no default team.

## Live (optional)

Live shows the user in Allye what their OpenCode sessions are doing, lets them answer permissions and questions from Allye, and loads their pinned preferences in each new or compacted session. It is part of the `@allye/opencode` plugin; Steps 1 to 5 work without it. Offer it only when the user asks for it or when the [guided setup](setup-tools.md) sends you here. **Nothing is sent before the user has paired.** Before the user decides, tell them all the facts of "2. Tell and ask in OpenCode" in the [guided setup](setup-tools.md).

One short real run of OpenCode 2.6.7 showed pairing and the Live screen. Answering from Allye and loading the preferences worked there only with longer time limits than the plugin has; "No", "always" and typed answers from Allye were not observed.

**Do not offer it** in these cases; say why:

- OpenCode 1: Live needs OpenCode 2.6.7 or newer. Also not when OpenCode runs inside OpenBot, on Windows without WSL, or as a remote server on another computer.
- `bash`, `curl`, `jq`, or both `sha256sum` and `shasum` are missing: name the missing one.
- OpenCode does not know the command `/allye-hooks` after a restart: this version of the plugin has no Live.

### Pair

Only the user starts it. Never type or run the command, nor its script, for the user.

1. The user types `/allye-hooks pair`. It shows the device, the e-mail and the organization, and pairs only after the user's yes to them. An account can have 10 active devices, counted over all tools: with 10 already, pairing signs out the one that was unused for longest.
2. The user opens https://allye.app/hq/live. `/allye-hooks live status` shows the state without a network call.

The credential is only for this OpenCode: `hook-credential.json`, mode 0600, in `~/.local/share/allye/opencode` (under `XDG_DATA_HOME`, if that is set). Claude Code and Codex on the same computer keep their own. Never read or print this file.

### Know before you use it

- **Whoever is signed in to the user's Allye account can allow a command on this computer** while OpenCode asks for it. `/allye-hooks live activity off` stops only the texts and the answers.
- "Always" from Allye is kept for the project until the user removes it in OpenCode. It is offered only for web search, one skill or one type of helper, never for a command; do not count on it for websites in OpenCode 2.6.7. A "No" refuses every other request of the same step too.
- Allye offers a request for 100 seconds; OpenCode keeps asking. Allye's limits count for the person, across all tools: several unanswered requests of OpenCode can pause answering for Claude Code for some minutes, and the reverse.
- Closing the terminal ends no session, because OpenCode 2 keeps a service in the background. Allye ends a quiet one by itself.
- The pairing ends after 90 days, or after 30 days without use; then the user pairs again.

### Turn it off or remove it

`/allye-hooks live off` ends the open sessions in Allye once and then reports and answers nothing. **The pinned preferences still load until `unpair`.** `live on` goes on. To remove it, in this order:

1. `/allye-hooks live off`
2. `/allye-hooks unpair`
3. Revoke the device in Settings → Devices, because `unpair` deletes only the local files.
4. To remove Allye too: the `@allye/opencode` entry of `plugin` or `plugins`, after a copy of the file.

## Models per role

OpenCode takes a model per agent only from its own config: `agent.bridge-<crew agent>.model` in OpenCode 1, `agents.bridge-<crew agent>.model` in OpenCode 2, for example `agent.bridge-engineer.model` or `agents.bridge-engineer.model` for the Engineer, who builds the code. OpenCode 2 also reads the old key; with both for one agent, only the entry under `agents` counts. The agents are `bridge-pathfinder`, `bridge-engineer`, `bridge-inspector`, `bridge-shield`, `bridge-archivist` and `bridge-scout`. Entries under the ids of older releases still count in OpenCode 1 only: [Renamed agents](update-opencode.md#renamed-agents). The plugin sets none: without it, a subagent uses the current model, and Bridge shows the recommendation for you to set there. The list of models comes from `opencode models`; without a list, the current model is kept. To name a choice to Bridge, say so in the conversation ("use X for Shield", the role that checks security), or write it in `${XDG_CONFIG_HOME:-~/.config}/allye/bridge.json`. A choice under `harnesses.opencode` applies only in OpenCode:

```json
{"version": 1, "models": {"harnesses": {"opencode": {"roles": {"shield": "<provider>/<id>"}}}}}
```

Bridge asks, because it cannot pass it.

Words such as `current` and `strong`, one choice for all roles and saving from the chat are in the [Choose the model of each Bridge role](bridge-models.md).

## Organization skills

`./install.sh install opencode <skill>` (see the [README](../README.md#your-organizations-skills)) installs into `${XDG_CONFIG_HOME:-~/.config}/opencode/allye-skills`. An empty or relative `XDG_CONFIG_HOME` counts as unset. OpenCode does not discover this directory natively: the `@allye/opencode` plugin loads it (in OpenCode 1 through `skills.paths`, in OpenCode 2 skill by skill, with the same checks for each skill's folder and its `SKILL.md`) when it is a real directory (not a symlink) owned by you and not group- or world-writable. The installer refuses to install into a symlinked or group/world-writable one (fix with `chmod go-w <dir>`); it does not check ownership, so the plugin additionally ignores a directory that is not owned by you. When the install creates the directory, the installer prints a notice: restart OpenCode to load it.

- Edited copies: `./install.sh install opencode <skill> --reinstall` replaces your edited copy and keeps it at `~/.allye/backups/opencode/<skill>.allye.backup.<UTC ts>`. A copy of the same release on the same target is already installed (a no-op); older-release copies are updated, and copies recorded for another target (after a hostname or skills-path change) are reinstalled when unchanged, while an edited one needs `--reinstall`. Foreign or unmanaged folders are never touched.
- Leftovers: if the installer reports a `.allye-backup.<skill>.*` entry in the skills directory, an earlier run kept your edited folder there. Move it into `~/.allye/backups/opencode/` or delete it, then rerun.
- Any member with view access to a skill can install it. If the installer is too old for the API, upgrade the installer; there is nothing to ask an admin to reset. Until the allye-api PROD release the installer works only against HML. See the [README](../README.md#your-organizations-skills).
