/**
 * What happens in OpenCode 2, turned into the hook payloads that hooks/live-report.sh reads. Pure: no OpenCode code, no
 * files, no processes. Two steps, so that no text waits anywhere:
 * 1. `from…` reduces what OpenCode gives to a closed `Signal` at once. Prompts, answers, reasoning, results, file
 *    contents, form texts and full paths end here.
 * 2. `apply` keeps who works, who helps whom and what is open, and says which payloads go out, in order.
 */

type Input = Partial<Record<string, string>>
export type Payload = {
  hook_event_name: string
  session_id: string
  source?: string
  cwd?: string
  session_title?: string
  agent_id?: string
  agent_type?: string
  tool_name?: string
  tool_use_id?: string
  tool_input?: Input
  last_assistant_message?: string
  command_name?: string
  command_args?: string
  error?: string
  reason?: string
}

/** What is known of a session. `report`: the report lines of its last message, for a helper. */
export type Session = { id: string; parentID?: string; agent?: string; title?: string; folder?: string; report?: { message: string; lines: string[] } }

type Tool = { name: string; input: Input }
export type Signal = { id: string } & (
  | { type: "created"; session: Session }
  | { type: "agent"; agent: string }
  | { type: "title"; title: string }
  | { type: "report"; message: string; lines: string[] }
  | { type: "bridge"; args: string }
  | { type: "started" | "succeeded" | "interrupted" | "ended" }
  | { type: "failed"; error?: string }
  | { type: "asked"; request: string; form: boolean }
  | { type: "closed"; request: string }
  | { type: "before"; call: string; tool?: Tool; tool_use_id?: string }
  | { type: "after"; call: string; ok: boolean }
)

/** A run is a session without a parent, as Live shows it. */
type Run = {
  /** Of the session itself, whatever is shown while a request is open. */
  state?: "working" | "idle" | "error"
  /** `state` when the first open request came: what it goes back to. */
  before?: Run["state"]
  waiting: boolean
  /** Open permissions and forms, of the session and its helpers. */
  open: Map<string, { session: string; payload: Payload }>
  held: Payload[]
  helpers: Set<string>
  /** Reported calls that have not ended. */
  calls: Map<string, Pick<Payload, "tool_name" | "tool_use_id">>
}
export type Live = { sessions: Map<string, Session>; runs: Map<string, Run> }
export const empty = (): Live => ({ sessions: new Map(), runs: new Map() })

/** The events of OpenCode that `fromEvent` reads; every other one is not even asked for. */
export const EVENTS = [
  "session.created",
  "session.agent.selected",
  "session.renamed",
  "session.archived",
  "session.deleted",
  "session.execution.started",
  "session.execution.succeeded",
  "session.execution.failed",
  "session.execution.interrupted",
  "session.text.ended",
  "permission.asked",
  "permission.replied",
  "form.created",
  "form.replied",
  "form.cancelled",
] as const

const MAX_HELD = 200
const MAX_CALLS = 200
const SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/
const KEY = /^[A-Z][A-Z0-9]{1,9}-[0-9]{1,9}(\.[0-9]{1,9})?$/
const AGENT = /^[A-Za-z0-9:_-]{1,64}$/
const BRIDGE = /^\s*(launch|mission|blueprint|dispatch|repair|optimize|shield|inspect|survey)(?:\s+(\S{1,40}))?(?=\s|$)/

type Fields = Record<string, unknown>
const fields = (value: unknown): Fields => (typeof value === "object" && value !== null ? (value as Fields) : {})
const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined)

// ─── Step 1: what OpenCode gives -> a closed signal ───

/** Whole lines only. The reporter checks each value again and takes a `status:` or `task:` line also with blanks before it. */
const REPORT_LINE = /^(?:[ \t]*(?:status|task)|summary|attempt|next|gate|phase|checks|severity_counts):/
const reportLines = (message: string) => message.slice(0, 65536).split("\n").map((line) => line.replace(/\r$/, "")).filter((line) => REPORT_LINE.test(line))

/** OpenCode's error holds the provider's message; only the kind of failure is kept, in the reporter's words. */
function failure(error: unknown) {
  const status = Number(fields(error).status)
  if (status === 429) return "rate_limit"
  if (status === 401 || status === 403) return "authentication_failed"
  if (status === 402) return "billing_error"
  if (status === 400) return "invalid_request"
  if (status >= 500 && status <= 599) return "server_error"
  return undefined
}

