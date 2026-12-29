/**
 * Waits for the answers from Allye to the open permissions and questions of OpenCode 2, and applies them. One wait per
 * request, beside the reporter's queue; nothing in OpenCode waits for it. What may be offered and what an answer means
 * stands in answers.ts. The program that talks to Allye is hooks/live-answer.sh, started by the host.
 *
 * On any doubt nothing is settled and OpenCode goes on asking (BR-06): right before an answer is applied the request is read
 * again, and in the same step Live, the texts and the pairing are checked. OpenCode decides a tie, and nothing is tried twice.
 */
import { answerOf, askForm, askPermission, readResult, replyOf, type AnswerPayload, type Call, type Form, type FormAsk, type Permission, type PermissionAsk, type Reply, type Result } from "./answers.ts"
import { fromBefore } from "./events.ts"

/** What of OpenCode is needed. */
export type Answering = {
  /** The project folder and the project's id, as OpenCode holds them for this plugin instance. No folder: not on this computer. */
  folder?: string
  project?: string
  /** The names of the MCP connections. */
  servers: () => Promise<readonly string[]>
  /** The requests of a session that are still open. */
  permissions: (sessionID: string) => Promise<readonly Permission[]>
  forms: (sessionID: string) => Promise<readonly Form[]>
  /** They reject when OpenCode did not take the answer. */
  reply: (reply: Reply) => Promise<unknown>
  answer: (input: { sessionID: string; formID: string; answer: Record<string, string | string[]> }) => Promise<unknown>
}
/** One run of the answer script. */
export type Script = {
  /** What it printed; undefined when it ended without a line. */
  line: Promise<string | undefined>
  /** Says once whether OpenCode took the answer. The script then ends by itself. */
  confirm: (applied: boolean) => void
  /** Lets it cancel its request at Allye; resolves when it has ended. */
  stop: () => Promise<void>
}
export type Request = { request: string; session: string; top: string; form: boolean }
export type Host = Answering & {
  start: (payload: AnswerPayload) => Script
  /** Tells the pairing, while Live and the texts are on. Undefined: nothing may be opened or applied. */
  credential: () => string | undefined
  /** The folder that OpenCode uses for relative paths of this session; undefined when it is not certain. */
  base: (sessionID: string) => Promise<string | undefined>
  /** OpenCode dropped a request without a signal. */
  gone: (request: Request) => void
}
type Seen = Call & { session: string; message: string; id: string }
/** What outlives a reload of the plugin: a request is opened at most twice, also then. */
export type Memory = { calls: Seen[]; opened: Map<string, number>; ending: Promise<unknown> }
export const memory = (): Memory => ({ calls: [], opened: new Map(), ending: Promise.resolve() })

const OPEN_AFTER = 1000
const LOOK_EVERY = 2000
const MAX_READ = 2000
const MAX_OPENS = 2
const MAX_CALLS = 200
/** The only fields of a call that choices, risk and phrase need; contents and prompts are not kept. */
const KEPT = ["path", "pattern", "url", "query", "id", "agent", "description", "command", "action", "spec", "task"]

/** The result of `work`, or undefined when it fails or takes too long. */
export const within = <T>(ms: number, work: Promise<T>) =>
  new Promise<T | undefined>((resolve) => {
    const timer = setTimeout(resolve, ms, undefined)
    work.then(resolve, () => resolve(undefined)).finally(() => clearTimeout(timer))
  })

type ToolCall = { sessionID: string; messageID: string; id: string; codemode?: boolean; tool: string }
const isForeign = ({ session, id, tool, input, codemode }: Seen) => {
  const signal = fromBefore({ sessionID: session, id, tool, input, codemode })
  return signal.type === "before" && signal.tool?.name === "mcp__other__tool"
}

type Wait = Request & { timer?: NodeJS.Timeout; script?: Script; credential?: string; applying?: Promise<unknown> }

