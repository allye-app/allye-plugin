/**
 * The five Bridge agents that got a new id. What a user's OpenCode config says about an old id
 * keeps working for the new one. Only the config in memory changes, never a file of the user.
 */
export const RENAMED: ReadonlyMap<string, string> = new Map([
  ["bridge-architect", "bridge-pathfinder"],
  ["bridge-pilot", "bridge-engineer"],
  ["bridge-watcher", "bridge-inspector"],
  ["bridge-navigator", "bridge-archivist"],
  ["bridge-recon", "bridge-scout"],
])

type Fields = Record<string, unknown>
/** The parts of OpenCode's config that can name an agent. */
export type AgentConfig = { agent?: unknown; permission?: unknown; command?: unknown; default_agent?: unknown }

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value)
const isEmpty = (value: unknown) => isFields(value) && Object.keys(value).length === 0
const newId = (id: unknown) => (typeof id === "string" ? RENAMED.get(id) : undefined)

/** `permission.task` holds agent ids, and its last matching rule wins: a renamed rule keeps its place. */
function renameTaskRules(permission: unknown): unknown {
  if (!isFields(permission) || !isFields(permission.task)) return permission
  const rules = permission.task
  const task = Object.entries(rules).flatMap(([id, action]) => {
    const renamed = newId(id)
    if (!renamed) return [[id, action]]
    return Object.hasOwn(rules, renamed) ? [] : [[renamed, action]]
  })
  return { ...permission, task: Object.fromEntries(task) }
}

/**
 * The fields the user set. OpenCode completes an entry before the plugin sees it (`options: {}`,
 * `permission: {}`, `steps: undefined`); those are not a choice and must not replace anything.
 */
function ownFields(entry: unknown): Fields {
  if (!isFields(entry)) return {}
  const own = Object.fromEntries(
    Object.entries(entry).filter(([key, value]) => value !== undefined && !(["permission", "options", "tools"].includes(key) && isEmpty(value))),
  )
  if (newId(own.name)) delete own.name
  if (typeof own.permission === "string") own.permission = { "*": own.permission }
  return own
}

const covers = (pattern: string, name: string) =>
  new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*").replaceAll("?", ".")}$`, "s").test(name)

/**
 * The last matching rule wins. A new pattern goes right before the first old rule it covers, so it cancels
 * no narrower old rule; everything else that is new comes after the old rules. The new value wins per key.
 */
function mergeRules(old: Fields, current: Fields): Fields {
  const names = Object.keys(old)
  for (const name of Object.keys(current)) {
    if (Object.hasOwn(old, name)) continue
    const at = /[*?]/.test(name) ? names.findIndex((other) => Object.hasOwn(old, other) && covers(name, other)) : -1
    names.splice(at < 0 ? names.length : at, 0, name)
  }
  return Object.fromEntries(names.map((name) => [name, Object.hasOwn(current, name) ? current[name] : old[name]]))
}

/** Both ids set: field by field, and key by key where a field is a map; the new id wins. */
function mergeFields(old: Fields, current: Fields): Fields {
  const merged = { ...old, ...current }
  // OpenCode moves fields it does not know into `options`, so these are single fields of the user too.
  for (const key of ["permission", "tools", "options"]) {
    const [before, after] = [old[key], current[key]]
    if (!isFields(before) || !isFields(after)) continue
    merged[key] = mergeRules(before, after)
  }
  return merged
}

/** Registers the crew under its current ids, below the user's own fields, and moves every use of an old id. */
export function registerCrew(config: AgentConfig, crew: Record<string, object>): void {
  config.permission = renameTaskRules(config.permission)
  if (config.permission === undefined) delete config.permission

  const agents: Fields = Object.fromEntries(
    Object.entries(isFields(config.agent) ? config.agent : {}).map(([id, entry]) => [
      id,
      isFields(entry) && "permission" in entry ? { ...entry, permission: renameTaskRules(entry.permission) } : entry,
    ]),
  )
  const oldEntry = new Map([...RENAMED].map(([old, current]) => [current, agents[old]]))
  for (const old of RENAMED.keys()) delete agents[old]
  for (const [id, defaults] of Object.entries(crew)) {
    agents[id] = { ...defaults, ...mergeFields(ownFields(oldEntry.get(id)), ownFields(agents[id])) }
  }
  config.agent = agents

  if (isFields(config.command)) {
    config.command = Object.fromEntries(
      Object.entries(config.command).map(([name, command]) => {
        const agent = isFields(command) ? newId(command.agent) : undefined
        return [name, agent ? { ...(command as Fields), agent } : command]
      }),
    )
  }
  const defaultAgent = newId(config.default_agent)
  if (defaultAgent) config.default_agent = defaultAgent
}
