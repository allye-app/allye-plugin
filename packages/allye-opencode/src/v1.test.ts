import { test } from "node:test"
import assert from "node:assert/strict"
import { RENAMED } from "./renamed-agents.ts"
import { version1 } from "./v1.ts"

const allye = (...tools: string[]) => tools.map((tool) => `mcp__plugin_allye_allye__${tool}`)
const crew = {
  bootstrap: "START",
  skillsDir: "/pkg/skills",
  agents: [
    { name: "bridge-engineer", description: "builds", tools: ["Read", "Edit", "Write", "Bash", "Skill", ...allye("tasks")], body: "read ${CLAUDE_PLUGIN_ROOT}/skills/bridge/roles/builder.md" },
    { name: "bridge-pathfinder", description: "plans", tools: ["Grep", "Glob", "WebFetch", "WebSearch"], body: "x" },
  ],
}
type Config = Record<string, any>
async function load(config: Config = {}) {
  const hooks = await version1(crew)({} as never)
  await hooks.config!(config as never)
  return config
}

// The literal values are those of release 3.5.0.
test("a helper has the entry of the 3.x releases", async () => {
  const { agent } = await load()
  assert.deepEqual(Object.keys(agent), ["bridge-engineer", "bridge-pathfinder"])
  assert.deepEqual(agent["bridge-engineer"], {
    description: "builds",
    mode: "subagent",
    prompt: "read /pkg/skills/bridge/roles/builder.md",
    permission: {
      "*": "deny",
      external_directory: { "*": "ask", "/pkg/skills/*": "allow" },
      read: { "*": "allow", "*.env": "deny", "*.env.*": "deny", "*.env.example": "allow" },
      list: "allow",
      edit: "allow",
      bash: "allow",
      skill: "allow",
      allye_tasks: "allow",
    },
  })
  assert.deepEqual(Object.entries(agent["bridge-pathfinder"].permission).slice(2), [["grep", "allow"], ["glob", "allow"], ["webfetch", "allow"], ["websearch", "allow"]])
})

test("the user's fields win, also under an old id, and the skill folder is added once", async () => {
  const [old] = [...RENAMED].find(([, now]) => now === "bridge-engineer")!
  const config = await load({ agent: { [old]: { model: "p/m" } }, skills: { paths: ["/mine"] } })
  assert.equal(config.agent["bridge-engineer"].model, "p/m")
  assert.equal(config.agent[old], undefined)
  await load(config)
  assert.deepEqual(config.skills.paths.filter((path: string) => path.startsWith("/pkg") || path === "/mine"), ["/mine", "/pkg/skills"])
})

test("the start text is added once", async () => {
  const hooks = await version1(crew)({} as never)
  const output = { system: ["other"] }
  for (let i = 0; i < 2; i++) await hooks["experimental.chat.system.transform"]!({} as never, output)
  assert.deepEqual(output.system, ["other", "START"])
})

test("a tool without a mapping stops the load", async () => {
  const hooks = await version1({ ...crew, agents: [{ name: "bridge-x", description: "", tools: ["Task"], body: "" }] })({} as never)
  await assert.rejects(async () => hooks.config!({} as never), /No OpenCode permission mapping for crew tool Task/)
})
