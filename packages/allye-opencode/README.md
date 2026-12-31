# allye-opencode

An [OpenCode](https://opencode.ai) plugin for [Allye](https://allye.app). Version 4.0.0 or newer runs in OpenCode 2.6.7 or newer and in OpenCode 1.18.29 to 1.x; for an older OpenCode 1 use 3.5.0, the last 3.x release. It:

- registers the **Bridge** skill (`/bridge <mode>`) bundled in this package, and the valid [skills of your organization](https://github.com/devshire-inc/allye-plugin/blob/main/docs/install-opencode.md#organization-skills);
- registers the six Bridge crew subagents (`bridge-archivist`, `bridge-engineer`, `bridge-inspector`, `bridge-pathfinder`, `bridge-scout`, `bridge-shield`), each reading its role file (`skills/bridge/roles/`) with permissions limited to its role. Fields you set for the same agent name in `opencode.json` take precedence; in OpenCode 2 they cannot give a subagent a tool outside its role. Settings under the five ids of older releases apply to the new ones in OpenCode 1 only: in OpenCode 2 rename them ([Renamed agents](https://github.com/devshire-inc/allye-plugin/blob/main/docs/update-opencode.md#renamed-agents));
- adds the shared Allye bootstrap to the system prompt, so the agent knows the Allye MCP (`projects`, `epics`, `specs`, `tasks`, `team`) and Bridge are available;
- in OpenCode 2, after you paired it, shows your sessions in Allye Live, lets you answer permissions and questions from Allye, and loads your pinned preferences (see "Live" below).

The Allye MCP server is configured separately in `opencode.json`; OpenCode owns its OAuth credentials and refresh. The plugin never reads tokens.

## Installation

Follow the main repository's guide: [docs/install-opencode.md](https://github.com/devshire-inc/allye-plugin/blob/main/docs/install-opencode.md). Manually, add the plugin and the server to your OpenCode config:

```json
{
  "mcp": { "allye": { "type": "remote", "url": "https://mcp.allye.app/mcp", "enabled": true } },
  "plugin": ["allye-opencode@<version>"]
}
```

Both versions of OpenCode read these keys, so the entry stays the same when you move from 1 to 2.

## Live (OpenCode 2 only, optional)

Nothing is sent or loaded until you type `/allye-hooks pair`, see the account and organization and say yes. It needs `bash`, `curl`, `jq` and `sha256sum` or `shasum`; Windows needs WSL.

| Command | What it does |
|---|---|
| `/allye-hooks pair` | connects this OpenCode to your account |
| `/allye-hooks live status` | shows the state, without a network call |
| `/allye-hooks live activity off` | no short texts, and so no answering from Allye |
| `/allye-hooks live off` | no reporting and no answering; preferences still load |
| `/allye-hooks unpair` | deletes the local credential; then revoke the device in Allye → Settings → Devices |

**Whoever is signed in to your Allye account can allow a command on this computer** while OpenCode asks for it. Prompts, answers, commands, file contents and full paths are not sent; short texts that the agent wrote and the session title are, cleaned on your computer on a best-effort basis.

- "Yes, always allow" is offered only for web search, one skill or one type of helper. It is not offered for websites on OpenCode 2.6.7.
- Every edit made with the patch tool is asked at high risk.
- On a slow connection a request or the preferences can be missed without a message; OpenCode goes on asking by itself. A request has 2 seconds to open.
- Seen in one real run of OpenCode 2.6.7, partly with longer time limits than the plugin has: [what was and was not observed](https://github.com/devshire-inc/allye-plugin/blob/main/docs/spikes/live-opencode.md).

What is sent and what can be answered: [Live session reporting](https://github.com/devshire-inc/allye-plugin/blob/main/docs/live-reporting.md#opencode). Setup and removal: [guide](https://github.com/devshire-inc/allye-plugin/blob/main/docs/install-opencode.md#live-optional).

## Development

One default export holds both halves: `server` for OpenCode 1 (`src/v1.ts`) and `setup` for OpenCode 2 (`src/v2.ts`). The OpenCode packages are only needed for types; `dist/index.js` holds none of their code. The OpenCode 1 half stays until version 1 has had no release for six months. What was seen in a real OpenCode, and what was not: [docs/spikes/opencode-2.md](https://github.com/devshire-inc/allye-plugin/blob/main/docs/spikes/opencode-2.md).

The package is built from the repository's single sources: `bootstrap/allye.md`, `skills/bridge` and `agents/bridge-*.md`. `bun run build` copies them in, with the Live scripts of `hooks/` (`scripts/prepare.ts`), and bundles `dist/index.js`; `bun run typecheck` runs the same preparation and `tsc --noEmit`.