export function waits(host: Host, kept: Memory) {
  const waiting = new Map<string, Wait>()
  let paused = 0
  let next: NodeJS.Timeout | undefined

  const isOpen = (wait: Wait) => waiting.get(wait.request) === wait
  const read = (wait: Wait) => within<readonly (Permission | Form)[]>(MAX_READ, (async () => (wait.form ? host.forms(wait.session) : host.permissions(wait.session)))())
  const find = (wait: Wait, list: readonly (Permission | Form)[] | undefined) => list?.find((one) => one.id === wait.request)

  /**
   * The call that asks. OpenCode names the outer call for everything inside Code Mode, so there only one thing is certain:
   * when nothing but tools of others runs in it, one of them asks.
   */
  const callOf = (session: string, source: unknown): Call | undefined => {
    const { messageID, id } = (source ?? {}) as { messageID?: unknown; id?: unknown }
    const calls = kept.calls.filter((call) => call.session === session && call.message === messageID)
    const direct = calls.find((call) => call.id === id && !call.codemode)
    if (direct && direct.tool !== "execute") return direct
    const inside = calls.filter((call) => call.codemode)
    return inside.length > 0 && inside.every(isForeign) ? inside[0] : direct
  }

  /** Ends the wait at Allye. An answer that OpenCode is just taking is let through. */
  const stop = async (wait: Wait) => {
    clearTimeout(wait.timer)
    if (wait.applying) return void (await within(MAX_READ, wait.applying))
    const script = wait.script
    wait.script = undefined
    await script?.stop()
  }
  const forget = (wait: Wait) => {
    waiting.delete(wait.request)
    kept.opened.delete(wait.request)
    void stop(wait)
  }

  /** `true` when OpenCode took the answer. */
  const settle = async (wait: Wait, script: Script, ask: PermissionAsk | FormAsk, result: Result): Promise<boolean> => {
    const now = find(wait, await read(wait))
    // From here to the reply nothing is awaited: no other answer, switch or pairing seen by this process can come between.
    if (!now || !isOpen(wait) || wait.script !== script || paused > 0 || wait.credential === undefined || host.credential() !== wait.credential) return false
    if (wait.form) {
      const answer = answerOf(ask as FormAsk, result, now as Form)
      if (!answer) return false
      wait.applying = host.answer({ sessionID: wait.session, formID: wait.request, answer })
    } else {
      const reply = replyOf(ask as PermissionAsk, result, now as Permission)
      if (!reply) return false
      wait.applying = host.reply(reply)
    }
    try {
      await wait.applying
      return true
    } finally {
      wait.applying = undefined
    }
  }

  const open = async (wait: Wait) => {
    await kept.ending
    const [list, base, servers] = await Promise.all([read(wait), within(MAX_READ, host.base(wait.session)), wait.form ? undefined : within(MAX_READ, host.servers())])
    const now = find(wait, list)
    const credential = host.credential()
    const opened = kept.opened.get(wait.request) ?? 0
    if (!now || !isOpen(wait) || paused > 0 || credential === undefined || opened >= MAX_OPENS) return
    const source = wait.form ? (now as Form).metadata?.tool : (now as Permission).source
    const context = { session: wait.top, folder: host.folder, base, project: host.project, call: callOf(wait.session, source), servers }
    const ask = wait.form ? askForm(now as Form, context) : askPermission(now as Permission, context)
    if (!ask) return
    kept.opened.set(wait.request, opened + 1)
    const script = host.start(ask.payload)
    wait.script = script
    wait.credential = credential
    const line = await script.line
    if (wait.script !== script) return // it was stopped: a line that came all the same counts nothing
    const result = line === undefined ? undefined : readResult(line)
    let applied = false
    try {
      if (result && result.type !== "ended") applied = await settle(wait, script, ask, result)
    } catch {
      // OpenCode refused it
    } finally {
      script.confirm(applied)
      if (wait.script === script) wait.script = undefined
    }
    // Allye ended it because the run changed there; if OpenCode still asks, it is opened once more.
    if (result?.type === "ended" && result.ended === "terminal" && isOpen(wait)) later(wait)
  }
  const later = (wait: Wait) => {
    wait.timer = setTimeout(() => void open(wait).catch(() => {}), OPEN_AFTER)
    wait.timer.unref()
  }

  /** A request can disappear without a signal, and Live can be switched off by another program. */
  const look = async () => {
    await Promise.all(
      [...waiting.values()].map(async (wait) => {
        if (wait.script && !wait.applying && host.credential() !== wait.credential) void stop(wait)
        const list = await read(wait)
        if (!list || find(wait, list) || !isOpen(wait) || wait.applying) return
        forget(wait)
        host.gone(wait)
      }),
    )
  }
  const watch = () => {
    if (next || waiting.size === 0) return
    next = setTimeout(async () => {
      await look().catch(() => {})
      next = undefined
      watch()
    }, LOOK_EVERY)
    next.unref()
  }

  return {
    /** A call that the role check let through. */
    before({ sessionID, messageID, id, codemode, tool, input }: ToolCall & { input: unknown }) {
      const given = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>
      const reduced = Object.fromEntries(KEPT.filter((name) => given[name] !== undefined).map((name) => [name, given[name]]))
      kept.calls.push({ session: sessionID, message: messageID, id, tool, codemode: codemode === true, input: reduced })
      if (kept.calls.length > MAX_CALLS) kept.calls.shift()
    },
    after({ sessionID, messageID, id, codemode }: ToolCall) {
      const index = kept.calls.findIndex((call) => call.session === sessionID && call.message === messageID && call.id === id && call.codemode === (codemode === true))
      if (index >= 0) kept.calls.splice(index, 1)
    },
    asked({ request, session, top, form }: Request) {
      if (waiting.has(request)) return
      const wait: Wait = { request, session, top, form }
      waiting.set(request, wait)
      later(wait)
      watch()
    },
    /** Settled in OpenCode, by anybody. */
    closed(request: string) {
      const wait = waiting.get(request)
      if (wait) forget(wait)
    },
    look: () => void look().catch(() => {}),
    /** Ends all waits, then does `work`; meanwhile nothing is opened or applied. */
    async quiet<T>(work: () => Promise<T>): Promise<T> {
      paused++
      try {
        await Promise.all([...waiting.values()].map(stop))
        return await work()
      } finally {
        paused--
      }
    },
    dispose() {
      clearTimeout(next)
      const all = [...waiting.values()]
      waiting.clear()
      kept.ending = Promise.all([kept.ending, ...all.map(stop)])
    },
  }
}
