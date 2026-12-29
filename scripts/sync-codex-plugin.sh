#!/bin/bash
# Copies the shared hook scripts into the Codex plugin (packages/allye-codex), which Codex installs as a folder of its own.
# Run after editing one of them in hooks/, then give the plugin a new version: test/test-codex-plugin.mjs fails while a copy
# is stale or the content changed under the same version. hooks/live-answer.sh is never copied: nothing is answered in Codex.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$ROOT/packages/allye-codex/hooks"
mkdir -p "$DEST/lib"
for f in live-report.sh allye-hooks.sh session-preferences.sh lib/credential.sh; do
  cp -p "$ROOT/hooks/$f" "$DEST/$f"
done
echo "synced packages/allye-codex/hooks"