export function fromEvent(event: { type: string; data?: unknown }): Signal | undefined {
  const data = fields(event.data)
  const form = fields(data.form)
  const id = text(data.sessionID) ?? text(form.sessionID)
  if (!id) return undefined
  switch (event.type) {
    case "session.created":
      return { type: "created", id, session: toSession(id, data) }
    case "session.agent.selected": {
      const agent = text(data.agent)
      return agent ? { type: "agent", id, agent } : undefined
    }
    case "session.renamed": {
      const title = text(data.title)
      return title ? { type: "title", id, title } : undefined
    }
    case "session.text.ended": {
      const message = text(data.assistantMessageID)
      const said = text(data.text)
      return message && said ? { type: "report", id, message, lines: reportLines(said) } : undefined
    }
    case "session.execution.started":
      return { type: "started", id }
    case "session.execution.succeeded":
      return { type: "succeeded", id }
    case "session.execution.interrupted":
      return { type: "interrupted", id }
    case "session.execution.failed":
      return { type: "failed", id, error: failure(data.error) }
    case "session.archived":
    case "session.deleted":
      return { type: "ended", id }
    case "permission.asked": {
      const request = text(data.id)
      return request ? { type: "asked", id, request, form: false } : undefined
    }
    case "permission.replied": {
      const request = text(data.requestID)
      return request ? { type: "closed", id, request } : undefined
    }
    case "form.created": {
      const request = text(form.id)
      return request ? { type: "asked", id, request, form: true } : undefined
    }
    case "form.replied":
    case "form.cancelled": {
      const request = text(data.id)
      return request ? { type: "closed", id, request } : undefined
    }
  }
  return undefined
}

/** BR-03. `/bridge` is a command that gives its skill to the prompt; typed inside a prompt it is text. */
export function fromPrompt(event: { sessionID: string; prompt: { text: string; skills?: ReadonlyArray<{ id: string }> } }): Signal | undefined {
  const typed = /^\s*\/(?:allye:)?bridge\s([\s\S]*)$/.exec(event.prompt.text)?.[1]
  const args = typed ?? (event.prompt.skills?.some((skill) => skill.id === "bridge") ? event.prompt.text : undefined)
  const start = args === undefined ? null : BRIDGE.exec(args)
  if (!start) return undefined
  const [, mode, key] = start
  return { type: "bridge", id: event.sessionID, args: key && KEY.test(key) ? `${mode} ${key}` : mode }
}

/** The tools of the Allye connection. A closed list: another connection may be named `allye_…` too. */
const ALLYE = new Set(
  ["allye_health_check", "api_catalog", "epics", "hooks", "initialize", "intelligence", "kb", "productivity", "projects", "skills", "specs", "tasks", "team", "user_config"].map((name) => `allye_${name}`),
)
const agentName = (value: unknown) => (typeof value === "string" && AGENT.test(value) ? value : "general")
type Reduce = (input: Fields) => Input
/** Only the file's name: the reporter's phrase shows no more, so the folders stay out. */
const file: Reduce = (input) => {
  const name = (text(input.path) ?? text(input.filePath) ?? text(input.file_path))?.split(/[\\/]/).at(-1)
  return name ? { file_path: name } : {}
}
const pattern: Reduce = (input) => {
  const end = /\*\.[a-z]{1,10}$/.exec(text(input.pattern) ?? "")?.[0]
  return end ? { pattern: end } : {}
}
const command: Reduce = (input) => {
  const [description, line] = [text(input.description), text(input.command)]
  if (description) return { description }
  return line && line.length <= 4096 ? { command: line } : {}
}
const skill: Reduce = (input) => {
  const name = text(input.id) ?? text(input.name)
  return name && /^(allye:)?bridge(-[a-z]+)?$/.test(name) ? { skill: name } : {}
}
const launch: Reduce = (input) => {
  const description = text(input.description)
  return { subagent_type: agentName(input.agent), ...(description ? { description } : {}) }
}
const none: Reduce = () => ({})
/** OpenCode's own tools -> the names that Allye knows, each with the one field its phrase needs. A tool without another name there keeps its own. */
const BUILT_IN = new Map<string, readonly [name: string, reduce: Reduce]>([
  ["read", ["Read", file]],
  ["edit", ["Edit", file]],
  ["write", ["Write", file]],
  ["patch", ["Edit", none]],
  ["grep", ["Grep", none]],
  ["glob", ["Glob", pattern]],
  ["shell", ["Bash", command]],
  ["webfetch", ["WebFetch", none]],
  ["websearch", ["WebSearch", none]],
  ["skill", ["Skill", skill]],
  ["subagent", ["Agent", launch]],
  ["execute", ["execute", none]],
  ["session_create", ["session_create", none]],
  ["session_prompt", ["session_prompt", none]],
  ["automation_create", ["automation_create", none]],
  ["machine_run", ["machine_run", none]],
])

