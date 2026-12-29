/**
 * What of an open permission or question of OpenCode 2 may be answered from Allye, and what an answer means there. Pure:
 * no OpenCode code, no files, no processes. `askPermission` and `askForm` make the payload for hooks/live-answer.sh, which
 * cleans, works out the risk and talks to Allye; `replyOf` and `answerOf` turn its line into the reply for OpenCode, with
 * the rules and values that OpenCode holds, never those of an answer. On any doubt the result is undefined: nothing is
 * opened or settled, and OpenCode goes on asking.
 *
 * Actions, resources and patterns as OpenCode 2.6.7 makes them.
 */
import { isAbsolute, resolve } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { fromBefore } from "./events.ts"

/** `permission.asked`, and what `ctx.permission.get` gives. */
export type Permission = {
  id: string
  sessionID: string
  action: string
  resources: readonly string[]
  save?: readonly string[]
  metadata?: Record<string, unknown>
  source?: { type: string; messageID: string; id: string }
}
/** The form of `form.created`, and what `ctx.session.form.get` gives. */
export type Form = { id: string; sessionID: string; metadata?: Record<string, unknown>; fields: ReadonlyArray<Record<string, unknown>> }
/** The call that asks, as seen in `execute.before`. Inside Code Mode several calls can share one id. */
export type Call = { tool: string; input: unknown; codemode?: boolean }
export type Context = {
  /** The session at the top. */
  session: string
  /** The project folder of the plugin instance. */
  folder?: string
  /** The folder that OpenCode used for relative paths: that of the session's location. Undefined when it is not known. */
  base?: string
  /** OpenCode's id of the project, in which "always" would be saved. */
  project?: string
  /** Undefined when it was not seen, or when it is not certain which call asks. */
  call?: Call
  /** The names of the MCP connections. */
  servers?: readonly string[]
}

type Option = "allow_once" | "allow_always" | "deny"
type Input = Record<string, unknown>
export type AnswerPayload = {
  hook_event_name: "PermissionRequest"
  session_id: string
  tool_name: string
  tool_input: Input
  opencode: { request: string; options: Option[]; more: boolean; high: boolean; folder?: string }
}
/** `held`: the request as it was when it was offered. */
export type PermissionAsk = { payload: AnswerPayload; held: Permission }
export type FormAsk = { payload: AnswerPayload; held: Form }

const SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/
const PERMISSION_ID = /^per[A-Za-z0-9_-]{1,100}$/
const FORM_ID = /^frm_[A-Za-z0-9_-]{1,100}$/

/** The actions that may be answered from Allye: the name there, and the tools of OpenCode that ask for exactly this. */
const ACTIONS = new Map<string, readonly [name: string, tools: readonly string[]]>([
  ["read", ["Read", ["read"]]],
  ["edit", ["Edit", ["edit", "write", "patch"]]],
  ["glob", ["Glob", ["glob"]]],
  ["grep", ["Grep", ["grep"]]],
  ["shell", ["Bash", ["shell"]]],
  ["webfetch", ["WebFetch", ["webfetch"]]],
  ["websearch", ["WebSearch", ["websearch"]]],
  ["skill", ["Skill", ["skill"]]],
  ["subagent", ["Agent", ["subagent"]]],
  ["external_directory", ["external_directory", []]],
])

const fields = (value: unknown): Input => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Input) : {})
/** Of a call in the closed form of events.ts: only what a phrase needs. */
const reduced = (call: Call) => {
  const signal = fromBefore({ sessionID: "", id: "", tool: call.tool, input: call.input, codemode: call.codemode })
  return signal.type === "before" ? signal.tool : undefined
}
const isMcp = (name: string | undefined) => name === undefined || name.startsWith("mcp__")

/** `name:` in front of a path is another machine. */
const onMachine = (path: string) => /^[^/]+:/.test(path)
const absolute = (path: unknown, base: string | undefined) =>
  typeof path === "string" && path !== "" && base !== undefined && isAbsolute(base) && !onMachine(path) && !path.startsWith("~") ? resolve(base, path) : undefined

/** A brace group of plain names, such as "{ts,js}": no choice of it can leave the folder or make "..". */
const PLAIN_BRACES = /\{[\w-]+(?:,[\w-]+)*\}/g
/** A glob that may leave its folder: "..", or any other brace, a bracket, a parenthesis or a backslash. */
const unplaced = (pattern: string) => pattern.includes("..") || /[{}[\]()\\]/.test(pattern.replace(PLAIN_BRACES, ""))

