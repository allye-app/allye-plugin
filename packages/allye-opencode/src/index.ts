/**
 * Allye OpenCode plugin, one package for OpenCode 1 (`server`) and OpenCode 2 (`setup`).
 *
 * - Registers the Bridge skill bundled in this package and the organization's
 *   skills, so `/bridge <mode>` is available without copying files.
 * - Registers the Bridge crew as subagents (`bridge-<role>`), generated from
 *   the repository's agents/*.md: each reads its role file from the bundled
 *   skill and may use only the tools of its role.
 * - Adds the shared Allye bootstrap (bootstrap/allye.md) to the system prompt.
 *
 * The Allye MCP server itself is configured in opencode.json; OpenCode owns
 * its OAuth credentials and refresh. This plugin never reads tokens.
 */
import { fileURLToPath } from "node:url"
import { AGENTS } from "./agents.generated"
import { BOOTSTRAP } from "./bootstrap.generated"
import type { Crew } from "./roles.ts"
import { version1 } from "./v1.ts"
import { version2 } from "./v2.ts"

// dist/index.js -> ../skills (copied by scripts/prepare.ts at build time)
const crew: Crew = { bootstrap: BOOTSTRAP, agents: AGENTS, skillsDir: fileURLToPath(new URL("../skills", import.meta.url)) }

// Nothing else is exported: OpenCode 1 treats every export of this module as a plugin.
export default { id: "allye", server: version1(crew), setup: version2(crew) }
