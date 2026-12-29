/** What both halves know about the Bridge crew: its agent files, as scripts/prepare.ts reads them, and the tools of a role. */
import { RENAMED } from "./renamed-agents.ts"

export type CrewAgent = { name: string; description: string; tools: readonly string[]; body: string }
/** What a half needs from the package. Passed in, so that a test needs no generated file. */
export type Crew = { bootstrap: string; agents: readonly CrewAgent[]; skillsDir: string }

// Claude Code names the tools of the plugin's MCP server like this in agents/*.md; OpenCode says allye_<tool>.
const MCP_PREFIX = "mcp__plugin_allye_allye__"
export const allyeTool = (tool: string) => (tool.startsWith(MCP_PREFIX) ? `allye_${tool.slice(MCP_PREFIX.length)}` : undefined)

/** The agent body names its role file under Claude Code's plugin variable; point it at this package. */
export const crewPrompt = (body: string, skillsDir: string) => body.replaceAll("${CLAUDE_PLUGIN_ROOT}/skills", () => skillsDir)

/** Claude Code tool -> the OpenCode 2 tools of that name's work, and the permission they ask. `write` and `patch` ask as `edit`. */
const OPENCODE_2: Record<string, { tools: readonly string[]; action: string }> = {
  Read: { tools: ["read"], action: "read" },
  Grep: { tools: ["grep"], action: "grep" },
  Glob: { tools: ["glob"], action: "glob" },
  Edit: { tools: ["edit", "patch"], action: "edit" },
  Write: { tools: ["write"], action: "edit" },
  Bash: { tools: ["shell"], action: "shell" },
  WebFetch: { tools: ["webfetch"], action: "webfetch" },
  WebSearch: { tools: ["websearch"], action: "websearch" },
  Skill: { tools: ["skill"], action: "skill" },
}

/** The exact names a role may use in OpenCode 2. A name that is not here is refused, also one OpenCode adds later. */
export type Role = { tools: ReadonlySet<string>; actions: ReadonlySet<string>; allye: readonly string[] }

function role(agent: CrewAgent): Role {
  const tools = new Set<string>()
  const actions = new Set<string>()
  const allye: string[] = []
  for (const tool of agent.tools) {
    const own = allyeTool(tool)
    if (own) {
      allye.push(own)
      tools.add(own)
      actions.add(own)
      continue
    }
    const known = OPENCODE_2[tool]
    if (!known) throw new Error(`No OpenCode 2 mapping for crew tool ${tool}`)
    for (const name of known.tools) tools.add(name)
    actions.add(known.action)
  }
  return { tools, actions, allye }
}

/** The role per agent id. An old id has no tool: in OpenCode 2 a setting under it would make an agent that may do everything. */
export function crewRoles(agents: readonly CrewAgent[]): ReadonlyMap<string, Role> {
  const none: Role = { tools: new Set(), actions: new Set(), allye: [] }
  return new Map([...[...RENAMED.keys()].map((id) => [id, none] as const), ...agents.map((agent) => [agent.name, role(agent)] as const)])
}
