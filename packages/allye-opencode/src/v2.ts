/**
 * The OpenCode 2 half. OpenCode adds the user's general permission rules after a helper's own
 * rules, and the last match wins: "allow all" would open every tool to a helper that must only
 * read. So the role is enforced again in hooks, which run after all rules. They only refuse or
 * ask: a refusal or a question of the user stays.
 */
import type { Plugin } from "@opencode/plugin"
import { realpathSync } from "node:fs"
import { dirname, isAbsolute, join, resolve, sep } from "node:path"
import { allyeHooks } from "./live/command.ts"
import { EVENTS, fromPrompt } from "./live/events.ts"
import { runner } from "./live/runner.ts"
import type { Answering } from "./live/waits.ts"
import { crewPrompt, crewRoles, type Crew, type Role } from "./roles.ts"
import type { SkillsPathsOptions } from "./skills-paths.ts"
import { bridgeSkill, organizationSkills, type SkillText } from "./skills.ts"

type Setup = Plugin.Plugin["setup"]
type Context = Parameters<Setup>[0]
type Rule = { action: string; resource: string; effect: "allow" | "ask" | "deny" }

/** Deny all, then the role's actions. `execute` stays denied, so that OpenCode offers the Allye tools directly. */
function permissions(role: Role, trusted: readonly string[]): Rule[] {
  const rule = (action: string, resource: string, effect: Rule["effect"]) => ({ action, resource, effect })
  return [
    rule("*", "*", "deny"),
    rule("external_directory", "*", "ask"),
    ...trusted.map((folder) => rule("external_directory", join(folder, "*"), "allow")),
    ...[...role.actions].map((action) => rule(action, "*", "allow")),
    ...(role.actions.has("read") ? [rule("read", "*.env", "deny"), rule("read", "*.env.*", "deny"), rule("read", "*.env.example", "allow")] : []),
  ]
}

/** By the last part of the path, whatever stands before it: a folder, `local:`, a machine or a Windows drive. */
function isEnvFile(resource: string): boolean {
  const name = (resource.split(/[\\/]/).findLast((part) => part !== "" && part !== ".") ?? "").toLowerCase()
  return (name.endsWith(".env") || name.includes(".env.")) && !name.endsWith(".env.example")
}

function isInside(resource: string, folders: readonly string[]): boolean {
  const path = resource.replace(/^local:/, "")
  if (!isAbsolute(path)) return false
  const full = resolve(path)
  return folders.some((folder) => full === folder || full.startsWith(folder + sep))
}

