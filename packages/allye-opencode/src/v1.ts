/** The OpenCode 1 half (1.18.29 or newer): the same behavior as the 3.x releases. */
import type { Plugin } from "@opencode-ai/plugin"
import { join } from "node:path"
import { registerCrew, type AgentConfig } from "./renamed-agents.ts"
import { allyeTool, crewPrompt, type Crew } from "./roles.ts"
import { mergeSkillsPaths, skillsPaths } from "./skills-paths.ts"

// Claude Code tool names (agents/*.md) -> OpenCode 1 permission keys.
const TOOL_PERMISSIONS: Record<string, string[]> = {
  Read: ["read", "list"],
  Grep: ["grep"],
  Glob: ["glob"],
  Edit: ["edit"],
  Write: ["edit"],
  Bash: ["bash"],
  WebFetch: ["webfetch"],
  WebSearch: ["websearch"],
  Skill: ["skill"],
}

type Action = "allow" | "ask" | "deny"
type Permission = Record<string, Action | Record<string, Action>>
type AgentEntry = { description: string; mode: "subagent"; prompt: string; permission: Permission }
type SkillsConfig = { skills?: { paths?: string[]; urls?: string[] } }

/**
 * Deny every tool, then allow exactly the role's tools: OpenCode applies the last
 * matching rule, and agent rules come after its defaults. Two defaults the
 * wildcard would otherwise clobber are restored: `.env` files stay unreadable,
 * and paths outside the project ask first, except the bundled skill with the role files.
 */
function crewPermission(tools: readonly string[], skillsDir: string): Permission {
  const permission: Permission = {
    "*": "deny",
    external_directory: { "*": "ask", [join(skillsDir, "*")]: "allow" },
  }
  for (const tool of tools) {
    const own = allyeTool(tool)
    if (own) {
      permission[own] = "allow"
      continue
    }
    const keys = TOOL_PERMISSIONS[tool]
    if (!keys) throw new Error(`No OpenCode permission mapping for crew tool ${tool}`)
    for (const key of keys) permission[key] = "allow"
  }
  if (permission.read === "allow") permission.read = { "*": "allow", "*.env": "deny", "*.env.*": "deny", "*.env.example": "allow" }
  return permission
}

function crewAgents({ agents, skillsDir }: Crew): Record<string, AgentEntry> {
  return Object.fromEntries(
    agents.map((agent) => [
      agent.name,
      {
        description: agent.description,
        mode: "subagent" as const,
        prompt: crewPrompt(agent.body, skillsDir),
        permission: crewPermission(agent.tools, skillsDir),
      },
    ]),
  )
}

export const version1 = (crew: Crew): Plugin => async () => ({
  config: async (config) => {
    const target = config as typeof config & SkillsConfig
    target.skills = { ...target.skills, paths: mergeSkillsPaths(target.skills?.paths, skillsPaths(crew.skillsDir)) }
    // Fields the user sets on a crew agent in opencode.json, also under its old id, win over the bundled defaults.
    registerCrew(target as AgentConfig, crewAgents(crew))
  },
  "experimental.chat.system.transform": async (_input, output) => {
    if (!output.system.includes(crew.bootstrap)) output.system.push(crew.bootstrap)
  },
})
