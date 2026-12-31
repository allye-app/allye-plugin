# Allye Live for Codex

A small Codex plugin, `allye-live`. After you trust its hooks and pair this Codex with your Allye account, your sessions appear in [Allye Live](https://allye.app/hq/live), and each new, cleared or compacted session starts with the preferences you pinned in Allye. It needs Codex 0.180.0 or newer, `bash`, `curl`, `jq` and `sha256sum` or `shasum`.

- **Nothing is sent before you pair.** Only you start the pairing: call the skill `allye-hooks` with `pair`.
- **Nothing can be answered from Allye.** No hook of this plugin answers, blocks or changes a permission in Codex.
- **It does not bring** the Allye tools or Bridge. Those have their own install.

Install, update and remove: [guide for Codex](https://github.com/devshire-inc/allye-plugin/blob/main/docs/install-codex.md#live-optional). What is sent and what never is: [Live session reporting](https://github.com/devshire-inc/allye-plugin/blob/main/docs/live-reporting.md#codex).

The scripts in `hooks/` are copies of the ones in the repository's `hooks/` folder, made by `scripts/sync-codex-plugin.sh`. Any change in this folder needs a new version in `.codex-plugin/plugin.json`, because Codex asks you to review the hooks again whenever the content changes.