/** What the script needs for the phrase and the risk. Without `known` the risk is high: the path could not be placed. */
function inputOf(request: Permission, call: Call, base: string | undefined): { input: Input; known: boolean } {
  const given = fields(call.input)
  // Code Mode has a current folder of its own, which nobody tells the plugin.
  const from = call.codemode ? undefined : base
  const only = request.resources.length === 1 ? request.resources[0] : undefined
  switch (request.action) {
    case "read":
    case "edit": {
      const path = absolute(only, from)
      return path ? { input: { file_path: path }, known: absolute(given.path, from) === path } : { input: {}, known: false }
    }
    case "glob":
    case "grep": {
      // The resource is the pattern; only the call says where.
      const path = absolute(given.path ?? ".", from)
      if (!path || only === undefined || given.pattern !== only) return { input: {}, known: false }
      return request.action === "grep" ? { input: { path }, known: true } : { input: { path, pattern: only }, known: !unplaced(only) }
    }
  }
  return { input: reduced(call)?.input ?? {}, known: false }
}

const PLAIN = /^[^*?\p{Cc}]+$/u
const SITE = /^(https?:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::[0-9]{1,5})?)(?:\/\*)?$/i
const site = (address: unknown) => (typeof address === "string" && URL.canParse(address) ? new URL(address).origin : undefined)
/**
 * The table "Choices": "always" only for one site, web search, one skill or one helper type, and only when the patterns
 * that OpenCode would save say exactly that. Everything else is left out, also for a request that a policy wants asked
 * every time and in a folder that has no project of its own.
 */
function mayAlways(request: Permission, { call, project }: Context): boolean {
  const { save, resources } = request
  if (!call || call.codemode || call.tool !== request.action) return false
  if (!project || project === "global" || request.metadata?.required === true) return false
  if (save?.length !== 1 || resources.length !== 1) return false
  const [[pattern], [resource], given] = [save, resources, fields(call.input)]
  switch (request.action) {
    case "webfetch": {
      const saved = SITE.exec(pattern)?.[1]
      return saved !== undefined && given.url !== undefined && site(saved) === site(resource) && site(resource) === site(given.url)
    }
    case "websearch":
      return pattern === "*" && resource === given.query
    case "skill":
      return PLAIN.test(pattern) && pattern === resource && resource === given.id
    case "subagent":
      return PLAIN.test(pattern) && pattern === resource && resource === given.agent
  }
  return false
}

/** An MCP tool asks for itself: its action is `<connection>_<tool>`, for every input. Undefined for any other action. */
function mcpTool(request: Permission, servers: readonly string[] = []) {
  if (!isDeepStrictEqual(request.resources, ["*"])) return undefined
  const from = servers.some((server) => {
    const name = server.replace(/[^a-zA-Z0-9_-]/g, "_")
    return name !== "" && request.action.startsWith(`${name}_`) && request.action.length > name.length + 1
  })
  const name = from ? reduced({ tool: request.action, input: undefined })?.name : undefined
  return name?.startsWith("mcp__") ? name : undefined
}

export function askPermission(request: Permission, context: Context): PermissionAsk | undefined {
  // A request that no tool call made is nobody's we know.
  if (!SESSION_ID.test(context.session) || !PERMISSION_ID.test(request.id) || request.source?.type !== "tool") return undefined
  const { call } = context
  const action = ACTIONS.get(request.action)
  const name = action?.[0] ?? mcpTool(request, context.servers)
  if (!name) return undefined
  if (call && action && isMcp(reduced(call)?.name)) return undefined // the tool of another plugin asks for one of OpenCode's actions
  if (call && !action && !call.codemode && call.tool !== request.action && call.tool !== "execute") return undefined
  const own = call && (action ? action[1].includes(call.tool) : call.tool === request.action)
  const { input, known } = own ? inputOf(request, call, context.base) : { input: {}, known: false }
  const always = mayAlways(request, context)
  return {
    held: structuredClone(request) as Permission,
    payload: {
      hook_event_name: "PermissionRequest",
      session_id: context.session,
      tool_name: name,
      tool_input: input,
      opencode: {
        request: request.id,
        options: always ? ["allow_once", "allow_always", "deny"] : ["allow_once", "deny"],
        more: !always && (request.save?.length ?? 0) > 0,
        high: !known,
        ...(context.folder ? { folder: context.folder } : {}),
      },
    },
  }
}

type Choice = { value: string; label: string; description?: string }
type Question = { key: string; title?: string; description: string; multiple: boolean; options: Choice[] }
/** The fields that OpenCode's question tool makes; undefined for any other field. */
function question(field: Record<string, unknown>, index: number): Question | undefined {
  const { key, type, title, description, options, custom, ...rest } = field
  if (key !== `q${index}` || (type !== "string" && type !== "multiselect") || custom !== true || Object.values(rest).some((value) => value !== undefined)) return undefined
  if (typeof description !== "string" || !Array.isArray(options) || options.length < 1 || options.length > 4) return undefined
  if (!options.every((option) => typeof option?.value === "string" && typeof option.label === "string")) return undefined
  if (new Set(options.map((option) => option.label)).size !== options.length || new Set(options.map((option) => option.value)).size !== options.length) return undefined
  return { key, description, multiple: type === "multiselect", options, ...(typeof title === "string" ? { title } : {}) }
}
function questions(form: Form): Question[] | undefined {
  if (form.metadata?.kind !== "question" || form.fields.length < 1 || form.fields.length > 4) return undefined
  const all = form.fields.map(question)
  return all.every((one) => one !== undefined) ? all : undefined
}

