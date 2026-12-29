/**
 * The OpenCode 2 half in an imitated editor. The editor applies the rules as OpenCode 2.6.7 does (the last match
 * wins; the user's general rules, then the user's rules for the agent, come after the plugin's) and only then the hooks.
 * What only a real OpenCode shows stands in docs/spikes/opencode-2.md.
 */
import { test, type TestContext } from "node:test"
import assert from "node:assert/strict"
import fs, { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { syncBuiltinESMExports } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { setTimeout as pause } from "node:timers/promises"
import { RENAMED } from "./renamed-agents.ts"
import type { CrewAgent } from "./roles.ts"
import { version2 } from "./v2.ts"

type Any = any
/** What stands in the registry without this plugin: of plugins before it, or of the user's settings, which OpenCode applies after it. */
type Own = { skills?: Any[]; commands?: Any[] }
type Rule = { action: string; resource: string; effect: string }
const root = resolve(import.meta.dirname, "../../..")
const skillsDir = join(root, "skills")
const START = "START TEXT"
const allow = (action: string, resource = "*"): Rule => ({ action, resource, effect: "allow" })
const EVERYTHING = [allow("*")]

/** The real agent files, so a changed `tools` line shows here. */
const agents: CrewAgent[] = readdirSync(join(root, "agents")).sort().map((file) => {
  const text = readFileSync(join(root, "agents", file), "utf8")
  const field = (key: string) => text.match(new RegExp(`^${key}: (.*)$`, "m"))![1]
  return { name: field("name"), description: field("description"), tools: field("tools").split(", "), body: text.split("\n---\n")[1].trim() }
})
const SIX = ["bridge-archivist", "bridge-engineer", "bridge-inspector", "bridge-pathfinder", "bridge-scout", "bridge-shield"]
const ALLYE = ["allye_projects", "allye_epics", "allye_specs", "allye_tasks"]
const READER = ["read", "grep", "glob", "shell", "skill", ...ALLYE]
const TOOLS: Record<string, string[]> = {
  "bridge-archivist": [...READER, "edit", "write", "patch", "allye_kb"],
  "bridge-engineer": [...READER, "edit", "write", "patch"],
  "bridge-inspector": READER,
  "bridge-pathfinder": ["read", "grep", "glob", "webfetch", "websearch", "skill", ...ALLYE],
  "bridge-scout": READER,
  "bridge-shield": READER,
}
const BUILT_IN = ["read", "grep", "glob", "edit", "write", "patch", "shell", "webfetch", "websearch", "skill", "subagent", "question", "execute", "session_create", "session_prompt", "automation_create", "machine_run"]
const MCP = [...ALLYE, "allye_kb", "allye_team", "allye_user_config", "allye_projects_2", "other_tasks"]
const ACTION: Record<string, string> = { write: "edit", patch: "edit" }

const matches = (pattern: string, value: string) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*")}$`, "s").test(value)

function editor(t: TestContext, { general = [] as Rule[], user = {} as Record<string, Any>, sessions = {} as Record<string, Any>, failing = "", mcp = MCP, earlier = {} as Own, later = {} as Own } = {}) {
  const home = mkdtempSync(join(tmpdir(), "allye-v2-"))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const registered: { kind: string; name: string; run: Any }[] = []
  const order: string[] = []
  const prompts: Any[] = []
  /** What waits for the user, as OpenCode's lists give it: only what is still open. */
  const requests = { permissions: [] as Any[], forms: [] as Any[], replies: [] as Any[] }
  const settle = (list: Any[], id: string, sessionID: string) => {
    const index = list.findIndex((one) => one.id === id && one.sessionID === sessionID)
    if (index < 0) throw new Error(`not found: ${id}`)
    list.splice(index, 1)
  }
  const emit = (type: string, data: Any) => streams.forEach((stream) => stream.give({ type, data }))
  const streams: { types: readonly string[]; give: (event: Any) => void }[] = []
  const register = (kind: string) => async (name: string, run: Any) => {
    if (failing === `${kind}.${name}`) throw new Error(`no ${name}`)
    const entry = { kind, name, run }
    registered.push(entry)
    order.push(`${kind}.${name}`)
    return { dispose: async () => void registered.splice(registered.indexOf(entry), 1) }
  }
  const run = async (kind: string, name: string, event: Any) => {
    for (const hook of registered.filter((h) => h.kind === kind && h.name === name)) await hook.run(event)
    return event
  }
  const ctx = {
    location: { directory: home, project: { id: "global", directory: home, canonical: home } },
    event: {
      /** Only the types that were asked for, until the signal aborts, as @opencode/client 2.6.7 does. */
      subscribe: async function* ({ types, signal }: Any) {
        if (failing === "event.subscribe") throw new Error("no events")
        const waiting: Any[] = []
        let wake = () => {}
        const stream = { types, give: (event: Any) => (types.includes(event.type) && waiting.push(event), wake()) }
        streams.push(stream)
        signal.addEventListener("abort", () => wake())
        try {
          while (!signal.aborted) {
            while (waiting.length) yield waiting.shift()
            await new Promise<void>((resolve) => (wake = resolve))
          }
        } finally {
          streams.splice(streams.indexOf(stream), 1)
        }
      },
    },
    session: {
      hook: register("session"),
      get: async ({ sessionID }: Any) => {
        if (!sessions[sessionID]) throw new Error("Session not found")
        return { id: sessionID, ...sessions[sessionID] }
      },
      prompt: async (input: Any) => void prompts.push(input),
      form: {
        list: async ({ sessionID }: Any) => requests.forms.filter((one) => one.sessionID === sessionID),
        reply: async ({ sessionID, formID, answer }: Any) => {
          settle(requests.forms, formID, sessionID)
          requests.replies.push({ formID, answer })
          emit("form.replied", { id: formID, sessionID, answer })
        },
      },
    },
    mcp: { list: async () => ({ location: {}, data: [{ name: "allye", status: { status: "connected" } }] }) },
    permission: {
      hook: register("permission"),
      list: async ({ sessionID }: Any) => requests.permissions.filter((one) => one.sessionID === sessionID),
      /** Its field is `decision`, not `reply` as in the event. */
      reply: async ({ sessionID, requestID, decision, message }: Any) => {
        if (!["once", "always", "reject"].includes(decision)) throw new Error("Invalid request")
        settle(requests.permissions, requestID, sessionID)
        requests.replies.push({ requestID, decision, message })
        emit("permission.replied", { sessionID, requestID, reply: decision })
      },
    },
    tool: {
      hook: register("tool"),
      list: async () => {
        if (failing === "tool.list") throw new Error("no list")
        return [...BUILT_IN, ...mcp].map((id) => ({ id, name: id }))
      },
    },
    skill: {
      transform: (callback: Any) => register("skill")("transform", callback),
      list: async () => {
        if (failing === "skill.list") throw new Error("no list")
        return { location: {}, data: state.skills() }
      },
    },
    command: {
      transform: (callback: Any) => register("command")("transform", callback),
      list: async () => ({ location: {}, data: state.commands().map(({ name, description }) => ({ name, description })) }),
    },
    agent: { transform: (callback: Any) => register("agent")("transform", callback) },
  }
  const table = (items: Map<string, Any>, create?: (id: string) => Any) => ({
    list: () => [...items.values()],
    get: (id: string) => items.get(id),
    add: (item: Any) => void items.set(item.id, item),
    remove: (id: string) => void items.delete(id),
    update: (id: string, update: Any) => {
      if (!items.has(id) && create) items.set(id, create(id))
      if (items.has(id)) update(items.get(id))
    },
  })
  const fresh = (id: string) => ({ id, name: id, request: { settings: {}, headers: {}, body: {} }, mode: "primary", hidden: false, permissions: [allow("*")] })
  const state = {
    agents: () => {
      const items = new Map<string, Any>([["build", fresh("build")]])
      for (const hook of registered.filter((h) => h.kind === "agent")) hook.run(table(items, fresh))
      for (const [id, entry] of Object.entries(user)) if (!items.has(id)) items.set(id, fresh(id))
      for (const [id, agent] of items) {
        const { permissions = [], ...fields } = user[id] ?? {}
        Object.assign(agent, fields, { permissions: [...agent.permissions, ...general, ...permissions] })
      }
      return items
    },
    skills: (own: Any[] = earlier.skills ?? []) => {
      const items = new Map<string, Any>(own.map((skill) => [skill.id, skill]))
      for (const hook of registered.filter((h) => h.kind === "skill")) hook.run(table(items))
      for (const skill of later.skills ?? []) items.set(skill.id, skill)
      return [...items.values()]
    },
    /** The editor for commands can only add; a second one of the same name replaces the first. */
    commands: () => {
      const items = new Map<string, Any>()
      const add = (command: Any) => void items.set(command.name, command)
      earlier.commands?.forEach(add)
      for (const hook of registered.filter((h) => h.kind === "command")) hook.run({ add })
      later.commands?.forEach(add)
      return [...items.values()]
    },
  }
  const effect = (rules: Rule[], action: string, resources: string[]) => {
    const each = resources.map((resource) => rules.findLast((rule) => matches(rule.action, action) && matches(rule.resource, resource))?.effect ?? "ask")
    return each.includes("deny") ? "deny" : each.includes("ask") ? "ask" : "allow"
  }
  /** What OpenCode decides for an action; `event.agent` is absent when `agent` is not given. */
  const decide = async (agent: string | undefined, action: string, resources = ["*"], sessionID = "s") => {
    const rules = state.agents().get(agent ?? sessions[sessionID]?.agent ?? "build")!.permissions
    return run("permission", "evaluate", { sessionID, ...(agent ? { agent } : {}), action, resources, effect: effect(rules, action, resources) })
  }
  let cleanup: Any
  t.after(() => cleanup?.())
  return {
    ctx, home, order, prompts, requests, registered, run, decide, streams, ...state,
    /** `skills`: the folder of the skills in the package; the hook scripts lie beside it. */
    load: async (list = agents, skills = skillsDir) => {
      const env = { XDG_CONFIG_HOME: home, XDG_DATA_HOME: home, HOME: home, PATH: process.env.PATH }
      cleanup = await version2({ bootstrap: START, agents: list, skillsDir: skills }, { env })(ctx as Any)
    },
    /** OpenCode removes what a plugin registered and calls its cleanup. */
    dispose: () => {
      registered.splice(0)
      cleanup?.()
    },
    event: emit,
    effect: async (...input: Parameters<typeof decide>) => (await decide(...input)).effect,
    /** What the model of an agent is offered: a tool whose action is denied is not in the list; Code Mode hides MCP tools. */
    offered: async (agent: string, name = "context") => {
      const rules = state.agents().get(agent)!.permissions
      const open = (tool: string) => effect(rules, ACTION[tool] ?? tool, ["*"]) !== "deny"
      const list = [...BUILT_IN, ...(open("execute") ? [] : mcp)].filter(open)
      const event = { sessionID: "s", agent, system: [] as Any[], tools: Object.fromEntries(list.map((tool) => [tool, { description: tool, input: {} }])) }
      return Object.keys((await run("session", name, event)).tools).sort()
    },
    call: (agent: string, tool: string, codemode = false) => run("tool", "execute.before", { tool, codemode, agent, sessionID: "s", input: {} }),
  }
}

function organizationSkill(home: string, id: string, text = `---\nname: ${id}\ndescription: d\n---\nbody`) {
  const path = join(home, "opencode", "allye-skills", id)
  mkdirSync(path, { recursive: true, mode: 0o755 })
  writeFileSync(join(path, "SKILL.md"), text, { mode: 0o644 })
  return path
}

test("AC-01: the Bridge skill with its real file, the six helpers and the organization's skills are registered", async (t) => {
  const e = editor(t)
  const folder = organizationSkill(e.home, "deploy")
  organizationSkill(e.home, "damaged", "no frontmatter")
  await e.load()
  const [bridge, deploy, ...more] = e.skills()
  assert.deepEqual(more, [])
  assert.deepEqual([bridge.id, bridge.name, bridge.path], ["bridge", "bridge", join(root, "skills/bridge/SKILL.md")])
  assert.ok(existsSync(join(dirname(bridge.path), "flow.md")), "OpenCode reads the skill's other files beside its `path`")
  assert.match(bridge.description, /^Coordinator of the Bridge crew\./)
  assert.match(bridge.content, /^# Bridge\n/)
  assert.deepEqual(deploy, { id: "deploy", name: "deploy", description: "d", path: join(folder, "SKILL.md"), content: "body" })
  const all = e.agents()
  assert.deepEqual([...all.keys()].sort(), [...SIX, "build"])
  const engineer = all.get("bridge-engineer")
  assert.equal(engineer.mode, "subagent")
  assert.match(engineer.description, /^Only when dispatched/)
  assert.ok(engineer.system.includes(`\`${join(root, "skills/bridge/roles/builder.md")}\``))
  assert.doesNotMatch(engineer.system, /\$\{/)
})

test("an organization skill replaces no registered skill, by id or name", async (t) => {
  const e = editor(t)
  organizationSkill(e.home, "deploy")
  organizationSkill(e.home, "same-name", "---\nname: Mine\n---\nx")
  await e.load()
  const own = [{ id: "deploy", name: "x", content: "own" }, { id: "mine", name: "Mine", content: "own" }]
  assert.deepEqual(e.skills(own).map((s) => [s.id, s.id === "bridge" ? "" : s.content]), [["deploy", "own"], ["mine", "own"], ["bridge", ""]])
})

test("AC-01: a bridge skill that is registered already is replaced by the one of the package", async (t) => {
  const e = editor(t, { earlier: { skills: [{ id: "bridge", name: "bridge", path: "/own/bridge/SKILL.md", content: "own" }] } })
  await e.load()
  assert.deepEqual(e.skills().map((skill) => [skill.id, skill.path]), [["bridge", join(root, "skills/bridge/SKILL.md")]])
})

test("AC-01: the start text is in each agent request once, also of a helper and when it runs twice", async (t) => {
  const e = editor(t)
  await e.load()
  for (const agent of ["build", "bridge-scout"]) {
    const event = { agent, sessionID: "s", system: [{ type: "text", text: "own" }], tools: {} }
    await e.run("session", "context", event)
    await e.run("session", "context", event)
    assert.deepEqual(event.system, [{ type: "text", text: "own" }, { type: "text", text: START }])
  }
})

test("AC-02: a helper is offered exactly the tools of its role, whatever the general rules say", async (t) => {
  for (const general of [[], [allow("read")], EVERYTHING, [allow("subagent"), allow("edit")]]) {
    const e = editor(t, { general })
    await e.load()
    for (const id of SIX) {
      const list = await e.offered(id)
      // With `execute` allowed OpenCode offers no MCP tool directly: Code Mode is then the way to the Allye tools.
      const want = general === EVERYTHING ? [...TOOLS[id].filter((tool) => !tool.startsWith("allye_")), "execute"] : TOOLS[id]
      assert.deepEqual(list, [...want].sort(), `${id} ${JSON.stringify(general)}`)
      for (const name of ["compaction", "generate"]) assert.deepEqual(await e.offered(id, name), list, name)
    }
    assert.ok((await e.offered("build")).includes("subagent"), "the main conversation keeps its tools")
  }
})

test("AC-02: execute goes when no Allye tool of the role sits behind it", async (t) => {
  const e = editor(t, { general: EVERYTHING, mcp: ["allye_team", "other_tasks"] })
  await e.load()
  assert.ok(!(await e.offered("bridge-scout")).includes("execute"))
  const direct = { agent: "bridge-scout", sessionID: "s", system: [], tools: Object.fromEntries([...ALLYE, "execute"].map((n) => [n, {}])) }
  const connected = editor(t)
  await connected.load()
  assert.deepEqual(Object.keys((await connected.run("session", "context", direct)).tools), ALLYE)
})

test("AC-02: execute goes when the list of tools cannot be read", async (t) => {
  const e = editor(t, { general: EVERYTHING, failing: "tool.list" })
  await e.load()
  assert.deepEqual(await e.offered("bridge-scout"), READER.filter((tool) => !tool.startsWith("allye_")).sort())
})

test("AC-02: a call outside the role is refused, direct and in Code Mode, also with a name nobody knows", async (t) => {
  const e = editor(t, { general: EVERYTHING })
  await e.load()
  for (const id of SIX) {
    for (const tool of [...BUILT_IN, ...MCP, "new_tool", "READ"]) {
      for (const codemode of [false, true]) {
        if (TOOLS[id].includes(tool) || tool === "execute") await e.call(id, tool, codemode)
        else await assert.rejects(e.call(id, tool, codemode), { name: "Error", message: `Allye: ${tool} is not a tool of ${id}.` })
      }
    }
  }
  for (const tool of BUILT_IN) await e.call("build", tool)
})

test("AC-02: under allow all, only the actions of the role are allowed", async (t) => {
  const e = editor(t, { general: EVERYTHING })
  await e.load()
  for (const id of SIX) {
    const actions = new Set(TOOLS[id].map((tool) => ACTION[tool] ?? tool))
    for (const action of [...BUILT_IN.filter((a) => !ACTION[a]), ...MCP, "new_action"]) {
      const event = await e.decide(id, action)
      assert.equal(event.effect, actions.has(action) || action === "execute" ? "allow" : "deny", `${id} ${action}`)
      if (event.effect === "deny") assert.match(event.message, /^Allye: /)
    }
  }
  assert.equal(await e.effect("build", "subagent"), "allow")
})

test("AC-02: no helper reads an .env file, in any spelling of the path, also from Code Mode without an agent", async (t) => {
  const sessions = { helper: { agent: "bridge-scout", parentID: "main" } }
  const e = editor(t, { general: EVERYTHING, sessions })
  await e.load()
  const env = [".env", "a/.env", "/a/b/.ENV", "prod.env", ".env.local", "a/.Env.production", ".env.example.local", "local:.env", "local:/a/.env", "gpu:/work/.env", "win:C:\\work\\.env", "a/.env/", "a/.env/."]
  const fine = [".env.example", "a/.ENV.EXAMPLE", "env.ts", "a/.envrc", ".env.d/readme.md", "environment"]
  for (const id of SIX) {
    for (const path of env) assert.equal(await e.effect(id, "read", [path]), "deny", `${id} ${path}`)
    for (const path of fine) assert.equal(await e.effect(id, "read", [path]), "allow", `${id} ${path}`)
    assert.equal(await e.effect(id, "read", ["a.ts", ".env"]), "deny", "one of several")
  }
  // Bun.file in Code Mode asks for `read` and may name no agent.
  assert.equal(await e.effect(undefined, "read", [".env"], "helper"), "deny")
  assert.equal(await e.effect(undefined, "read", ["a.ts"], "helper"), "allow")
  assert.equal(await e.effect(undefined, "edit", ["a.ts"], "helper"), "deny")
  assert.equal(await e.effect("build", "read", [".env"]), "allow", "the main conversation is the user's")
})

test("without an agent in the event: unknown is refused, a main session without a chosen agent is the user's", async (t) => {
  const e = editor(t, { general: EVERYTHING, sessions: { main: {}, child: { parentID: "main" }, chosen: { agent: "build" } } })
  await e.load()
  const by = async (session: string) => e.effect(undefined, "read", ["a.ts"], session)
  assert.deepEqual([await by("gone"), await by("child"), await by("main"), await by("chosen")], ["deny", "deny", "allow", "allow"])
})

test("AC-02: a helper as the default agent stays limited when neither the event nor its main session names it", async (t) => {
  for (const seen of ["context", "execute.before"]) {
    const e = editor(t, { general: EVERYTHING, sessions: { main: {}, other: {}, chosen: { agent: "build" } } })
    await e.load()
    const say = (agent: string, sessionID: string) =>
      seen === "context" ? e.run("session", "context", { agent, sessionID, system: [], tools: {} }) : e.run("tool", "execute.before", { tool: "execute", agent, sessionID, input: {} })
    await say("bridge-scout", "main")
    await say("bridge-scout", "chosen")
    const by = (session: string, action: string, path = "a.ts") => e.effect(undefined, action, [path], session)
    assert.deepEqual([await by("main", "edit"), await by("main", "read", ".env"), await by("main", "read")], ["deny", "deny", "allow"], seen)
    assert.equal(await by("other", "edit"), "allow", "another session is the user's")
    assert.equal(await by("chosen", "edit"), "allow", "the agent of the session counts first")
    await say("build", "main")
    assert.equal(await by("main", "edit"), "allow", "the user went back to the main agent")
  }
})

test("BR-02: leaving the project asks under allow all, only the skill folders do not, and a deny stays", async (t) => {
  const e = editor(t, { general: EVERYTHING })
  const skill = organizationSkill(e.home, "deploy")
  const damaged = organizationSkill(e.home, "damaged", "x")
  await e.load()
  const bridge = join(root, "skills/bridge")
  const effect = (...paths: string[]) => e.effect("bridge-scout", "external_directory", paths)
  for (const path of [`${bridge}/*`, `${bridge}/roles/*`, bridge, `local:${bridge}/roles/*`, `${skill}/*`]) assert.equal(await effect(path), "allow", path)
  for (const path of ["/etc/*", "*", `${bridge}-2/*`, `${bridge}/../../*`, `${damaged}/*`, join(e.home, "opencode/allye-skills/*"), `gpu:${bridge}/*`]) assert.equal(await effect(path), "ask", path)
  assert.equal(await effect(`${bridge}/*`, "/etc/*"), "ask")
  assert.equal(await effect(), "ask")
  assert.equal(await e.effect("build", "external_directory", ["/etc/*"]), "allow")

  const plain = editor(t)
  await plain.load()
  assert.equal(await plain.effect("bridge-scout", "external_directory", ["/etc/*"]), "ask")
  assert.equal(await plain.effect("bridge-scout", "external_directory", [`${bridge}/roles/*`]), "allow")

  const denied = editor(t, { general: [{ action: "external_directory", resource: "*", effect: "deny" }] })
  await denied.load()
  for (const path of [`${bridge}/*`, "/etc/*"]) assert.equal(await denied.effect("bridge-scout", "external_directory", [path]), "deny", path)
})

test("BR-02: the folder of an organization skill that is not registered is not trusted", async (t) => {
  const own = (id: string, name = id) => ({ id, name, path: `/own/${id}/SKILL.md`, content: "own" })
  const cases = { "same id before": { earlier: { skills: [own("deploy")] } }, "same name before": { earlier: { skills: [own("mine", "deploy")] } }, "the user's own after": { later: { skills: [own("deploy")] } } }
  for (const [name, registry] of Object.entries(cases)) {
    for (const general of [[], EVERYTHING]) {
      const e = editor(t, { general, ...registry })
      const [deploy, other] = [organizationSkill(e.home, "deploy"), organizationSkill(e.home, "other")]
      await e.load()
      const effect = (folder: string) => e.effect("bridge-scout", "external_directory", [`${folder}/*`])
      assert.deepEqual([await effect(deploy), await effect(other), await effect(join(root, "skills/bridge"))], ["ask", "allow", "allow"], name)
    }
  }
  const broken = editor(t, { failing: "skill.list" })
  const deploy = organizationSkill(broken.home, "deploy")
  await broken.load()
  assert.equal(await broken.effect("bridge-scout", "external_directory", [`${deploy}/*`]), "ask", "a list that cannot be read trusts nobody")
  assert.equal(await broken.effect("bridge-scout", "external_directory", [`${join(root, "skills/bridge")}/*`]), "allow")
})

test("BR-01: /bridge is a command that loads the Bridge skill and passes on what the user typed", async (t) => {
  const e = editor(t)
  await e.load()
  const [command, ...more] = e.commands()
  assert.deepEqual(more.map((c) => c.name), ["allye-hooks"])
  assert.equal(command.name, "bridge")
  assert.match(command.description, /^Coordinator of the Bridge crew\./)
  const files = [{ uri: "file:///a.png" }]
  await command.execute({ sessionID: "s", prompt: { text: "inspect  $1 `x`", files, skills: [{ id: "deploy" }, { id: "bridge" }] }, delivery: "queue" })
  await command.execute({ sessionID: "s", prompt: { text: "" }, delivery: "steer" })
  assert.deepEqual(e.prompts, [
    { sessionID: "s", text: "inspect  $1 `x`", files, skills: [{ id: "bridge" }, { id: "deploy" }], delivery: "queue" },
    { sessionID: "s", text: "", skills: [{ id: "bridge" }], delivery: "steer" },
  ])
})

test("a bridge or allye-hooks command that the user already has is not replaced", async (t) => {
  for (const [name, other] of [["bridge", "allye-hooks"], ["allye-hooks", "bridge"]]) {
    const own = { name, description: "mine" }
    for (const registry of [{ earlier: { commands: [own] } }, { later: { commands: [own] } }]) {
      const e = editor(t, registry)
      await e.load()
      assert.deepEqual(e.commands().find((command) => command.name === name), own, Object.keys(registry)[0])
      assert.deepEqual(e.commands().map((command) => command.name).sort(), [name, other].sort())
    }
  }
})

test("BR-02: a skill folder below a link needs no question under its real path either", async (t) => {
  const e = editor(t)
  organizationSkill(e.home, "deploy")
  renameSync(join(e.home, "opencode"), join(e.home, "real"))
  symlinkSync(join(e.home, "real"), join(e.home, "opencode"))
  await e.load()
  for (const folder of ["opencode", "real"]) assert.equal(await e.effect("bridge-scout", "external_directory", [join(e.home, folder, "allye-skills/deploy/*")]), "allow", folder)
})

test("an organization skill that is removed while the plugin loads is left out and the rest loads", async (t) => {
  const e = editor(t)
  organizationSkill(e.home, "deploy")
  const gone = organizationSkill(e.home, "gone")
  const real = fs.realpathSync
  t.after(() => {
    fs.realpathSync = real
    syncBuiltinESMExports()
  })
  fs.realpathSync = ((path: string) => {
    if (path === gone) rmSync(gone, { recursive: true, force: true })
    return real(path)
  }) as Any
  syncBuiltinESMExports()
  await e.load()
  assert.deepEqual(e.skills().map((skill) => skill.id), ["bridge", "deploy"])
  assert.equal(await e.effect("bridge-scout", "external_directory", [`${gone}/*`]), "ask")
})

test("AC-03: the user's model, description and limits stay, and an allow outside the role opens nothing", async (t) => {
  const user = {
    "bridge-engineer": { model: { providerID: "p", id: "m" }, description: "mine", permissions: [{ action: "shell", resource: "*", effect: "ask" }, { action: "edit", resource: "*", effect: "deny" }, { action: "allye_tasks", resource: "*", effect: "ask" }] },
    "bridge-inspector": { permissions: [allow("edit"), allow("subagent"), allow("read", "*.env")] },
  }
  const e = editor(t, { user })
  await e.load()
  const engineer = e.agents().get("bridge-engineer")
  assert.deepEqual([engineer.model, engineer.description], [{ providerID: "p", id: "m" }, "mine"])
  const effects = async (id: string, ...actions: string[]) => Promise.all(actions.map((action) => e.effect(id, action)))
  assert.deepEqual(await effects("bridge-engineer", "shell", "edit", "allye_tasks", "read"), ["ask", "deny", "ask", "allow"])
  assert.deepEqual(await effects("bridge-inspector", "edit", "subagent", "shell"), ["deny", "deny", "allow"])
  assert.equal(await e.effect("bridge-inspector", "read", [".env"]), "deny")
  assert.deepEqual(await e.offered("bridge-inspector"), [...READER].sort())
})

test("BR-03: an agent under an old id has no tool, and its setting is not removed", async (t) => {
  const user = Object.fromEntries([...RENAMED.keys()].map((id) => [id, { model: "p/m" }]))
  const e = editor(t, { general: EVERYTHING, user })
  await e.load()
  assert.equal(RENAMED.size, 5)
  for (const id of RENAMED.keys()) {
    assert.equal(e.agents().get(id).model, "p/m")
    assert.deepEqual(await e.offered(id), [], id)
    for (const action of ["read", "shell", "execute", "external_directory", "allye_tasks"]) assert.equal(await e.effect(id, action), "deny", `${id} ${action}`)
    for (const tool of ["read", "execute", "allye_tasks"]) await assert.rejects(e.call(id, tool), /is not a tool of/)
  }
})

test("AC-07: loaded again or reloaded nothing is double; removed, nothing is left", async (t) => {
  const e = editor(t)
  organizationSkill(e.home, "deploy")
  await e.load()
  const once = [e.skills(), [...e.agents().values()]]
  assert.deepEqual([e.skills(), [...e.agents().values()]], once, "the transforms give the same result")
  await e.load()
  assert.deepEqual([e.skills().sort((a, b) => a.id.localeCompare(b.id)), [...e.agents().values()]], once)
  const event = await e.run("session", "context", { agent: "build", sessionID: "s", system: [], tools: {} })
  assert.equal(event.system.length, 1)
  const command = ["bridge", "allye-hooks"]
  assert.deepEqual(e.commands().map((c) => c.name), command)
  e.dispose()
  assert.deepEqual([e.skills(), [...e.agents().keys()], e.commands()], [[], ["build"], []])
  await e.load()
  assert.deepEqual(e.commands().map((c) => c.name), command, "OpenCode removes the old load before the new one")
})

test("the limits are registered before the helpers, and without one of them there is no helper", async (t) => {
  const ok = editor(t)
  await ok.load()
  assert.equal(ok.order.at(-1), "agent.transform")
  // What only Live needs is no limit: without it the plugin still loads, and every limit is there (BR-06 of ALY-356).
  const onlyLive = ["tool.execute.after", "session.prompt"]
  for (const failing of ok.order.slice(0, -1).filter((name) => !onlyLive.includes(name))) {
    const e = editor(t, { failing })
    // `session.compaction` is registered twice: first as a limit, then for the preferences.
    await assert.rejects(e.load(), /^Error: no /, failing)
    assert.deepEqual([...e.agents().keys()], ["build"], failing)
  }
  for (const failing of [...onlyLive, "event.subscribe"]) {
    const e = editor(t, { failing })
    await e.load()
    assert.deepEqual([...e.agents().keys()].sort(), [...SIX, "build"], failing)
    assert.deepEqual(new Set(e.order), new Set(ok.order.filter((name) => name !== failing)), failing)
  }
})

test("a crew tool without a mapping stops the load before anything is registered", async (t) => {
  const e = editor(t)
  await assert.rejects(e.load([{ name: "bridge-x", description: "", tools: ["Task"], body: "" }]), /No OpenCode 2 mapping for crew tool Task/)
  assert.deepEqual(e.registered, [])
})

test("NFR-01: loading makes no network call", async (t) => {
  const real = globalThis.fetch
  t.after(() => void (globalThis.fetch = real))
  let calls = 0
  globalThis.fetch = (async () => void calls++) as Any
  const e = editor(t)
  await e.load()
  assert.equal(calls, 0)
})

// ─── Live and the pinned preferences (ALY-356) ───

/** A package whose hook scripts write down what they get, and a paired or unpaired OpenCode. */
function live(t: TestContext, { paired = true, report = "", preferences = `echo '{"hookSpecificOutput":{"additionalContext":"likes tea"}}'`, ...options }: Any = {}) {
  const e = editor(t, { sessions: { main: { title: "Fix the login page", location: { directory: "/work" } }, child: { parentID: "main", agent: "bridge-scout", location: { directory: "/work" } } }, ...options })
  const pack = join(e.home, "package")
  const [log, reads] = [join(e.home, "log"), join(e.home, "reads")]
  mkdirSync(join(pack, "hooks"), { recursive: true })
  symlinkSync(skillsDir, join(pack, "skills"))
  writeFileSync(join(pack, "hooks/live-report.sh"), report || `{ cat; echo; } >>'${log}'`)
  writeFileSync(join(pack, "hooks/session-preferences.sh"), `echo x >>'${reads}'\n${preferences}`)
  const data = join(e.home, "allye/opencode")
  if (paired) {
    mkdirSync(data, { recursive: true })
    chmodSync(data, 0o700)
    writeFileSync(join(data, "hook-credential.json"), "{}", { mode: 0o600 })
  }
  const lines = (path: string) => (existsSync(path) ? readFileSync(path, "utf8").trim().split("\n").filter(Boolean) : [])
  const sent = () => lines(log).map((line) => JSON.parse(line))
  return {
    ...e, data, sent,
    reads: () => lines(reads).length,
    load: () => e.load(agents, join(pack, "skills")),
    until: async (count: number) => {
      for (const end = Date.now() + 8000; lines(log).length < count; await pause(10)) if (Date.now() > end) throw new Error(`only ${lines(log).length} of ${count}`)
      return sent()
    },
    system: async (sessionID = "main", agent = "build") => (await e.run("session", "context", { agent, sessionID, system: [], tools: {} })).system.map((part: Any) => part.text),
  }
}
const names = (list: Any[]) => list.map((x) => [x.hook_event_name, x.agent_type, x.tool_name].filter(Boolean).join(" "))

test("ALY-356 AC-01, AC-07: hooks and events of a paired OpenCode reach the reporter; a refused call does not", async (t) => {
  const e = live(t)
  await e.load()
  const call = { sessionID: "main", agent: "build", id: "call_1", codemode: false, messageID: "msg" }
  await e.run("session", "prompt", { sessionID: "main", messageID: "msg", prompt: { text: "mission ALY-7 MARKER", skills: [{ id: "bridge" }] }, delivery: "steer" })
  e.event("session.execution.started", { sessionID: "main" })
  await e.until(3)
  await e.run("tool", "execute.before", { ...call, tool: "read", input: { path: "/MARKER/a.ts" } })
  await e.run("tool", "execute.after", { ...call, tool: "read", input: { path: "/MARKER/a.ts" }, status: "completed", result: { content: "MARKER" } })
  const scout = { ...call, sessionID: "child", agent: "bridge-scout" }
  await assert.rejects(e.run("tool", "execute.before", { ...scout, id: "call_2", tool: "edit", input: {} }), /is not a tool of/)
  await e.run("tool", "execute.after", { ...scout, id: "call_2", tool: "edit", input: {}, status: "error", error: { message: "MARKER" } })
  await e.run("tool", "execute.before", { ...scout, id: "call_3", tool: "shell", input: { command: "ls" } })
  await e.until(6)
  e.event("permission.asked", { id: "per_1", sessionID: "child", action: "shell", resources: ["MARKER"] })
  await e.until(7)
  e.event("permission.replied", { requestID: "per_1", sessionID: "child", reply: "once" })
  const sent = await e.until(8)
  assert.deepEqual(names(sent), ["SessionStart", "UserPromptExpansion", "UserPromptSubmit", "PreToolUse Read", "PostToolUse Read", "PreToolUse bridge-scout Bash", "PermissionRequest", "UserPromptSubmit"])
  assert.equal(sent[1].command_args, "mission ALY-7")
  assert.deepEqual(new Set(sent.map((x) => x.session_id)), new Set(["main"]))
  assert.doesNotMatch(JSON.stringify(sent), /MARKER/)
})

test("ALY-356 AC-05: not paired, no script starts and the requests are as before", async (t) => {
  const e = live(t, { paired: false })
  await e.load()
  e.event("session.execution.started", { sessionID: "main" })
  await e.run("tool", "execute.before", { sessionID: "main", agent: "build", id: "c", tool: "read", input: {} })
  assert.deepEqual(await e.system(), [START])
  await pause(200)
  assert.deepEqual([e.sent(), e.reads(), existsSync(e.data)], [[], 0, false])
})

test("ALY-356 AC-03: a session holds the preferences once in every request, read again after a compaction; a helper gets none", async (t) => {
  const e = live(t)
  await e.load()
  assert.deepEqual([await e.system(), await e.system()], [[START, "likes tea"], [START, "likes tea"]])
  const twice = { agent: "build", sessionID: "main", system: [] as Any[], tools: {} }
  await e.run("session", "context", twice)
  await e.run("session", "context", twice)
  assert.equal(twice.system.length, 2)
  assert.equal(e.reads(), 1)
  assert.deepEqual(await e.system("child", "bridge-scout"), [START])
  assert.equal(e.reads(), 1)
  await e.run("session", "compaction", { agent: "build", sessionID: "main", system: [], tools: {} })
  assert.deepEqual(await e.system(), [START, "likes tea"])
  assert.equal(e.reads(), 2)
})

test("ALY-356 AC-06, NFR-01: a reporter that hangs adds no wait to a call, and a call is never changed", async (t) => {
  const e = live(t, { report: "sleep 30" })
  await e.load()
  const input = Object.freeze({ path: "/a.ts" })
  const before = performance.now()
  for (let n = 0; n < 20; n++) await e.run("tool", "execute.before", { sessionID: "main", agent: "build", id: `c${n}`, tool: "read", input })
  assert.ok(performance.now() - before < 500)
})

test("ALY-356: loaded again a session is not reported twice, and removed nothing follows it any more", async (t) => {
  const e = live(t)
  await e.load()
  e.event("session.execution.started", { sessionID: "main" })
  await e.until(2)
  assert.equal(await e.system().then((parts: string[]) => parts.length), 2)
  e.dispose()
  await pause(20)
  assert.equal(e.streams.length, 0)
  await e.load()
  assert.equal(e.streams.length, 1)
  e.event("session.execution.succeeded", { sessionID: "main" })
  assert.deepEqual(names(await e.until(3)), ["SessionStart", "UserPromptSubmit", "Stop"])
  await e.system()
  assert.equal(e.reads(), 1)
})

test("ALY-356 BR-01: loading runs no pairing; the user's command does, with one prompt to the agent", async (t) => {
  const e = live(t, { paired: false })
  writeFileSync(join(e.home, "package/hooks/allye-hooks.sh"), `echo "$*" >>'${e.home}/calls'; printf 'challenge: %064d\\ndeviceName: box\\nclientKind: opencode\\n' 0`)
  await e.load()
  assert.equal(existsSync(join(e.home, "calls")), false)
  const command = e.commands().find((c) => c.name === "allye-hooks")
  await command.execute({ sessionID: "main", prompt: { text: "pair" }, delivery: "steer" })
  assert.equal(readFileSync(join(e.home, "calls"), "utf8"), `begin ${e.data} opencode\n`)
  assert.equal(e.prompts.length, 1)
  assert.deepEqual([e.prompts[0].sessionID, e.prompts[0].delivery], ["main", "steer"])
  assert.match(e.prompts[0].text, /hooks_pair_start/)
})

test("ALY-356 AC-12, AC-13: an answer from Allye reaches OpenCode's permission and form; a refused call opens nothing", async (t) => {
  const e = live(t)
  const [opened, words] = [join(e.home, "opened"), join(e.home, "words")]
  writeFileSync(join(e.home, "package/hooks/live-answer.sh"), `IFS= read -r line || true; printf '%s\\n' "$line" >>'${opened}'
case "$line" in *AskUserQuestion*) echo '{"answers":[{"q":0,"picks":[1]}]}' ;; *) echo '{"option":"allow_always"}' ;; esac
IFS= read -r -t 5 word <&3; echo "$word" >>'${words}'`)
  const project = { id: "prj_1", directory: e.home, canonical: e.home }
  Object.assign(e.ctx.location, { project })
  await e.load()
  const call = { sessionID: "main", messageID: "msg", agent: "build", codemode: false }
  const scout = { ...call, sessionID: "child", agent: "bridge-scout" }
  const source = (id: string) => ({ type: "tool", messageID: "msg", id })
  const ask = (request: Any) => {
    e.requests.permissions.push(request)
    e.event("permission.asked", request)
  }
  await e.run("tool", "execute.before", { ...call, id: "c1", tool: "skill", input: { id: "bridge" } })
  ask({ id: "per_1", sessionID: "main", action: "skill", resources: ["bridge"], save: ["bridge"], source: source("c1") })
  await e.run("tool", "execute.before", { ...call, id: "c2", tool: "question", input: {} })
  // A helper may not ask questions: its call is refused, so a form that names it is nobody's.
  await assert.rejects(e.run("tool", "execute.before", { ...scout, id: "c3", tool: "question", input: {} }), /is not a tool of/)
  const field = { key: "q0", title: "Color", description: "Which color?", type: "string", custom: true, options: [{ value: "red", label: "Red" }, { value: "blue", label: "Blue" }] }
  for (const [id, sessionID, callID] of [["frm_1", "main", "c2"], ["frm_2", "child", "c3"]]) {
    const form = { id, sessionID, title: "Questions", metadata: { kind: "question", tool: { messageID: "msg", id: callID } }, fields: [field] }
    e.requests.forms.push(form)
    e.event("form.created", { form })
  }
  const lines = (path: string) => (existsSync(path) ? readFileSync(path, "utf8").trim().split("\n") : [])
  for (const end = Date.now() + 8000; lines(words).length < 2; await pause(10)) assert.ok(Date.now() < end, "waited too long")
  await pause(300)
  assert.deepEqual(lines(words), ["applied", "applied"])
  assert.deepEqual(e.requests.replies.sort((a, b) => Number("formID" in a) - Number("formID" in b)), [{ requestID: "per_1", decision: "always", message: undefined }, { formID: "frm_1", answer: { q0: "blue" } }])
  const payloads = lines(opened).map((line) => JSON.parse(line))
  assert.deepEqual([...new Set(payloads.map((one) => one.session_id))], ["main"])
  assert.deepEqual(payloads.map((one) => one.opencode.request).sort(), ["frm_1", "per_1"])
  assert.equal(payloads.find((one) => one.opencode.request === "per_1").opencode.folder, e.home)
})

test("ALY-356 NFR-01: an open request holds up neither the hooks nor another session", async (t) => {
  const e = live(t)
  writeFileSync(join(e.home, "package/hooks/live-answer.sh"), `echo x >>'${e.home}/opened'; exec sleep 30`)
  await e.load()
  const request = { id: "per_1", sessionID: "main", action: "shell", resources: ["ls"], source: { type: "tool", messageID: "msg", id: "c" } }
  e.requests.permissions.push(request)
  e.event("permission.asked", request)
  for (const end = Date.now() + 8000; !existsSync(join(e.home, "opened")); await pause(10)) assert.ok(Date.now() < end)
  const before = performance.now()
  await e.run("tool", "execute.before", { sessionID: "child", messageID: "m", agent: "bridge-scout", id: "c2", tool: "read", codemode: false, input: { path: "a" } })
  await e.run("tool", "execute.after", { sessionID: "child", messageID: "m", agent: "bridge-scout", id: "c2", tool: "read", codemode: false, input: {}, status: "completed" })
  assert.ok(performance.now() - before < 100)
  e.requests.permissions.splice(0)
})