export const version2 = (crew: Crew, options: SkillsPathsOptions = {}): Setup => async (ctx: Context) => {
  const roles = crewRoles(crew.agents)
  const bridge = bridgeSkill(crew.skillsDir)
  /** The skill's own folder. A folder above may be a link, and OpenCode may ask with either path. */
  const folders = (skill: SkillText) => [...new Set([dirname(skill.path), realpathSync(dirname(skill.path))])]
  const bridgeFolders = folders(bridge)
  const organization = organizationSkills(options).flatMap((skill) => {
    try {
      return [{ skill, folders: folders(skill) }]
    } catch {
      return [] // removed since it was read: left out, the rest loads
    }
  })
  /** The Bridge skill's folders and those of the organization's skills that OpenCode really has: another skill of that id or name may stand there instead. */
  const trustedFolders = async () => {
    try {
      const paths = new Set((await ctx.skill.list()).data.map((skill) => String(skill.path)))
      return [...bridgeFolders, ...organization.filter(({ skill }) => paths.has(skill.path)).flatMap((entry) => entry.folders)]
    } catch {
      return bridgeFolders
    }
  }

  /** Live and the pinned preferences: nothing runs before the user paired this OpenCode. */
  type SessionID = Parameters<Context["session"]["get"]>[0]["sessionID"]
  const session = (id: string) => ctx.session.get({ sessionID: id as SessionID })
  /** Open permissions and questions, for the answers from Allye. The list of a session holds only what is still open. */
  const { directory, workspaceID, project } = ctx.location
  const answering: Answering = {
    folder: workspaceID === undefined ? project.directory : undefined,
    project: project.id,
    servers: async () => (await ctx.mcp.list()).data.map((server) => server.name),
    permissions: (sessionID) => ctx.permission.list({ sessionID }),
    forms: (sessionID) => ctx.session.form.list({ sessionID }),
    reply: ({ reply, ...request }) => ctx.permission.reply({ ...request, decision: reply }),
    answer: (input) => ctx.session.form.reply(input),
  }
  const live = runner({ hooksDir: join(dirname(crew.skillsDir), "hooks"), directory, session, answering, env: options.env, home: options.home })

  /** The agent last seen at work per session: a main session names none, also when the user's default agent is a helper. */
  const working = new Map<string, string>()
  /** Without an agent in the event it is the session's, then the last seen. A session that cannot be read counts as nobody's: null. */
  const agentOf = async (event: { agent?: string; sessionID: SessionID }) => {
    if (event.agent) return event.agent
    try {
      const session = await ctx.session.get({ sessionID: event.sessionID })
      // A main session has no agent until one is chosen; a helper runs in a child session and always has one.
      return session.agent ?? working.get(event.sessionID) ?? (session.parentID ? null : undefined)
    } catch {
      return null
    }
  }

  const limitTools = async (event: { agent: string; tools: Record<string, unknown> }) => {
    const role = roles.get(event.agent)
    if (!role) return
    const behind = role.allye.filter((name) => !Object.hasOwn(event.tools, name))
    for (const name of Object.keys(event.tools)) {
      if (role.tools.has(name)) continue
      if (name === "execute" && behind.length > 0 && (await registered(behind))) continue
      delete event.tools[name]
    }
  }
  /** Code Mode stays only when it is the way to an Allye tool that is connected but not offered directly. */
  const registered = async (names: readonly string[]) => {
    try {
      return (await ctx.tool.list()).some((tool) => names.includes(tool.id))
    } catch {
      return false
    }
  }

  // The limits come first: when one of these fails, the load fails and no helper exists.
  await ctx.permission.hook("evaluate", async (event) => {
    const agent = await agentOf(event)
    if (agent === undefined) return
    const refuse = (message: string) => {
      event.effect = "deny"
      event.message = message
    }
    if (agent === null) return refuse("Allye: the agent of this call is not known, so it is refused.")
    const role = roles.get(agent)
    if (!role) return
    if (event.action === "external_directory" && role.tools.size > 0) {
      // Also under "allow all": only the skill folders need no question.
      if (event.effect !== "allow") return
      const trusted = await trustedFolders()
      if (!(event.resources.length > 0 && event.resources.every((path) => isInside(path, trusted)))) event.effect = "ask"
      return
    }
    // Code Mode itself gives nothing: each call in it is checked here and in execute.before.
    if (event.action === "execute" && role.allye.length > 0) return
    if (!role.actions.has(event.action)) return refuse(`Allye: ${event.action} is not a tool of ${agent}.`)
    if (event.action === "read" && event.resources.some(isEnvFile)) return refuse("Allye: a helper does not read .env files.")
  })
  // Tools that ask no permission (sessions, automations, machines) are refused here, direct and in Code Mode.
  await ctx.tool.hook("execute.before", (event) => {
    working.set(event.sessionID, event.agent)
    const role = roles.get(event.agent)
    if (role && !role.tools.has(event.tool) && !(event.tool === "execute" && role.allye.length > 0)) throw new Error(`Allye: ${event.tool} is not a tool of ${event.agent}.`)
    live.before(event) // only a call that the role allows
  })
  await ctx.session.hook("compaction", limitTools)
  await ctx.session.hook("generate", limitTools)
  await ctx.session.hook("context", async (event) => {
    working.set(event.sessionID, event.agent)
    if (!event.system.some((part) => part.text === crew.bootstrap)) event.system.push({ type: "text", text: crew.bootstrap })
    await limitTools(event)
    const preferences = await live.preferences(event.sessionID)
    if (preferences && !event.system.some((part) => part.text === preferences)) event.system.push({ type: "text", text: preferences })
  })
  // Without one of these Live shows less; the plugin and its limits work without them (BR-06).
  const optional = (hook: Promise<unknown>) => hook.catch(() => {})
  await optional(ctx.tool.hook("execute.after", (event) => live.after(event)))
  await optional(ctx.session.hook("prompt", (event) => live.signal(() => fromPrompt(event))))
  // Before the summary is made: the request after it reads the preferences again.
  await optional(ctx.session.hook("compaction", (event) => live.compacted(event.sessionID)))

  await ctx.skill.transform((editor) => {
    if (editor.get("bridge")) editor.remove("bridge")
    editor.add(bridge as Parameters<typeof editor.add>[0])
    for (const { skill } of organization) {
      if (editor.list().some((other) => other.id === skill.id || other.name === skill.name)) continue
      editor.add(skill as Parameters<typeof editor.add>[0])
    }
  })
  // Typed as `/bridge <mode>`, like the command that version 1 makes of the skill: the skill's text, then what the user typed.
  // The editor can only add. The commands in the user's settings are applied later and win; here only plugins before this one show.
  const commands = (await ctx.command.list()).data.map((command) => command.name)
  if (!commands.includes("bridge")) {
    await ctx.command.transform((editor) =>
      editor.add({
        name: "bridge",
        description: bridge.description,
        execute: async ({ sessionID, prompt, delivery }) => {
          const skills = [{ id: "bridge" }, ...(prompt.skills ?? []).filter((skill) => skill.id !== "bridge")]
          await ctx.session.prompt({ ...prompt, sessionID, skills, delivery })
        },
      }),
    )
  }
  if (!commands.includes("allye-hooks")) {
    const command = allyeHooks({ live, session, say: (input) => ctx.session.prompt({ ...input, sessionID: input.sessionID as SessionID }), env: options.env })
    await ctx.command.transform((editor) => editor.add(command))
  }
  // The rules name every folder that may be trusted; the hook above asks for one whose skill is not registered.
  const candidates = [...bridgeFolders, ...organization.flatMap((entry) => entry.folders)]
  await ctx.agent.transform((editor) => {
    for (const { name, description, body } of crew.agents) {
      editor.update(name, (agent) => {
        agent.description = description
        agent.mode = "subagent"
        agent.system = crewPrompt(body, crew.skillsDir)
        agent.permissions = permissions(roles.get(name)!, candidates)
      })
    }
  })
  void live.listen((signal) => ctx.event.subscribe({ types: EVENTS, signal }))
  return () => live.dispose()
}