export function askForm(form: Form, context: Context): FormAsk | undefined {
  // Any plugin can write `kind: question` on its form; only the call says that the question tool asks.
  if (!SESSION_ID.test(context.session) || !FORM_ID.test(form.id) || context.call?.tool !== "question") return undefined
  const asked = questions(form)
  if (!asked) return undefined
  return {
    held: structuredClone(form) as Form,
    payload: {
      hook_event_name: "PermissionRequest",
      session_id: context.session,
      tool_name: "AskUserQuestion",
      tool_input: {
        questions: asked.map(({ title, description, multiple, options }) => ({
          question: description,
          ...(title === undefined ? {} : { header: title }),
          multiSelect: multiple,
          options: options.map((option) => ({ label: option.label, ...(option.description === undefined ? {} : { description: option.description }) })),
        })),
      },
      opencode: { request: form.id, options: [], more: false, high: true },
    },
  }
}

// ─── The line of hooks/live-answer.sh -> the reply for OpenCode ───

export type Result =
  | { type: "option"; option: string; text?: string }
  | { type: "answers"; answers: { q: number; picks: number[]; other?: string }[] }
  | { type: "ended"; ended: string; reason?: string }

const only = (value: Input, ...names: string[]) => Object.keys(value).every((name) => names.includes(name))
const isText = (value: unknown, max: number): value is string => typeof value === "string" && value !== "" && [...value].length <= max
const isIndex = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0

/** The one line that the script prints. Undefined: it was stopped, or it is not a line of it. */
export function readResult(line: string): Result | undefined {
  let value: Input
  try {
    value = fields(JSON.parse(line))
  } catch {
    return undefined
  }
  const { option, text, answers, ended, reason } = value
  if (typeof option === "string" && only(value, "option", "text")) {
    if (text !== undefined && !(option === "deny" && isText(text, 200))) return undefined
    return { type: "option", option, ...(text === undefined ? {} : { text }) }
  }
  if (Array.isArray(answers) && only(value, "answers")) {
    const valid = answers.every((one) => {
      const { q, picks, other } = fields(one)
      return only(fields(one), "q", "picks", "other") && isIndex(q) && Array.isArray(picks) && picks.every(isIndex) && (other === undefined || isText(other, 500))
    })
    return valid ? { type: "answers", answers } : undefined
  }
  if (typeof ended === "string" && only(value, "ended", "reason") && (reason === undefined || typeof reason === "string")) {
    return { type: "ended", ended, ...(reason === undefined ? {} : { reason }) }
  }
  return undefined
}

export type Reply = { sessionID: string; requestID: string; reply: "once" | "always" | "reject"; message?: string }
const REPLIES = { allow_once: "once", allow_always: "always", deny: "reject" } as const

/** `now`: the request as OpenCode holds it right before the reply. It must be the one that was offered, with the same patterns. */
export function replyOf(ask: PermissionAsk, result: Result | undefined, now: Permission | undefined): Reply | undefined {
  const { held, payload } = ask
  if (result?.type !== "option" || !now || now.id !== held.id || now.sessionID !== held.sessionID) return undefined
  const option = payload.opencode.options.find((offered) => offered === result.option)
  if (!option) return undefined
  const same = (["action", "resources", "save"] as const).every((name) => isDeepStrictEqual(now[name], held[name])) && now.metadata?.required === held.metadata?.required
  if (!same) return undefined
  return { sessionID: held.sessionID, requestID: held.id, reply: REPLIES[option], ...(option === "deny" && result.text ? { message: result.text } : {}) }
}

/** The values for the form's fields: OpenCode's own option values by number, and the typed text. Every question needs an answer. */
export function answerOf(ask: FormAsk, result: Result | undefined, now: Form | undefined): Record<string, string | string[]> | undefined {
  const { held } = ask
  if (result?.type !== "answers" || !now || now.id !== held.id || now.sessionID !== held.sessionID || !isDeepStrictEqual(now.fields, held.fields)) return undefined
  const asked = questions(now)
  if (!asked || result.answers.length !== asked.length) return undefined
  const values: Record<string, string | string[]> = {}
  for (const { q, picks, other } of result.answers) {
    const one = asked[q]
    if (!one || one.key in values || new Set(picks).size !== picks.length || picks.some((pick) => pick >= one.options.length)) return undefined
    const all = [...picks.map((pick) => one.options[pick].value), ...(other === undefined ? [] : [other])]
    if (all.length === 0 || (!one.multiple && all.length > 1)) return undefined
    values[one.key] = one.multiple ? all : all[0]
  }
  return values
}