const FOREIGN = "mcp__other__tool"
/** BR-02. A tool of a plugin or of another connection has no name and no input. */
function reduceTool(tool: string, given: unknown): Tool {
  const input = fields(given)
  const own = BUILT_IN.get(tool)
  if (own) return { name: own[0], input: own[1](input) }
  if (!ALLYE.has(tool)) return { name: FOREIGN, input: {} }
  const action = text(input.action)
  const reduced: Input = action && /^[a-z_]{1,40}$/.test(action) ? { action } : {}
  for (const name of ["spec", "task"]) {
    const key = text(input[name])
    if (key && KEY.test(key)) reduced[name] = key
  }
  return { name: `mcp__allye__${tool.slice("allye_".length)}`, input: reduced }
}

type Call = { sessionID: string; tool: string; id: string; codemode?: boolean }
/** Calls inside Code Mode may share the id of the call around them. */
const callKey = (event: Call) => `${event.codemode ? "codemode" : "direct"} ${event.tool} ${event.id}`
/** The question tool is told by its form, which also says when it is answered: without `tool` the call only counts as work. */
export function fromBefore(event: Call & { input: unknown }): Signal {
  const work = { type: "before", id: event.sessionID, call: callKey(event) } as const
  if (event.tool === "question") return work
  const tool = reduceTool(event.tool, event.input)
  // OpenCode or the model makes the id: one that spells the name of a foreign tool stays out with it.
  return { ...work, tool, ...(tool.name === FOREIGN && event.id.includes(event.tool) ? {} : { tool_use_id: event.id }) }
}
export const fromAfter = (event: Call & { status: string }): Signal => ({ type: "after", id: event.sessionID, call: callKey(event), ok: event.status === "completed" })

// ─── Step 2: signals -> payloads ───

const toSession = (id: string, info: Fields): Session => ({ id, parentID: text(info.parentID), agent: text(info.agent), title: text(info.title), folder: text(fields(info.location).directory) })
/** Keeps what OpenCode says of a session: the answer of `session.get`. */
export const remember = (live: Live, info: { id: string; parentID?: string; agent?: string; title?: string; location?: { directory: string } }) => void live.sessions.set(info.id, toSession(info.id, info))

/** The session itself and its parents, or the first id that is not known yet. */
function chain(live: Live, id: string): Session[] | string {
  const found: Session[] = []
  for (let next: string | undefined = id; next; ) {
    const session = live.sessions.get(next)
    if (!session) return next
    if (found.includes(session)) return next
    found.push(session)
    next = session.parentID
  }
  return found
}
/** The next session to read before a signal of `id` can be judged: without its parents a helper would look like a session of its own (BR-05). */
export function unknownSession(live: Live, id: string): string | undefined {
  const found = chain(live, id)
  return typeof found === "string" && !live.sessions.has(found) ? found : undefined
}

/** OpenCode shows a placeholder until a session has a title. A very long one is left out, not cut: a cut could split a secret. */
function realTitle(session: Session) {
  const title = session.title?.trim()
  if (!title || title.length > 1000 || /^(New|Child) session( - \d{4}-\d{2}-\d{2}T[\d:.]+Z)?$/.test(title)) return {}
  return { session_title: title }
}

const isTool = (payload: Payload) => payload.hook_event_name === "PreToolUse" || payload.hook_event_name.startsWith("PostToolUse")
const isState = (payload: Payload) => payload.hook_event_name === "UserPromptSubmit" || payload.hook_event_name === "Stop"
/** Keeps a list at its limit: the oldest tool lines go before anything else. */
export function limit(list: Payload[], max: number) {
  while (list.length > max) {
    const tool = list.findIndex(isTool)
    list.splice(tool < 0 ? 0 : tool, 1)
  }
}

