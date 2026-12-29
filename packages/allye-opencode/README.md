# allye-opencode

An [OpenCode](https://opencode.ai) plugin for [Allye](https://allye.app). Version 4.0.0 or newer runs in OpenCode 2.6.7 or newer and in OpenCode 1.18.29 to 1.x; for an older OpenCode 1 use 3.5.0, the last 3.x release. It:

- registers the **Bridge** skill (`/bridge <mode>`) bundled in this package, and the valid [skills of your organization](https://github.com/allye-app/allye-plugin/blob/main/docs/install-opencode.md#organization-skills);
- registers the six Bridge crew subagents (`bridge-archivist`, `bridge-engineer`, `bridge-inspector`, `bridge-pathfinder`, `bridge-scout`, `bridge-shield`), each reading its role file (`skills/bridge/roles/`) with permissions limited to its role. Fields you set for the same agent name in `opencode.json` take precedence; in OpenCode 2 they cannot give a subagent a tool outside its role. Settings under the five ids of older releases apply to the new ones in OpenCode 1 only: in OpenCode 2 rename them ([Renamed agents](https://github.com/allye-app/allye-plugin/blob/main/docs/update-opencode.md#renamed-agents));
- adds the shared Allye bootstrap to the system prompt, so the agent knows the Allye MCP (`projects`, `epics`, `specs`, `tasks`, `team`) and Bridge are available.

The Allye MCP server is configured separately in `opencode.json`; OpenCode owns its OAuth credentials and refresh. The plugin never reads tokens.

## Installation

Follow the main repository's guide: [docs/install-opencode.md](https://github.com/allye-app/allye-plugin/blob/main/docs/install-opencode.md). Manually, add the plugin and the server to your OpenCode config:

```json
{
  "mcp": { "allye": { "type": "remote", "url": "https://mcp.allye.app/mcp", "enabled": true } },
  "plugin": ["allye-opencode@<version>"]
}
```

Both versions of OpenCode read these keys, so the entry stays the same when you move from 1 to 2.

## Development

One default export holds both halves: `server` for OpenCode 1 (`src/v1.ts`) and `setup` for OpenCode 2 (`src/v2.ts`). The OpenCode packages are only needed for types; `dist/index.js` holds none of their code. The OpenCode 1 half stays until version 1 has had no release for six months. What was seen in a real OpenCode, and what was not: [docs/spikes/opencode-2.md](https://github.com/allye-app/allye-plugin/blob/main/docs/spikes/opencode-2.md).

The package is built from the repository's single sources: `bootstrap/allye.md`, `skills/bridge` and `agents/bridge-*.md`. `bun run build` copies them in (`scripts/prepare.ts`) and bundles `dist/index.js`; `bun run typecheck` runs the same preparation and `tsc --noEmit`.
