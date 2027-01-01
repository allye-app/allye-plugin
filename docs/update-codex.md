# Allye — Codex CLI update guide

You are an AI agent helping the user update Allye for Codex CLI. Preserve unrelated MCP servers, credentials, skills and instructions.

## Step 1: Resolve the version

Repeat Step 0 of [install-codex.md](install-codex.md): the version the user named, else the latest release, validated and shown to the user before any change. Run Steps 1 to 3 in one shell session (they share `VERSION`, `ALLYE_TMP` and `TS`).

## Step 2: Update the Bridge skill

Repeat Step 2 of [install-codex.md](install-codex.md): download the release archive of that version and replace `~/.codex/skills/bridge*` with the `skills/bridge*` directories it contains. The git docs templates and the scripts docs-check, bridge-check, tracks and running are updated the same way (tracks and running as a pair), as are the model tables in `~/.codex/crew` with their resolver crew-models; a copy that is not Allye's (a foreign skill, templates, tables or script, or any symbolic link) is skipped with a message and left alone. Existing copies are backed up under `~/.allye/backups/codex/` first (a failed backup stops the step before anything is replaced); report the paths.

The same step moves the twelve crew skills of releases up to 2.18.0 to that backup folder, because each role is now one text inside the Bridge skill. Only Allye's own copies move, with any edits in them; a link, or a folder of the user with the same name, stays and is named in a `Kept` line. A second run finds nothing to move. To go back, name version 2.18.0 in Step 1: its crew skills are installed with it.

## Step 3: Update AGENTS.md

Repeat Step 3 of [install-codex.md](install-codex.md): it replaces only the Allye section between `<!-- allye:begin -->` and `<!-- allye:end -->` in `~/.codex/AGENTS.md`, keeping the user's own instructions, after backing the file up. Older versions installed an unmarked Allye section, including an Allye workflow section (handovers, workflow skills such as `sandbox` or `allye-product-planning`); the script shows it and changes nothing until the user confirms its removal. Malformed or duplicated markers are refused the same way as in the install guide, with the file unchanged.

## Step 4: Verify the MCP entry

Run the first block of Step 1 of [install-codex.md](install-codex.md); it shows no values. The entry must be named `allye`, point to `https://mcp.allye.app/mcp`, and have no fixed headers or OAuth client metadata. Something else: ask as that step says. Replace only this entry, only after the user's yes to exactly that, and then run `codex mcp login allye`.

## Live, if it is installed

Skip this part when the plugin `allye-live` is not installed; the block says so. Codex keeps the marketplace on the release it was added with, so it is taken out and added again. **The pairing stays**: it is in the plugin's data folder, `~/.codex/plugins/data/allye-live-allye-marketplace`. Never delete that folder in an update, and never run `unpair` for it. That the pairing data survives this step was [seen with an imitated Allye](spikes/live-codex.md), and not observed after a real pairing.

```bash
: "${VERSION:?run Step 1 first}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid VERSION" >&2; return 1 2>/dev/null || exit 1; }
allye_live() {
  local FROM
  [ -d "${CODEX_HOME:-$HOME/.codex}/plugins/cache/allye-marketplace/allye-live" ] || { echo "Live is not installed; nothing to update."; return 0; }
  FROM=$(codex plugin marketplace list --json 2>/dev/null | jq -er '[.marketplaces[] | select(.name == "allye-marketplace")] | if length == 0 then "none" else (.[0].marketplaceSource.source // "unknown" | sub("[.]git$"; "")) end' 2>/dev/null) || FROM=unknown
  case "$FROM" in
    none) ;;
    https://github.com/devshire-inc/allye-plugin) codex plugin marketplace remove allye-marketplace || return 1 ;;
    *) echo "allye-marketplace comes from another source, or that cannot be read; Live is unchanged." >&2; return 1 ;;
  esac
  codex plugin marketplace add devshire-inc/allye-plugin --ref "v$VERSION" && codex plugin add allye-live@allye-marketplace ||
    { echo "The installed Live plugin is still the old one. Run this block again." >&2; return 1; }
}
allye_live || echo "Live was not updated." >&2
unset -f allye_live
```

- Another source: change nothing and ask the user. Only for the address that Allye had before, see "Once: the marketplace of the old address" below.
- **The plugin has its own version**, which changes only when its content changes; `codex plugin add` names it in the folder that it prints. The same version as before: nothing to review. A new one: Codex asks the user to review the hooks again, in the next conversation or with `/hooks`; until then nothing is sent and no preferences load. The user does that, never you.

### Once: the marketplace of the old address

The plugin moved from `allye-app/allye-plugin` to `devshire-inc/allye-plugin`. A marketplace that was added before the move still names the old address, so the block above calls it another source and changes nothing. After the user's yes, run this block once, in the same shell session. It takes out only a marketplace with exactly the old address, then adds the new one and installs Live again. **The pairing stays**, as above: never delete the plugin's data folder and never run `unpair` for it.

```bash
: "${VERSION:?run Step 1 first}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid VERSION" >&2; return 1 2>/dev/null || exit 1; }
allye_move() {
  local FROM LIVE=
  FROM=$(codex plugin marketplace list --json 2>/dev/null | jq -er '.marketplaces[] | select(.name == "allye-marketplace") | .marketplaceSource.source // empty | sub("[.]git$"; "")' 2>/dev/null) || FROM=
  [ "$FROM" = https://github.com/allye-app/allye-plugin ] || { echo "allye-marketplace does not come from the old address, or that cannot be read; nothing changed." >&2; return 1; }
  [ -d "${CODEX_HOME:-$HOME/.codex}/plugins/cache/allye-marketplace/allye-live" ] && LIVE=1
  codex plugin marketplace remove allye-marketplace || { echo "The old marketplace is still there." >&2; return 1; }
  [ -n "$LIVE" ] || { echo "The old marketplace is gone. Live was not installed, so nothing is added."; return 0; }
  codex plugin marketplace add devshire-inc/allye-plugin --ref "v$VERSION" && codex plugin add allye-live@allye-marketplace ||
    { echo "The old marketplace is gone, but Live was not installed again. Run the block under Install of Live in install-codex.md." >&2; return 1; }
}
allye_move
unset -f allye_move
```

What stands above about a new version and the review of its hooks holds here too. From then on the block above updates Live.

## Step 5: Confirm

> Allye updated for Codex. Start a new Codex session to use the new bootstrap and Bridge.