export function apply(live: Live, signal: Signal): Payload[] {
  if (signal.type === "created") {
    live.sessions.set(signal.id, signal.session)
    return []
  }
  const sessions = chain(live, signal.id)
  if (typeof sessions === "string") return []
  const session = sessions[0]
  const top = sessions.at(-1)!
  if (!SESSION_ID.test(session.id) || !SESSION_ID.test(top.id)) return []
  const helper = session !== top
  const out: Payload[] = []
  const about = (hook_event_name: string, more: Partial<Payload> = {}): Payload => ({
    hook_event_name,
    session_id: top.id,
    ...(helper ? { agent_id: session.id, agent_type: agentName(session.agent) } : {}),
    ...more,
  })
  const ofTop = (hook_event_name: string) => ({ hook_event_name, session_id: top.id, ...realTitle(top) })

  switch (signal.type) {
    case "agent":
      session.agent = signal.agent
      return []
    case "title":
      session.title = signal.title
      return !helper && live.runs.has(top.id) && realTitle(top).session_title ? [ofTop("SessionTitle")] : []
    case "report": {
      const earlier = session.report?.message === signal.message ? session.report.lines : []
      session.report = { message: signal.message, lines: [...earlier, ...signal.lines].slice(0, 100) }
      return []
    }
  }

  const known = live.runs.get(top.id)
  if (!known && (signal.type === "after" || signal.type === "closed" || signal.type === "ended")) {
    if (signal.type === "ended") live.sessions.delete(session.id)
    return []
  }
  const run: Run = known ?? { waiting: false, open: new Map(), held: [], helpers: new Set(), calls: new Map() }
  if (!known) {
    live.runs.set(top.id, run)
    out.push({ ...ofTop("SessionStart"), source: "startup", ...(top.folder ? { cwd: top.folder } : {}) })
  }

  /** BR-11: goes out now, or after the last open request is closed. */
  const hold = (payload: Payload) => {
    if (run.open.size === 0) return void out.push(payload)
    run.held.push(payload)
    limit(run.held, MAX_HELD)
  }
  const wait = (payload: Payload) => {
    if (!run.waiting) out.push(payload)
    run.waiting = true
  }
  const work = () => {
    if (run.state === "working") return
    run.state = "working"
    hold(ofTop("UserPromptSubmit"))
    // An error was shown over the waiting; the work goes on, and it still waits.
    const open = run.open.values().next()
    if (!open.done) wait(open.value.payload)
  }
  /** Closes requests; after the last one the session shows its state again, then what was held back. */
  const close = (which: (request: string, session: string) => boolean) => {
    const before = run.open.size
    for (const [request, open] of run.open) if (which(request, open.session)) run.open.delete(request)
    if (before === 0 || run.open.size > 0) return
    if (run.before !== "error" && !(run.held[0] && isState(run.held[0]))) {
      if (run.before === undefined) run.state ??= "working"
      out.push(ofTop(run.before === "idle" ? "Stop" : "UserPromptSubmit"))
    }
    out.push(...run.held)
    run.held = []
    run.waiting = false
  }
  /** OpenCode drops the open requests of a turn that was stopped, without a signal for it. */
  const closeOwn = () => close((_, owner) => owner === session.id)
  const helperStops = (last_assistant_message: string) => {
    run.helpers.delete(session.id)
    hold(about("SubagentStop", { last_assistant_message }))
  }

  switch (signal.type) {
    case "bridge":
      if (!helper) out.push(about("UserPromptExpansion", { command_name: "bridge", command_args: signal.args }))
      break
    case "started":
      if (!helper) work()
      else {
        session.report = undefined
        run.helpers.add(session.id)
        out.push(about("SubagentStart"))
      }
      break
    case "succeeded":
    case "interrupted":
      if (helper) helperStops(signal.type === "succeeded" ? (session.report?.lines.join("\n") ?? "") : "")
      else {
        run.state = "idle"
        hold(ofTop("Stop"))
      }
      // After a turn that ended by itself, work in the background may still ask.
      if (signal.type === "interrupted") closeOwn()
      break
    case "failed":
      if (helper) helperStops("status: failed")
      else {
        run.state = "error"
        run.before = "error"
        run.waiting = false
        run.held = run.held.filter((payload) => !isState(payload))
        out.push(about("StopFailure", signal.error ? { error: signal.error } : {}))
      }
      closeOwn()
      break
    case "ended":
      live.sessions.delete(session.id)
      if (!helper) {
        live.runs.delete(top.id)
        return [about("SessionEnd", { reason: "other" })]
      }
      if (run.helpers.has(session.id)) helperStops("")
      closeOwn()
      break
    case "asked": {
      if (run.open.has(signal.request)) break
      if (run.open.size === 0) run.before = run.state
      const payload: Payload = { hook_event_name: signal.form ? "PreToolUse" : "PermissionRequest", session_id: top.id, ...(signal.form ? { tool_name: "AskUserQuestion" } : {}) }
      run.open.set(signal.request, { session: session.id, payload })
      wait(payload)
      break
    }
    case "closed":
      close((request) => request === signal.request)
      break
    case "before": {
      // The start of the turn was not seen. Later calls say nothing: work in the background goes on after the turn.
      if (!helper && run.state === undefined) work()
      if (helper) run.helpers.add(session.id)
      if (!signal.tool) break
      const call = { tool_name: signal.tool.name, ...(signal.tool_use_id ? { tool_use_id: signal.tool_use_id } : {}) }
      run.calls.set(`${session.id} ${signal.call}`, call)
      if (run.calls.size > MAX_CALLS) run.calls.delete(run.calls.keys().next().value!)
      const line = about("PreToolUse", { ...call, tool_input: signal.tool.input })
      if (helper) out.push(line)
      else hold(line)
      break
    }
    case "after": {
      const key = `${session.id} ${signal.call}`
      const call = run.calls.get(key)
      if (!call) break
      run.calls.delete(key)
      const line = about(signal.ok ? "PostToolUse" : "PostToolUseFailure", call)
      if (helper) out.push(line)
      else hold(line)
      break
    }
  }
  return out
}
